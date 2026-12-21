package identity

import (
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

// GoogleAuthentication keeps the verifier and both mandatory quotas together.
type GoogleAuthentication struct {
	verifier            *GoogleVerifier
	challenge, exchange googleLimits
	linkNonce, link     googleLimits
}

type googleLimits struct {
	subnet, device *redis.RateLimiter
}

// NewGoogleAuthentication is opt-in and deliberately unavailable in production
// pending confirmation of the OAuth registrations and a real Android exchange.
func NewGoogleAuthentication(cfg config.Config, client *redis.Client, clk clock.Clock, key []byte, log *slog.Logger) (*GoogleAuthentication, error) {
	if (cfg.Env != config.EnvDevelopment && cfg.Env != config.EnvTesting) || os.Getenv("PAYPLAN_GOOGLE_ENABLED") != "true" {
		return nil, nil
	}
	verifier, err := NewGoogleVerifier(client, clk)
	if err != nil || len(verifier.presenters) < 2 {
		return nil, ErrGoogleConfig
	}
	cfg.Security.RateLimitFailClosed = true
	g := &GoogleAuthentication{verifier: verifier}
	for name, limits := range map[string]*googleLimits{
		"google_nonce": &g.challenge, "google": &g.exchange,
		"google_link_nonce": &g.linkNonce, "google_link": &g.link,
	} {
		limits.subnet, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{Name: name, Scope: redis.LimitSubnet, Limit: 20, Window: 5 * time.Minute}, key, log)
		if err != nil {
			return nil, err
		}
		limits.device, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{Name: name, Scope: redis.LimitID, Limit: 10, Window: 5 * time.Minute}, key, log)
		if err != nil {
			return nil, err
		}
	}
	return g, nil
}

type googleNonceRequest struct {
	Device       *string `json:"device_id"`
	Verification *string `json:"verification_token"`
}

func (in googleNonceRequest) Validate(v *httpapi.Validator) {
	v.String("verification_token", in.Verification, httpapi.StringRule{Format: validChallengePart})
	v.String("device_id", in.Device, httpapi.StringRule{Required: true, Format: httpapi.UUIDv4Format})
}

type googleRequest struct {
	Device   *string `json:"device_id"`
	Handle   *string `json:"challenge_id"`
	Token    *string `json:"id_token"`
	Version  *string `json:"app_version"`
	Platform *string `json:"platform"`
	Locale   *string `json:"preferred_locale"`
}

func (in googleRequest) Validate(v *httpapi.Validator) {
	googleNonceRequest{Device: in.Device}.Validate(v)
	v.String("id_token", in.Token, httpapi.StringRule{Required: true, Min: 20, Max: 8192})
	v.String("challenge_id", in.Handle, httpapi.StringRule{Required: true, Format: validChallengePart})
	v.String("app_version", in.Version, httpapi.StringRule{Min: 1, Max: 32, Format: appVersion.MatchString})
	v.String("platform", in.Platform, httpapi.StringRule{OneOf: []string{"android"}})
	v.String("preferred_locale", in.Locale, httpapi.StringRule{OneOf: []string{"en", "ml", "hi"}})
}

func (m *Module) googleReady(w http.ResponseWriter, r *http.Request) bool {
	if !m.secureRequest(w, r) {
		return false
	}
	ip := httpapi.ClientIP(r.Context())
	if m.google == nil || m.google.verifier == nil || m.sessions == nil || !ip.IsValid() || ip.IsUnspecified() {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return false
	}
	return true
}

func (m *Module) googleNonce(w http.ResponseWriter, r *http.Request) {
	if !m.googleReady(w, r) || !httpapi.AllowRequest(w, r, m.google.challenge.subnet, httpapi.ClientIP(r.Context()).String()) {
		return
	}
	in, err := httpapi.DecodeJSON[googleNonceRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	device := strings.ToLower(*in.Device)
	if !httpapi.AllowRequest(w, r, m.google.challenge.device, device) {
		return
	}
	v := m.google.verifier
	binding := v.loginBinding(device)
	if in.Verification != nil {
		binding = v.verificationBinding(device, *in.Verification)
	}
	c, err := v.issueChallenge(r.Context(), binding)
	if err != nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	writeGoogleChallenge(w, r, c)
}

func writeGoogleChallenge(w http.ResponseWriter, r *http.Request, c GoogleChallenge) {
	httpapi.WriteJSON(w, r, http.StatusOK, struct {
		Handle  string `json:"challenge_id"`
		Nonce   string `json:"nonce"`
		Seconds int    `json:"expires_in"`
	}{c.Handle, c.Nonce, int(redis.GoogleNonceTTL / time.Second)})
}

func (m *Module) googleLogin(w http.ResponseWriter, r *http.Request) {
	if !m.googleReady(w, r) || !httpapi.AllowRequest(w, r, m.google.exchange.subnet, httpapi.ClientIP(r.Context()).String()) {
		return
	}
	in, err := httpapi.DecodeJSON[googleRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	device := strings.ToLower(*in.Device)
	if !httpapi.AllowRequest(w, r, m.google.exchange.device, device) {
		return
	}
	id, err := m.google.verifier.Verify(r.Context(), *in.Token, *in.Handle, device)
	if err != nil {
		if errors.Is(err, ErrGoogleToken) {
			m.sessions.log.InfoContext(r.Context(), "google_login", "outcome", "denied")
			httpapi.WriteError(w, r, httpapi.ErrInvalidGoogleToken)
		} else {
			httpapi.WriteError(w, r, postgres.ErrUnavailable)
		}
		return
	}
	pair, profile, err := m.createGoogle(r.Context(), id, device, in.Version, in.Locale)
	if err != nil {
		switch {
		case errors.Is(err, ErrEmailExists):
			err = httpapi.ErrAccountLinkRequired
		case errors.Is(err, ErrInvalidCredentials):
			err = httpapi.ErrInvalidGoogleToken
		}
		authError(w, r, err)
		return
	}
	m.writeTokens(w, r, pair, &profile)
}
