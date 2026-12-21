package identity

import (
	"context"
	"crypto/hmac"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Lock order for issuance, refresh and future account/reset writers is user,
// credential or OAuth link, device, family, token. Separate statements ensure the order does
// not depend on the query planner. Authorisation is checked after locking.
type sessionAccount struct {
	eligible            bool
	blocked, unverified bool
	revision            time.Time
	proof               [32]byte
}

func lockUser(ctx context.Context, tx pgx.Tx, user string) (sessionAccount, error) {
	var a sessionAccount
	var status string
	var verified, blocked bool
	err := tx.QueryRow(ctx, `SELECT status,email_verified,blocked_at IS NOT NULL
  FROM users WHERE id=$1 AND deleted_at IS NULL FOR SHARE`, user).Scan(&status, &verified, &blocked)
	if errors.Is(err, pgx.ErrNoRows) {
		return sessionAccount{}, nil
	}
	if err != nil {
		return a, err
	}
	a.blocked = status == "blocked" || blocked
	a.unverified = !verified
	a.eligible = status == "active" && !blocked && verified
	return a, nil
}

func lockAccount(ctx context.Context, tx pgx.Tx, user, method string) (sessionAccount, error) {
	a, err := lockUser(ctx, tx, user)
	if err != nil {
		return a, err
	}
	if method == "google" {
		err = tx.QueryRow(ctx, `SELECT linked_at FROM oauth_identities
			WHERE user_id=$1 AND provider='google' AND provider_email_verified FOR SHARE`, user).Scan(&a.revision)
		if errors.Is(err, pgx.ErrNoRows) {
			return sessionAccount{}, nil
		}
		return a, err
	}
	if method != "password" {
		return sessionAccount{}, nil
	}
	var phc string
	err = tx.QueryRow(ctx, `SELECT password_updated_at,password_hash FROM user_credentials WHERE user_id=$1 FOR SHARE`, user).Scan(&a.revision, &phc)
	if errors.Is(err, pgx.ErrNoRows) {
		return sessionAccount{}, nil
	}
	if err != nil {
		return a, err
	}
	a.proof = credentialProof(user, phc)
	return a, nil
}

func (s *SessionService) now() time.Time { return s.clock.Now().UTC().Truncate(time.Microsecond) }

// Create establishes an independent password session from a successful
// B06.3 verification. The client never selects an existing database device ID.
func (s *SessionService) Create(ctx context.Context, id AuthenticatedIdentity, install string) (SessionTokens, error) {
	return s.create(ctx, id, install, nil)
}

func (s *SessionService) create(ctx context.Context, id AuthenticatedIdentity, install string, login *loginDetails) (SessionTokens, error) {
	fingerprint := s.fingerprint(install)
	if fingerprint == nil || id.UserID == "" || id.PasswordUpdatedAt.IsZero() || id.credentialProof == ([32]byte{}) {
		return SessionTokens{}, ErrInvalidCredentials
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var result SessionTokens
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		a, err := lockAccount(ctx, tx, id.UserID, "password")
		if err != nil {
			return err
		}
		if !a.eligible || !a.revision.Equal(id.PasswordUpdatedAt) || !hmac.Equal(a.proof[:], id.credentialProof[:]) {
			return ErrInvalidCredentials
		}
		f := family{user: id.UserID, method: "password"}
		var version *string
		if login != nil {
			// Read the response profile under the same user lock. A changed
			// login address must not redirect a successful password check.
			version = login.version
			err = tx.QueryRow(ctx, `SELECT id,email,email_verified,preferred_locale,created_at,
				EXISTS(SELECT 1 FROM oauth_identities WHERE user_id=users.id AND provider='google')
				FROM users WHERE id=$1 AND email=$2`, f.user, login.email).Scan(&login.profile.ID, &login.profile.Email,
				&login.profile.Verified, &login.profile.Locale, &login.profile.Created, &login.profile.Methods.Google)
			if err != nil {
				return err
			}
			login.profile.Methods.Password = true
		}
		result, err = s.startSession(ctx, tx, &f, fingerprint, version, a.revision)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) || errors.Is(err, ErrInvalidCredentials) {
		return SessionTokens{}, ErrInvalidCredentials
	}
	if err != nil {
		return SessionTokens{}, storeError(err)
	}
	return result, nil
}

// startSession runs only after the caller locks and validates the user's proof.
func (s *SessionService) startSession(ctx context.Context, tx pgx.Tx, f *family, fingerprint []byte, version *string, revision time.Time) (SessionTokens, error) {
	err := tx.QueryRow(ctx, `INSERT INTO devices(user_id,device_fingerprint_hash,app_version) VALUES ($1,$2,$3)
   ON CONFLICT (user_id,device_fingerprint_hash) DO UPDATE SET last_seen_at=clock_timestamp(),
   app_version=COALESCE(EXCLUDED.app_version, devices.app_version)
   WHERE devices.user_id=$1 AND devices.is_active AND devices.revoked_at IS NULL
   RETURNING id`, f.user, fingerprint, version).Scan(&f.device)
	if err != nil {
		return SessionTokens{}, err
	}
	f.created = s.now()
	if f.created.Before(revision) {
		return SessionTokens{}, ErrInvalidCredentials
	}
	f.expiry = f.created.Add(sessionLifetime)
	err = tx.QueryRow(ctx, `INSERT INTO user_sessions(user_id,device_id,auth_method,created_at,last_refreshed_at,expires_at)
   VALUES ($1,$2,$5,$3,$3,$4) RETURNING id`, f.user, f.device, f.created, f.expiry, f.method).Scan(&f.id)
	if err != nil {
		return SessionTokens{}, err
	}
	return s.issue(ctx, tx, *f, nil, f.created)
}

type lockedRefresh struct {
	family
	accountDenial              error
	token                      string
	rotated, revoked, eligible bool
	deadline                   time.Time
}

func lockRefresh(ctx context.Context, tx pgx.Tx, hash [32]byte, fingerprint []byte) (lockedRefresh, error) {
	var r lockedRefresh
	// Discovery only. Recheck the complete binding and the token after waiting.
	err := tx.QueryRow(ctx, `SELECT s.user_id,s.device_id,s.id,s.auth_method FROM refresh_tokens t
  JOIN user_sessions s ON s.id=t.session_id WHERE t.token_hash=$1`, hash[:]).Scan(&r.user, &r.device, &r.id, &r.method)
	if err != nil {
		return r, err
	}
	a, err := lockAccount(ctx, tx, r.user, r.method)
	if err != nil {
		return r, err
	}
	var active bool
	var stored []byte
	err = tx.QueryRow(ctx, `SELECT is_active AND revoked_at IS NULL,device_fingerprint_hash
  FROM devices WHERE id=$1 AND user_id=$2 FOR UPDATE`, r.device, r.user).Scan(&active, &stored)
	if err != nil {
		return r, err
	}
	err = tx.QueryRow(ctx, `SELECT created_at,expires_at,revoked_at IS NOT NULL FROM user_sessions
  WHERE id=$1 AND user_id=$2 AND device_id=$3 AND auth_method=$4 FOR UPDATE`,
		r.id, r.user, r.device, r.method).Scan(&r.created, &r.expiry, &r.revoked)
	if err != nil {
		return r, err
	}
	bound := active && hmac.Equal(stored, fingerprint) && !a.revision.After(r.created)
	r.eligible = a.eligible && bound
	if bound && a.blocked {
		r.accountDenial = ErrAccountBlocked
	} else if bound && a.unverified {
		r.accountDenial = ErrEmailNotVerified
	}
	err = tx.QueryRow(ctx, `SELECT id,rotated_at IS NOT NULL,expires_at FROM refresh_tokens
  WHERE token_hash=$1 AND session_id=$2 FOR UPDATE`, hash[:], r.id).Scan(&r.token, &r.rotated, &r.deadline)
	return r, err
}

// Rotate consumes one credential. Even a lost response does not allow a second
// use. A replay is a committed security decision, never a transaction error.
func (s *SessionService) Rotate(ctx context.Context, raw, install string) (SessionTokens, error) {
	hash, err := refreshHash(raw)
	if err != nil {
		return SessionTokens{}, err
	}
	fingerprint := s.fingerprint(install)
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var result SessionTokens
	var replay *family
	err = pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		r, err := lockRefresh(ctx, tx, hash, fingerprint)
		if err != nil {
			return err
		}
		now := s.now()
		switch {
		case r.revoked:
			return errSessionRevoked
		case !now.Before(r.expiry):
			return ErrSessionExpired
		case r.rotated:
			if _, err = tx.Exec(ctx, `UPDATE user_sessions SET revoked_at=$2,revoked_reason='reuse_detected' WHERE id=$1`, r.id, now); err != nil {
				return err
			}
			replay = &r.family
			return r.audit(ctx, tx, "refresh_reuse_detected", "denied")
		case r.expiry.Unix() <= now.Unix():
			// No whole second remains for a valid access JWT.
			return ErrSessionExpired
		case r.accountDenial != nil:
			return r.accountDenial
		case !r.eligible || now.Before(r.created) || r.expiry.After(r.created.Add(sessionLifetime)) ||
			!now.Before(r.deadline) || r.deadline.After(r.expiry):
			return ErrInvalidRefresh
		}
		if err := r.consume(ctx, tx, now); err != nil {
			return err
		}
		result, err = s.issue(ctx, tx, r.family, &r.token, now)
		return err
	})
	switch {
	case errors.Is(err, errSessionRevoked), errors.Is(err, ErrAccountBlocked), errors.Is(err, ErrEmailNotVerified):
		return SessionTokens{}, errors.Join(ErrInvalidRefresh, err)
	case errors.Is(err, pgx.ErrNoRows), errors.Is(err, ErrInvalidRefresh):
		return SessionTokens{}, ErrInvalidRefresh
	case errors.Is(err, ErrSessionExpired):
		return SessionTokens{}, ErrSessionExpired
	case err != nil:
		return SessionTokens{}, storeError(err)
	case replay != nil:
		ttl := replay.expiry.Sub(s.clock.Now())
		if err := s.client.MarkSessionRevoked(ctx, uuid.MustParse(replay.id), ttl); err != nil {
			s.log.WarnContext(ctx, "session revocation hint unavailable")
		}
		return SessionTokens{}, ErrRefreshReuse
	}
	return result, nil
}

func (r lockedRefresh) consume(ctx context.Context, tx pgx.Tx, now time.Time) error {
	tag, err := tx.Exec(ctx, `UPDATE refresh_tokens SET rotated_at=$2 WHERE id=$1 AND rotated_at IS NULL`, r.token, now)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrInvalidRefresh
	}
	if _, err = tx.Exec(ctx, `UPDATE user_sessions SET last_refreshed_at=$2 WHERE id=$1`, r.id, now); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE devices SET last_seen_at=$2 WHERE id=$1`, r.device, now)
	return err
}
