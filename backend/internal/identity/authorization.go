package identity

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/tokens"
)

// AuthContext is populated only after a successful authoritative check.
// No bearer credential or personal profile is attached to the context.
type AuthContext struct {
	UserID, SessionID, DeviceID, JTI string    `json:"-"`
	IssuedAt                         time.Time `json:"-"`
}

func (AuthContext) String() string { return "identity.AuthContext[redacted]" }

// GoString hides identifiers in diagnostic dumps.
func (a AuthContext) GoString() string { return a.String() }

type authKey struct{}

// FromContext returns the identity validated for this request.
func FromContext(ctx context.Context) (AuthContext, bool) {
	v, ok := ctx.Value(authKey{}).(AuthContext)
	return v, ok
}

const challengeRealm = `Bearer realm="payplan-api"`

func bearer(r *http.Request) (string, error) {
	query, err := url.ParseQuery(r.URL.RawQuery)
	fields := r.Header.Values("Authorization")
	if err != nil || query.Has("access_token") || len(fields) > 1 {
		return "", httpapi.ErrBearerRequest
	}
	// Protected v1 handlers use JSON. Disallow a second, form-encoded source.
	for _, ct := range r.Header.Values("Content-Type") {
		media, _, _ := strings.Cut(ct, ";")
		if strings.EqualFold(strings.TrimSpace(media), "application/x-www-form-urlencoded") {
			return "", httpapi.ErrBearerRequest
		}
	}
	if len(fields) != 1 {
		return "", httpapi.ErrUnauthorized
	}
	scheme, raw, _ := strings.Cut(fields[0], " ")
	raw = strings.TrimLeft(raw, " ")
	if !strings.EqualFold(scheme, "Bearer") || raw == "" {
		return "", httpapi.ErrUnauthorized
	}
	if strings.Contains(raw, ",") {
		return "", httpapi.ErrBearerRequest
	}
	if strings.ContainsAny(raw, " \t\r\n") {
		return "", httpapi.ErrUnauthorized
	}
	return raw, nil
}

// UserAuth verifies the B07.1 token profile, then authorises the current
// database state. A Redis hit, miss or outage cannot grant access.
func (m *Module) UserAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !m.secureRequest(w, r) {
			return
		}
		raw, err := bearer(r)
		if err != nil {
			challenge := challengeRealm
			if errors.Is(err, httpapi.ErrBearerRequest) {
				challenge += `, error="invalid_request"`
			}
			w.Header().Set("WWW-Authenticate", challenge)
			httpapi.WriteError(w, r, err)
			return
		}
		if m.accessTokens == nil || m.sessions == nil {
			httpapi.WriteError(w, r, postgres.ErrUnavailable)
			return
		}
		claims, err := m.accessTokens.Verify(raw)
		switch {
		case errors.Is(err, tokens.ErrExpired):
			err = httpapi.ErrExpired
		case err != nil:
			err = httpapi.ErrUnauthorized
		default:
			err = m.sessions.authorize(r.Context(), claims)
		}
		if err != nil {
			if errors.Is(err, httpapi.ErrUnauthorized) || errors.Is(err, httpapi.ErrRevoked) || errors.Is(err, httpapi.ErrExpired) || errors.Is(err, ErrSessionExpired) {
				w.Header().Set("WWW-Authenticate", challengeRealm+`, error="invalid_token"`)
			}
			authError(w, r, err)
			return
		}
		id := AuthContext{UserID: claims.UserID, SessionID: claims.SessionID, DeviceID: claims.DeviceID, JTI: claims.TokenID, IssuedAt: claims.IssuedAt}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), authKey{}, id)))
	})
}

func (s *SessionService) authorize(ctx context.Context, c tokens.VerifiedClaims) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var status string
	var verified, blocked, revoked bool
	var created, deadline time.Time
	// One statement provides a consistent snapshot of all three relationships.
	err := s.store.db.QueryRow(ctx, `SELECT u.status,u.email_verified,u.blocked_at IS NOT NULL,
   s.created_at,s.expires_at,s.revoked_at IS NOT NULL OR NOT d.is_active OR d.revoked_at IS NOT NULL
  FROM user_sessions s JOIN users u ON u.id=s.user_id
  JOIN devices d ON d.id=s.device_id AND d.user_id=s.user_id
  JOIN user_credentials p ON p.user_id=u.id AND p.password_updated_at<=s.created_at
  WHERE s.user_id=$1 AND s.id=$2 AND s.device_id=$3 AND u.deleted_at IS NULL
   AND s.auth_method='password'`, c.UserID, c.SessionID, c.DeviceID).Scan(&status, &verified, &blocked, &created, &deadline, &revoked)
	if errors.Is(err, pgx.ErrNoRows) {
		return httpapi.ErrRevoked
	}
	if err != nil {
		return postgres.ErrUnavailable
	}
	now := s.clock.Now()
	switch {
	case revoked:
		return httpapi.ErrRevoked
	case !now.Before(deadline):
		return ErrSessionExpired
	case !now.Before(c.ExpiresAt):
		return httpapi.ErrExpired
	case created.After(now) || created.Unix() > c.IssuedAt.Unix() || deadline.After(created.Add(sessionLifetime)) || c.ExpiresAt.After(deadline):
		return httpapi.ErrUnauthorized
	case status != "active" || blocked:
		return ErrAccountBlocked
	case !verified:
		return ErrEmailNotVerified
	}
	return nil
}
