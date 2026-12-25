package identity

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
)

// Only server-issued device IDs and display metadata cross this boundary.
type sessionSummary struct {
	ID        string    `json:"id"`
	Device    string    `json:"device_id"`
	Method    string    `json:"auth_method"`
	Platform  string    `json:"platform"`
	Version   *string   `json:"app_version"`
	Created   time.Time `json:"created_at"`
	Refreshed time.Time `json:"last_refreshed_at"`
	Expires   time.Time `json:"expires_at"`
	Current   bool      `json:"is_current"`
}

const activeGrants = grantSource + `
  AND u.status='active' AND u.blocked_at IS NULL AND u.email_verified
  AND d.is_active AND d.revoked_at IS NULL AND s.revoked_at IS NULL
  AND s.created_at<=$2 AND s.expires_at>$2
  AND s.expires_at<=s.created_at+interval '360 hours'`

func (s *SessionService) activeSessions(ctx context.Context, a AuthContext) ([]sessionSummary, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	// The caller must still be present in the same snapshot as the list.
	rows, err := s.store.db.Query(ctx, `SELECT s.id,d.id,s.auth_method,d.platform,d.app_version,
  s.created_at,s.last_refreshed_at,s.expires_at,s.id=$3 AND d.id=$4`+activeGrants+`
  ORDER BY s.created_at DESC,s.id`, a.UserID, s.now(), a.SessionID, a.DeviceID)
	if err != nil {
		return nil, storeError(err)
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[sessionSummary])
	if err != nil {
		return nil, storeError(err)
	}
	for _, item := range items {
		if item.Current {
			if err := s.checkSessionTime(item.Created, item.Expires, a.IssuedAt, a.ExpiresAt); err != nil {
				return nil, err
			}
			return items, nil
		}
	}
	return nil, httpapi.ErrRevoked
}

type revocation string

const (
	logoutCurrent    revocation = "logout"
	logoutEverywhere revocation = "logout_all"
	revokeSelected   revocation = "session_revoked"
)

func (s *SessionService) revoke(ctx context.Context, a AuthContext, op revocation, target string) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	caller := family{user: a.UserID, device: a.DeviceID, id: a.SessionID}
	var at, expiry time.Time
	var missing bool
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		// Every issuer and rotator takes a shared user lock first. Taking the
		// exclusive lock before reading grants serialises even bulk revocation
		// with refresh, password reset and other session management requests.
		var user string
		if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, a.UserID).Scan(&user); err != nil {
			return err
		}
		at = s.now()
		var created, deadline time.Time
		err := tx.QueryRow(ctx, `SELECT s.created_at,s.expires_at`+activeGrants+`
  AND s.id=$3 AND d.id=$4`, user, at, a.SessionID, a.DeviceID).Scan(&created, &deadline)
		if err != nil {
			return err
		}
		if err = s.checkSessionTime(created, deadline, a.IssuedAt, a.ExpiresAt); err != nil {
			return err
		}

		// The session is the revocation boundary for every refresh descendant.
		// Keep the immutable token hashes and rotation lineage for replay checks.
		if op == logoutEverywhere {
			if _, err = tx.Exec(ctx, `UPDATE user_sessions SET revoked_at=$2,revoked_reason='logout'
  WHERE user_id=$1 AND revoked_at IS NULL`, user, at); err != nil {
				return err
			}
			return caller.audit(ctx, tx, string(op), "success")
		}
		f := family{user: user, id: target}
		err = tx.QueryRow(ctx, `UPDATE user_sessions SET revoked_at=$3,revoked_reason='logout'
  WHERE user_id=$1 AND id=$2 AND revoked_at IS NULL AND expires_at>$3
  RETURNING device_id,expires_at`, user, target, at).Scan(&f.device, &expiry)
		if errors.Is(err, pgx.ErrNoRows) {
			// Never record an untrusted or foreign target in the audit trail.
			missing = true
			return caller.audit(ctx, tx, string(op), "denied")
		}
		if err != nil {
			return err
		}
		return f.audit(ctx, tx, string(op), "success")
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return httpapi.ErrRevoked
	case errors.Is(err, httpapi.ErrExpired), errors.Is(err, ErrSessionExpired), errors.Is(err, httpapi.ErrUnauthorized):
		return err
	case err != nil:
		return storeError(err)
	case missing:
		return httpapi.ErrSessionNotFound
	}

	// Only committed denials may reach Redis. A remote device's JTI is
	// unknown and banning the caller's JTI would log out the wrong device.
	if op == logoutEverywhere {
		err = s.client.MarkRevokedBefore(ctx, uuid.MustParse(a.UserID), at)
	} else {
		err = s.client.MarkSessionRevoked(ctx, uuid.MustParse(target), expiry.Sub(s.clock.Now()))
		if target == a.SessionID {
			err = errors.Join(err, s.client.MarkTokenRevoked(ctx, uuid.MustParse(a.JTI), a.ExpiresAt.Sub(s.clock.Now())))
		}
	}
	if err != nil {
		s.log.WarnContext(ctx, "revocation_cache_write_failed")
	}
	return nil
}

func (m *Module) limitAccountRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a, ok := FromContext(r.Context())
		if !ok {
			httpapi.WriteError(w, r, httpapi.ErrUnauthorized)
			return
		}
		if httpapi.AllowRequest(w, r, m.sessionLimit, a.UserID) {
			next.ServeHTTP(w, r)
		}
	})
}

func (m *Module) listSessions(w http.ResponseWriter, r *http.Request) {
	a, _ := FromContext(r.Context())
	items, err := m.sessions.activeSessions(r.Context(), a)
	if err != nil {
		grantError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, struct {
		Sessions []sessionSummary `json:"sessions"`
	}{items})
}

func (m *Module) logout(w http.ResponseWriter, r *http.Request) {
	a, _ := FromContext(r.Context())
	m.endSessions(w, r, a, logoutCurrent, a.SessionID)
}

func (m *Module) logoutAll(w http.ResponseWriter, r *http.Request) {
	a, _ := FromContext(r.Context())
	m.endSessions(w, r, a, logoutEverywhere, "")
}

func (m *Module) revokeSession(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "sessionId")
	if len(id) != 36 || uuid.Validate(id) != nil {
		httpapi.WriteError(w, r, httpapi.ErrInvalidSessionID)
		return
	}
	a, _ := FromContext(r.Context())
	m.endSessions(w, r, a, revokeSelected, strings.ToLower(id))
}

func (m *Module) endSessions(w http.ResponseWriter, r *http.Request, a AuthContext, op revocation, target string) {
	if err := m.sessions.revoke(r.Context(), a, op, target); err != nil {
		grantError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
