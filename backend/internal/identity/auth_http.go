package identity

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

var (
	appVersion        = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9._-]+)?$`)
	errSessionRevoked = errors.New("identity: revoked session")
)

type loginRequest struct {
	Email    *string `json:"email"`
	Password *string `json:"password"`
	Device   *string `json:"device_id"`
	Platform *string `json:"platform"`
	Version  *string `json:"app_version"`
}

func (in loginRequest) Validate(v *httpapi.Validator) {
	v.String("email", in.Email, httpapi.StringRule{Required: true, Min: 3, Max: 320, Format: func(raw string) bool {
		email, err := validatedEmail(raw)
		if err != nil {
			return false
		}
		*in.Email = email
		return true
	}})
	v.String("password", in.Password, httpapi.StringRule{Required: true, Min: 1, Max: 128})
	v.String("device_id", in.Device, httpapi.StringRule{Required: true, Format: httpapi.UUIDv4Format})
	v.String("platform", in.Platform, httpapi.StringRule{OneOf: []string{"android"}})
	v.String("app_version", in.Version, httpapi.StringRule{Min: 1, Max: 32, Format: appVersion.MatchString})
}

type refreshRequest struct {
	Token  *string `json:"refresh_token"`
	Device *string `json:"device_id"`
}

func (in refreshRequest) Validate(v *httpapi.Validator) {
	v.String("refresh_token", in.Token, httpapi.StringRule{Required: true, Format: func(raw string) bool {
		_, err := refreshHash(raw)
		return err == nil
	}})
	v.String("device_id", in.Device, httpapi.StringRule{Required: true, Format: httpapi.UUIDv4Format})
}

type loginDetails struct {
	email   string
	version *string
	profile loginProfile
}

type loginProfile struct {
	ID       string    `json:"id"`
	Email    string    `json:"email"`
	Verified bool      `json:"email_verified"`
	Locale   string    `json:"preferred_locale"`
	Created  time.Time `json:"created_at"`
	Methods  struct {
		Password bool `json:"password"`
		Google   bool `json:"google_linked"`
	} `json:"auth_methods"`
}

type loginSession struct {
	ID      string    `json:"id"`
	Device  string    `json:"device_id"`
	Method  string    `json:"auth_method"`
	Expires time.Time `json:"expires_at"`
}

// This wire type is constructed only for a committed result.
type tokenResponse struct {
	Type          string        `json:"token_type"`
	Access        string        `json:"access_token"`
	Seconds       int64         `json:"access_expires_in"`
	AccessExpiry  time.Time     `json:"access_expires_at"`
	Refresh       string        `json:"refresh_token"`
	RefreshExpiry time.Time     `json:"refresh_expires_at"`
	SessionID     string        `json:"session_id,omitempty"`
	Session       *loginSession `json:"session,omitempty"`
	User          *loginProfile `json:"user,omitempty"`
}

func (tokenResponse) String() string         { return "[redacted]" }
func (v tokenResponse) GoString() string     { return v.String() }
func (v tokenResponse) LogValue() slog.Value { return slog.StringValue(v.String()) }

func (m *Module) writeTokens(w http.ResponseWriter, r *http.Request, pair SessionTokens, user *loginProfile) {
	expiry := pair.Access.ExpiresAt()
	remaining := expiry.Unix() - m.clock.Now().Unix()
	if remaining <= 0 || remaining > 900 {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	body := tokenResponse{Type: "Bearer", Access: pair.Access.Raw(), Seconds: remaining, AccessExpiry: expiry,
		Refresh: pair.RefreshToken(), RefreshExpiry: pair.ExpiresAt.UTC(), User: user}
	if user == nil {
		body.SessionID = pair.SessionID
	} else {
		body.Session = &loginSession{ID: pair.SessionID, Device: pair.DeviceID, Method: pair.method, Expires: body.RefreshExpiry}
	}
	httpapi.WriteJSON(w, r, http.StatusOK, body)
}

func authError(w http.ResponseWriter, r *http.Request, err error) {
	var limit *LoginRateLimit
	switch {
	case errors.As(err, &limit):
		httpapi.WriteRateLimit(w, r, limit.RetryAfter)
		return
	case errors.Is(err, ErrInvalidCredentials):
		err = httpapi.ErrCredentials
	case errors.Is(err, ErrAccountBlocked):
		err = httpapi.ErrBlocked
	case errors.Is(err, ErrEmailNotVerified):
		err = httpapi.ErrUnverified
	case errors.Is(err, ErrRefreshReuse):
		err = httpapi.ErrReuse
	case errors.Is(err, ErrSessionExpired):
		err = httpapi.ErrSessionExpired
	case errors.Is(err, errSessionRevoked):
		err = httpapi.ErrSessionRevoked
	case errors.Is(err, ErrInvalidRefresh):
		err = httpapi.ErrRefresh
	case errors.Is(err, redis.ErrRateLimitUnavailable), errors.Is(err, redis.ErrRateLimitCapacity):
		err = postgres.ErrUnavailable
	}
	httpapi.WriteError(w, r, err)
}

func (m *Module) secureRequest(w http.ResponseWriter, r *http.Request) bool {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Pragma", "no-cache")
	if m.requireHTTPS && !httpapi.SecureOrigin(r) {
		httpapi.WriteError(w, r, httpapi.ErrBearerRequest)
		return false
	}
	return true
}

func (m *Module) login(w http.ResponseWriter, r *http.Request) {
	if !m.secureRequest(w, r) {
		return
	}
	in, err := httpapi.DecodeJSON[loginRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	if m.passwords == nil || m.sessions == nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	password := []byte(*in.Password)
	*in.Password = ""
	id, err := m.passwords.Authenticate(r.Context(), httpapi.ClientIP(r.Context()), *in.Email, password)
	clear(password)
	if err != nil {
		authError(w, r, err)
		return
	}
	details := loginDetails{email: *in.Email, version: in.Version}
	pair, err := m.sessions.create(r.Context(), id, strings.ToLower(*in.Device), &details)
	if err != nil {
		authError(w, r, err)
		return
	}
	m.writeTokens(w, r, pair, &details.profile)
}

// This indexed lookup supplies a trusted quota key only. No Redis round trip
// holds a transaction open. Rotate rechecks the token and ownership under lock.
func (s *Store) refreshSubject(ctx context.Context, raw string) (string, error) {
	hash, err := refreshHash(raw)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var id string
	err = s.db.QueryRow(ctx, `SELECT session_id FROM refresh_tokens WHERE token_hash=$1`, hash[:]).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrInvalidRefresh
	}
	if err != nil {
		return "", storeError(err)
	}
	return id, nil
}

func (m *Module) refresh(w http.ResponseWriter, r *http.Request) {
	if !m.secureRequest(w, r) {
		return
	}
	ip := httpapi.ClientIP(r.Context())
	if m.sessions == nil || !ip.IsValid() || ip.IsUnspecified() {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	if !httpapi.AllowRequest(w, r, m.refreshSubnet, ip.String()) {
		return
	}
	in, err := httpapi.DecodeJSON[refreshRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	id, err := m.sessions.store.refreshSubject(r.Context(), *in.Token)
	if err != nil {
		authError(w, r, err)
		return
	}
	if !httpapi.AllowRequest(w, r, m.refreshFamily, id) {
		return
	}
	pair, err := m.sessions.Rotate(r.Context(), *in.Token, strings.ToLower(*in.Device))
	if err != nil {
		authError(w, r, err)
		return
	}
	m.writeTokens(w, r, pair, nil)
}
