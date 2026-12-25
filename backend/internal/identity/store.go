package identity

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/text/unicode/norm"

	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
)

// These are internal outcomes. Do not expose account existence to clients.
var (
	ErrEmailExists  = errors.New("identity: email already in use")
	ErrUserNotFound = errors.New("identity: user not found")
	ErrNoPassword   = errors.New("identity: no password credential")
	ErrInvalidEmail = errors.New("identity: invalid email")
	ErrStore        = errors.New("identity: storage failure")
)

// User deliberately excludes credential data. Deleted accounts are not returned.
type User struct {
	ID              string
	Email           string `json:"-"`
	EmailVerified   bool
	Status          string
	PreferredLocale string
}

func (User) String() string { return "identity.User[redacted]" }

// GoString also redacts Go-syntax diagnostic output.
func (u User) GoString() string { return u.String() }

// Store borrows the application's PostgreSQL pool.
type Store struct{ db *pgxpool.Pool }

// NewStore leaves pool lifetime management to the caller.
func NewStore(pool *postgres.Pool) (*Store, error) {
	if pool.Pool() == nil {
		return nil, postgres.ErrUnavailable
	}
	return &Store{db: pool.Pool()}, nil
}

// CanonicalEmail applies the same lookup key to reads and writes. Callers
// validate the resulting address with the API's email format rule.
func CanonicalEmail(raw string) (string, error) {
	if !utf8.ValidString(raw) {
		return "", ErrInvalidEmail
	}
	email := strings.ToLower(strings.TrimSpace(norm.NFKC.String(raw)))
	if n := utf8.RuneCountInString(email); n < 3 || n > 320 || strings.IndexByte(email, '@') <= 0 || strings.ContainsRune(email, 0) {
		return "", ErrInvalidEmail
	}
	return email, nil
}

const userColumns = "id, email, email_verified, status, preferred_locale"

// CreateWithPassword accepts only a validated digest, so hashing never holds
// a database connection. Both inserts succeed or neither is persisted.
func (s *Store) CreateWithPassword(ctx context.Context, email, locale string, digest password.Digest) (User, error) {
	return s.createWithPassword(ctx, email, locale, digest, nil)
}

// finish runs inside the transaction. It receives nil for a duplicate so
// callers can record the attempt without looking up the existing account.
func (s *Store) createWithPassword(ctx context.Context, email, locale string, digest password.Digest,
	finish func(context.Context, pgx.Tx, *User) error) (User, error) {
	canonical, err := CanonicalEmail(email)
	if err != nil {
		return User{}, err
	}
	phc, err := digest.PHC()
	if err != nil {
		return User{}, err
	}
	if locale == "" {
		locale = "en"
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var user User
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		row := tx.QueryRow(ctx, `INSERT INTO users (email,preferred_locale,email_verified)
			VALUES ($1,$2,false) ON CONFLICT (email) WHERE email IS NOT NULL
			DO NOTHING RETURNING `+userColumns, canonical, locale)
		err := scanUser(row, &user)
		if errors.Is(err, pgx.ErrNoRows) {
			if finish != nil {
				return finish(ctx, tx, nil)
			}
			return nil
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO user_credentials (user_id,password_hash) VALUES ($1,$2)`, user.ID, phc)
		if err == nil && finish != nil {
			return finish(ctx, tx, &user)
		}
		return err
	})
	if err != nil {
		return User{}, storeError(err)
	}
	if user.ID == "" {
		return User{}, ErrEmailExists
	}
	return user, nil
}

// UserByEmail returns the non-deleted account for the canonical address.
func (s *Store) UserByEmail(ctx context.Context, email string) (User, error) {
	canonical, err := CanonicalEmail(email)
	if err != nil {
		return User{}, err
	}
	return s.user(ctx, `SELECT `+userColumns+` FROM users WHERE email=$1 AND status <> 'deleted'`, canonical)
}

// UserByID returns the non-deleted account, including its current status.
func (s *Store) UserByID(ctx context.Context, id string) (User, error) {
	return s.user(ctx, `SELECT `+userColumns+` FROM users WHERE id=$1 AND status <> 'deleted'`, id)
}

func (s *Store) user(ctx context.Context, query, value string) (User, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var user User
	err := scanUser(s.db.QueryRow(ctx, query, value), &user)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, storeError(err)
	}
	return user, nil
}

func scanUser(row pgx.Row, user *User) error {
	return row.Scan(&user.ID, &user.Email, &user.EmailVerified, &user.Status, &user.PreferredLocale)
}

// Password returns ErrNoPassword for an absent credential, including accounts
// that use Google only. A missing credential is never a successful verification.
func (s *Store) Password(ctx context.Context, userID string) (password.Digest, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var phc string
	err := s.db.QueryRow(ctx, `SELECT c.password_hash FROM user_credentials c
		JOIN users u ON u.id=c.user_id WHERE c.user_id=$1 AND u.status <> 'deleted'`, userID).Scan(&phc)
	if errors.Is(err, pgx.ErrNoRows) {
		return password.Digest{}, ErrNoPassword
	}
	if err != nil {
		return password.Digest{}, storeError(err)
	}
	return password.Parse(phc)
}

func storeError(err error) error {
	var pg *pgconn.PgError
	switch {
	case errors.Is(err, context.Canceled):
		return context.Canceled
	case errors.Is(err, context.DeadlineExceeded):
		return context.DeadlineExceeded
	case postgres.IsUnavailable(err):
		return postgres.ErrUnavailable
	case errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "uq_users_active_email":
		return ErrEmailExists
	default:
		return ErrStore
	}
}
