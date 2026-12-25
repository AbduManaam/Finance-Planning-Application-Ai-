package identity

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
)

// Keep the write contract independent of the response and database models.
type profilePatch struct {
	Locale *string `json:"preferred_locale"`
}

func (p profilePatch) Validate(v *httpapi.Validator) {
	v.String("preferred_locale", p.Locale, httpapi.StringRule{Required: true, OneOf: []string{"en", "ml", "hi"}})
}

func (m *Module) getProfile(w http.ResponseWriter, r *http.Request) {
	m.serveProfile(w, r, nil)
}

func (m *Module) patchProfile(w http.ResponseWriter, r *http.Request) {
	in, err := httpapi.DecodeJSON[profilePatch](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	m.serveProfile(w, r, in.Locale)
}

func (m *Module) serveProfile(w http.ResponseWriter, r *http.Request, locale *string) {
	a, ok := FromContext(r.Context())
	if !ok {
		grantError(w, r, httpapi.ErrUnauthorized)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	var p loginProfile
	var err error
	if locale == nil {
		p, err = m.sessions.readProfile(ctx, m.sessions.store.db, a)
	} else {
		p, err = m.sessions.updateProfile(ctx, a, *locale)
	}
	if err != nil {
		grantError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, p)
}

type profileReader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

// Read only the public projection. Check the grant and both method flags in
// the same snapshot, without retrieving credential hashes or provider IDs.
func (s *SessionService) readProfile(ctx context.Context, db profileReader, a AuthContext) (loginProfile, error) {
	var p loginProfile
	var created, deadline time.Time
	err := db.QueryRow(ctx, `SELECT u.id,u.email,u.email_verified,u.preferred_locale,u.created_at,
  EXISTS(SELECT FROM user_credentials c WHERE c.user_id=u.id),
  EXISTS(SELECT FROM oauth_identities o WHERE o.user_id=u.id AND o.provider='google'),
  s.created_at,s.expires_at`+activeGrants+` AND s.id=$3 AND d.id=$4`,
		a.UserID, s.now(), a.SessionID, a.DeviceID).Scan(&p.ID, &p.Email, &p.Verified, &p.Locale, &p.Created,
		&p.Methods.Password, &p.Methods.Google, &created, &deadline)
	if errors.Is(err, pgx.ErrNoRows) {
		return loginProfile{}, httpapi.ErrRevoked
	}
	if err != nil {
		return loginProfile{}, storeError(err)
	}
	if err = s.checkSessionTime(created, deadline, a.IssuedAt, a.ExpiresAt); err != nil {
		return loginProfile{}, err
	}
	return p, nil
}

func (s *SessionService) updateProfile(ctx context.Context, a AuthContext, locale string) (loginProfile, error) {
	var p loginProfile
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		// Match logout and reset ordering. A separate statement after the
		// lock observes any revocation committed while this request waited.
		var blocked, verified bool
		err := tx.QueryRow(ctx, `SELECT status='blocked' OR blocked_at IS NOT NULL,email_verified
  FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, a.UserID).Scan(&blocked, &verified)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return httpapi.ErrRevoked
		case err != nil:
			return err
		case blocked:
			return ErrAccountBlocked
		case !verified:
			return ErrEmailNotVerified
		}
		p, err = s.readProfile(ctx, tx, a)
		if err != nil {
			return err
		}
		if err = tx.QueryRow(ctx, `UPDATE users SET preferred_locale=$2,updated_at=$3
  WHERE id=$1 RETURNING preferred_locale`, a.UserID, locale, s.now()).Scan(&p.Locale); err != nil {
			return err
		}
		return auditAccount(ctx, tx, "profile_updated", "success", &a.UserID)
	})
	switch {
	case err == nil:
		return p, nil
	case errors.Is(err, httpapi.ErrRevoked), errors.Is(err, httpapi.ErrExpired), errors.Is(err, httpapi.ErrUnauthorized),
		errors.Is(err, ErrSessionExpired), errors.Is(err, ErrAccountBlocked), errors.Is(err, ErrEmailNotVerified):
		return loginProfile{}, err
	default:
		return loginProfile{}, storeError(err)
	}
}
