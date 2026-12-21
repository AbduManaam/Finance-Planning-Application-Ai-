package identity

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/postgres"
)

// EmailAction is selected by the server, never inferred from a submitted token.
type EmailAction string

// Supported purposes match the email_action_tokens constraint.
const (
	EmailVerification EmailAction = "email_verify"
	PasswordRecovery  EmailAction = "password_reset"
)

// ErrInvalidEmailAction hides account eligibility, token state and binding failures.
var ErrInvalidEmailAction = errors.New("identity: invalid or expired email action")

func (p EmailAction) lifetime() time.Duration {
	switch p {
	case EmailVerification:
		return 24 * time.Hour
	case PasswordRecovery:
		return 20 * time.Minute
	default:
		return 0
	}
}

// EmailActionToken is an in-memory delivery result. Its fields are deliberately
// private so a response encoder cannot inadvertently return a recovery secret.
type EmailActionToken struct {
	target, raw string
}

// ForDelivery exposes the locked recipient and secret to a post-commit sender only.
func (t EmailActionToken) ForDelivery() (email, token string) { return t.target, t.raw }
func (EmailActionToken) String() string                       { return "identity.EmailActionToken[redacted]" }

// GoString redacts diagnostic dumps.
func (t EmailActionToken) GoString() string { return t.String() }

// LogValue prevents structured logging of tokens and email addresses.
func (t EmailActionToken) LogValue() slog.Value { return slog.StringValue(t.String()) }

// MarshalJSON prevents the delivery result from becoming an API response.
func (EmailActionToken) MarshalJSON() ([]byte, error) {
	return nil, errors.New("identity: email action delivery cannot be serialised")
}

// EmailActionService borrows the identity store. PostgreSQL owns all token state.
type EmailActionService struct {
	store *Store
	clock clock.Clock
}

// NewEmailActionService requires the same clock and repository as authentication.
func NewEmailActionService(store *Store, clk clock.Clock) (*EmailActionService, error) {
	if store == nil || store.db == nil {
		return nil, postgres.ErrUnavailable
	}
	if clk == nil {
		return nil, errors.New("identity: clock is required")
	}
	return &EmailActionService{store: store, clock: clk}, nil
}

func (s *EmailActionService) now() time.Time { return s.clock.Now().UTC().Truncate(time.Microsecond) }

func (s *EmailActionService) transact(ctx context.Context, fn func(context.Context, pgx.Tx) error) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error { return fn(ctx, tx) })
	switch {
	case err == nil:
		return nil
	case errors.Is(err, ErrInvalidEmailAction):
		return ErrInvalidEmailAction
	default:
		return storeError(err)
	}
}

// Issue replaces pending tokens of this purpose only. No secret leaves a failed commit.
func (s *EmailActionService) Issue(ctx context.Context, purpose EmailAction, target User) (EmailActionToken, error) {
	var token EmailActionToken
	err := s.transact(ctx, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		token, err = s.issueTx(ctx, tx, purpose, target)
		return err
	})
	if err != nil {
		return EmailActionToken{}, err
	}
	return token, nil
}

// issueTx also fits the registration transaction. The caller must propagate
// errors and discard the result unless the enclosing transaction commits.
func (s *EmailActionService) issueTx(ctx context.Context, tx pgx.Tx, purpose EmailAction, target User) (EmailActionToken, error) {
	var zero EmailActionToken
	if purpose.lifetime() == 0 {
		return zero, ErrInvalidEmailAction
	}
	owner, err := lockActionOwner(ctx, tx, purpose, target.ID, &target)
	if err != nil {
		return zero, err
	}
	raw, err := newOpaqueToken(rand.Reader)
	if err != nil {
		return zero, err
	}
	hash := sha256.Sum256([]byte(raw))
	now := s.now()
	if err = revokePending(ctx, tx, owner.ID, purpose, now); err != nil {
		return zero, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO email_action_tokens
  (user_id,purpose,token_hash,target_email,created_at,expires_at)
  VALUES($1,$2,$3,$4,$5,$6)`, owner.ID, purpose, hash[:], owner.Email, now, now.Add(purpose.lifetime()))
	if err != nil {
		return zero, err
	}
	if err = auditAccount(ctx, tx, string(purpose)+"_token_issued", "success", &owner.ID); err != nil {
		return zero, err
	}
	return EmailActionToken{target: owner.Email, raw: raw}, nil
}

// Always lock the user before any action row, including during resend. This
// serialises even the first issuance when no previous token exists.
func lockActionOwner(ctx context.Context, tx pgx.Tx, purpose EmailAction, id string, expected *User) (User, error) {
	if err := uuid.Validate(id); err != nil {
		return User{}, ErrInvalidEmailAction
	}
	var owner User
	err := scanUser(tx.QueryRow(ctx, `SELECT `+userColumns+` FROM users
 WHERE id=$1 AND status='active' AND blocked_at IS NULL AND deleted_at IS NULL FOR UPDATE`, id), &owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrInvalidEmailAction
	}
	if err != nil {
		return User{}, err
	}
	if purpose == EmailVerification && owner.EmailVerified {
		return User{}, ErrInvalidEmailAction
	}
	if expected != nil {
		email, err := validatedEmail(expected.Email)
		if err != nil || owner.ID != expected.ID || owner.Email != email {
			return User{}, ErrInvalidEmailAction
		}
	}
	return owner, nil
}

// Consume resolves the owner from the hash. A known account can be supplied as
// an additional constraint. Anonymous flows must use the locked owner passed to
// apply. The callback must perform database work only and leave commit to Consume.
func (s *EmailActionService) Consume(ctx context.Context, purpose EmailAction, raw string, expected *User,
	apply func(context.Context, pgx.Tx, User) error) error {
	hash, valid := opaqueTokenHash(raw)
	if !valid || purpose.lifetime() == 0 || apply == nil {
		return ErrInvalidEmailAction
	}
	return s.transact(ctx, func(ctx context.Context, tx pgx.Tx) error {
		// Discovery is not an authorisation decision. Recheck the complete
		// binding under both locks and sample the clock only after lock waits.
		var id string
		err := tx.QueryRow(ctx, `SELECT user_id FROM email_action_tokens
    WHERE token_hash=$1 AND purpose=$2 AND used_at IS NULL AND revoked_at IS NULL`, hash[:], purpose).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidEmailAction
		}
		if err != nil {
			return err
		}
		owner, err := lockActionOwner(ctx, tx, purpose, id, expected)
		if err != nil {
			return err
		}
		var created, expires time.Time
		err = tx.QueryRow(ctx, `SELECT created_at,expires_at FROM email_action_tokens
    WHERE token_hash=$1 AND purpose=$2 AND user_id=$3 AND target_email=$4
    AND used_at IS NULL AND revoked_at IS NULL FOR UPDATE`, hash[:], purpose, id, owner.Email).Scan(&created, &expires)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidEmailAction
		}
		if err != nil {
			return err
		}
		now := s.now()
		if now.Before(created) || !now.Before(expires) || expires.After(created.Add(purpose.lifetime())) {
			return ErrInvalidEmailAction
		}
		tag, err := tx.Exec(ctx, `UPDATE email_action_tokens SET used_at=$2
    WHERE token_hash=$1 AND used_at IS NULL AND revoked_at IS NULL`, hash[:], now)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ErrInvalidEmailAction
		}
		if err = revokePending(ctx, tx, id, purpose, now); err != nil {
			return err
		}
		if err = apply(ctx, tx, owner); err != nil {
			return err
		}
		return auditAccount(ctx, tx, string(purpose)+"_token_consumed", "success", &id)
	})
}

// Revoke invalidates outstanding links even if the account is now blocked.
func (s *EmailActionService) Revoke(ctx context.Context, purpose EmailAction, userID string) error {
	if purpose.lifetime() == 0 || uuid.Validate(userID) != nil {
		return ErrInvalidEmailAction
	}
	return s.transact(ctx, func(ctx context.Context, tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, userID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidEmailAction
		}
		if err != nil {
			return err
		}
		return revokePending(ctx, tx, id, purpose, s.now())
	})
}

func revokePending(ctx context.Context, tx pgx.Tx, id string, purpose EmailAction, now time.Time) error {
	tag, err := tx.Exec(ctx, `UPDATE email_action_tokens SET revoked_at=$3
 WHERE user_id=$1 AND purpose=$2 AND used_at IS NULL AND revoked_at IS NULL`, id, purpose, now)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	return auditAccount(ctx, tx, string(purpose)+"_token_revoked", "success", &id)
}
