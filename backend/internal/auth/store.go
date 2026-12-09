package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// SessionResponse contains credentials; it must never be logged.
type SessionResponse struct {
	UserID           string `json:"user_id"`
	Provider         string `json:"provider"`
	AccessToken      string `json:"access_token"`
	RefreshToken     string `json:"refresh_token"`
	ExpiresAt        int64  `json:"expires_at"`
	RefreshExpiresAt int64  `json:"refresh_expires_at"`
}

type sessionDB struct {
	pool *pgxpool.Pool
	key  []byte
}

func (s sessionDB) create(ctx context.Context, provider, subject, device string) (SessionResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return SessionResponse{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialise first sign-ins for the same identity, including across API instances.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, provider+":"+subject); err != nil {
		return SessionResponse{}, err
	}
	var user string
	err = tx.QueryRow(ctx, `SELECT user_id FROM auth_identities WHERE provider=$1 AND subject_hash=$2`, provider, subject).Scan(&user)
	if errors.Is(err, pgx.ErrNoRows) {
		user, err = randomToken()
		if err == nil {
			_, err = tx.Exec(ctx, `INSERT INTO auth_users(id) VALUES($1)`, user)
		}
		if err == nil {
			_, err = tx.Exec(ctx, `INSERT INTO auth_identities(provider,subject_hash,user_id) VALUES($1,$2,$3)`, provider, subject, user)
		}
	}
	if err != nil {
		return SessionResponse{}, err
	}
	family, err := randomToken()
	if err != nil {
		return SessionResponse{}, err
	}
	now := time.Now()
	expires := now.Add(refreshTTL)
	if _, err = tx.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,device_hash,provider,expires_at) VALUES($1,$2,$3,$4,$5)`, family, user, device, provider, expires); err != nil {
		return SessionResponse{}, err
	}
	result, err := s.tokens(ctx, tx, user, device, family, provider, expires, now)
	if err != nil {
		return SessionResponse{}, err
	}
	return result, tx.Commit(ctx)
}

func (s sessionDB) tokens(ctx context.Context, tx pgx.Tx, user, device, family, provider string, expires, now time.Time) (SessionResponse, error) {
	refresh, err := randomToken()
	if err != nil {
		return SessionResponse{}, err
	}
	access, err := issueAccess(s.key, user, device, family, now)
	if err != nil {
		return SessionResponse{}, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO auth_refresh_tokens(token_hash,session_id) VALUES($1,$2)`, digest(refresh), family)
	return SessionResponse{user, provider, access, refresh, now.Add(accessTTL).Unix(), expires.Unix()}, err
}

func (s sessionDB) refresh(ctx context.Context, raw, device string) (SessionResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return SessionResponse{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var family, user, storedDevice, provider string
	var expires time.Time
	var used, revoked *time.Time
	// Lock the family first, then the token: all rotations/revocations share this lock order.
	err = tx.QueryRow(ctx, `SELECT s.id,s.user_id,s.device_hash,s.provider,s.expires_at,s.revoked_at
FROM auth_sessions s JOIN auth_refresh_tokens t ON t.session_id=s.id
WHERE t.token_hash=$1 FOR UPDATE OF s`, digest(raw)).Scan(&family, &user, &storedDevice, &provider, &expires, &revoked)
	if errors.Is(err, pgx.ErrNoRows) {
		return SessionResponse{}, errUnauthorized
	}
	if err != nil {
		return SessionResponse{}, err
	}
	if err = tx.QueryRow(ctx, `SELECT used_at FROM auth_refresh_tokens WHERE token_hash=$1`, digest(raw)).Scan(&used); err != nil {
		return SessionResponse{}, err
	}
	if storedDevice != device || used != nil {
		if _, err = tx.Exec(ctx, `UPDATE auth_sessions SET revoked_at=now() WHERE id=$1`, family); err != nil {
			return SessionResponse{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return SessionResponse{}, err
		}
		return SessionResponse{}, errUnauthorized
	}
	now := time.Now()
	if revoked != nil || !now.Before(expires) {
		return SessionResponse{}, errUnauthorized
	}
	if _, err = tx.Exec(ctx, `UPDATE auth_refresh_tokens SET used_at=now() WHERE token_hash=$1`, digest(raw)); err != nil {
		return SessionResponse{}, err
	}
	result, err := s.tokens(ctx, tx, user, device, family, provider, expires, now)
	if err != nil {
		return SessionResponse{}, err
	}
	return result, tx.Commit(ctx)
}

func (s sessionDB) logout(ctx context.Context, token, device string) error {
	_, err := s.pool.Exec(ctx, `UPDATE auth_sessions SET revoked_at=now() WHERE device_hash=$1 AND id=(SELECT session_id FROM auth_refresh_tokens WHERE token_hash=$2)`, device, digest(token))
	return err
}

func (s sessionDB) active(ctx context.Context, c *accessClaims) (bool, error) {
	var exists bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM auth_sessions WHERE id=$1 AND user_id=$2 AND device_hash=$3 AND revoked_at IS NULL AND expires_at>now())`, c.Family, c.Subject, c.Device).Scan(&exists)
	return exists, err
}
