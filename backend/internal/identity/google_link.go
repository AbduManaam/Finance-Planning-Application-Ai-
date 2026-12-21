package identity

import (
	"errors"
	"net/http"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
)

// The challenge has no caller-selected identity fields.
type linkNonceRequest struct{}

func (linkNonceRequest) Validate(*httpapi.Validator) {}

type linkGoogleRequest struct {
	Consent  *bool   `json:"consent"`
	Password *string `json:"current_password"`
	Token    *string `json:"id_token"`
	Handle   *string `json:"challenge_id"`
}

func (in linkGoogleRequest) Validate(v *httpapi.Validator) {
	v.Required("consent", in.Consent != nil && *in.Consent)
	v.String("current_password", in.Password, httpapi.StringRule{Required: true, Min: 1, Max: 128})
	v.String("id_token", in.Token, httpapi.StringRule{Required: true, Min: 20, Max: 8192})
	v.String("challenge_id", in.Handle, httpapi.StringRule{Required: true, Format: validChallengePart})
}

func (m *Module) linkContext(w http.ResponseWriter, r *http.Request, challenge bool) (AuthContext, bool) {
	auth, ok := FromContext(r.Context())
	if !ok || auth.UserID == "" || auth.SessionID == "" || auth.DeviceID == "" {
		httpapi.WriteError(w, r, httpapi.ErrUnauthorized)
		return AuthContext{}, false
	}
	if !m.googleReady(w, r) {
		return AuthContext{}, false
	}
	if m.passwords == nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return AuthContext{}, false
	}
	limits := m.google.link
	if challenge {
		limits = m.google.linkNonce
	}
	return auth, httpapi.AllowRequest(w, r, limits.subnet, httpapi.ClientIP(r.Context()).String()) &&
		httpapi.AllowRequest(w, r, limits.device, auth.DeviceID)
}

func (m *Module) googleLinkNonce(w http.ResponseWriter, r *http.Request) {
	auth, ok := m.linkContext(w, r, true)
	if !ok {
		return
	}
	if _, err := httpapi.DecodeJSON[linkNonceRequest](r); err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	verifier := m.google.verifier
	c, err := verifier.issueChallenge(r.Context(), verifier.linkBinding(auth))
	if err != nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	writeGoogleChallenge(w, r, c)
}

func (m *Module) googleLink(w http.ResponseWriter, r *http.Request) {
	auth, ok := m.linkContext(w, r, false)
	if !ok {
		return
	}
	in, err := httpapi.DecodeJSON[linkGoogleRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	profile, err := m.linkVerifiedGoogle(r, auth, in)
	if err != nil {
		// Never log provider errors, supplied values or the authenticated context.
		m.sessions.log.InfoContext(r.Context(), "google_link", "outcome", "denied")
		if errors.Is(err, httpapi.ErrRevoked) || errors.Is(err, httpapi.ErrExpired) || errors.Is(err, ErrSessionExpired) {
			w.Header().Set("WWW-Authenticate", challengeRealm+`, error="invalid_token"`)
		}
		authError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, profile)
}

func (m *Module) linkVerifiedGoogle(r *http.Request, auth AuthContext, in linkGoogleRequest) (loginProfile, error) {
	var zero loginProfile
	ctx := r.Context()
	verifier := m.google.verifier
	id, err := verifier.verifyChallenge(ctx, *in.Token, *in.Handle, verifier.linkBinding(auth))
	if errors.Is(err, ErrGoogleToken) {
		return zero, httpapi.ErrInvalidGoogleToken
	}
	if err != nil {
		return zero, postgres.ErrUnavailable
	}
	if !id.freshForLink(m.clock.Now()) {
		return zero, httpapi.ErrInvalidGoogleToken
	}

	// Charge the same password budgets as login, using only the stored address.
	user, err := m.sessions.store.UserByID(ctx, auth.UserID)
	if errors.Is(err, ErrUserNotFound) {
		return zero, httpapi.ErrRevoked
	}
	if err != nil {
		return zero, err
	}
	secret := []byte(*in.Password)
	*in.Password = ""
	candidate, err := m.passwords.checkPassword(ctx, httpapi.ClientIP(ctx), user.Email, secret)
	clear(secret)
	if err != nil {
		return zero, err
	}
	if candidate == nil || candidate.id != auth.UserID {
		return zero, ErrInvalidCredentials
	}
	return m.sessions.linkGoogle(ctx, auth, id, user.Email, candidate)
}
