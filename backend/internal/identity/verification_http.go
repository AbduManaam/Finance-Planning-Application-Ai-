package identity

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

// VerificationLimits separates inbound verification attempts from outbound mail budgets.
type VerificationLimits struct {
	verify, resend, cooldown, daily            httpapi.RateLimiter
	reset, forgot, forgotCooldown, forgotDaily httpapi.RateLimiter
}

// NewVerificationLimits always requires a shared, available quota store.
func NewVerificationLimits(cfg config.Config, client *redis.Client, key []byte, log *slog.Logger) (*VerificationLimits, error) {
	cfg.Security.RateLimitFailClosed = true
	var limits VerificationLimits
	for target, policy := range map[*httpapi.RateLimiter]redis.RateLimitPolicy{
		&limits.reset:          {Name: "reset_password", Scope: redis.LimitSubnet, Limit: 10, Window: 15 * time.Minute},
		&limits.forgot:         {Name: "forgot_password", Scope: redis.LimitSubnet, Limit: 5, Window: time.Hour},
		&limits.forgotCooldown: {Name: "forgot_password_cooldown", Scope: redis.LimitEmail, Limit: 1, Window: time.Minute},
		&limits.forgotDaily:    {Name: "forgot_password", Scope: redis.LimitEmail, Limit: 3, Window: 24 * time.Hour},
		&limits.verify:         {Name: "verify_email", Scope: redis.LimitSubnet, Limit: 10, Window: 15 * time.Minute},
		&limits.resend:         {Name: "resend", Scope: redis.LimitSubnet, Limit: 5, Window: time.Hour},
		&limits.cooldown:       {Name: "resend_cooldown", Scope: redis.LimitEmail, Limit: 1, Window: time.Minute},
		&limits.daily:          {Name: "resend", Scope: redis.LimitEmail, Limit: 3, Window: 24 * time.Hour},
	} {
		limiter, err := redis.NewRateLimiter(client, cfg, policy, key, log)
		if err != nil {
			return nil, err
		}
		*target = limiter
	}
	return &limits, nil
}

type resendInput struct {
	Email *string `json:"email"`
}

func (in resendInput) Validate(v *httpapi.Validator) { validateEmailField(v, in.Email) }

type verificationInput struct {
	Token    *string `json:"token"`
	Password *string `json:"current_password"`
	Google   *string `json:"id_token"`
	Handle   *string `json:"challenge_id"`
	Device   *string `json:"device_id"`
}

func (in verificationInput) Validate(v *httpapi.Validator) {
	v.String("token", in.Token, httpapi.StringRule{Required: true, Format: validChallengePart})
	if in.Password != nil {
		v.String("current_password", in.Password, httpapi.StringRule{Min: 1, Max: 128, Format: func(string) bool {
			return in.Google == nil && in.Handle == nil && in.Device == nil
		}})
		return
	}
	v.String("id_token", in.Google, httpapi.StringRule{Required: true, Min: 20, Max: 8192})
	v.String("challenge_id", in.Handle, httpapi.StringRule{Required: true, Format: validChallengePart})
	v.String("device_id", in.Device, httpapi.StringRule{Required: true, Format: httpapi.UUIDv4Format})
}

func (m *Module) verificationReady(w http.ResponseWriter, r *http.Request) bool {
	if !m.secureRequest(w, r) {
		return false
	}
	ip := httpapi.ClientIP(r.Context())
	if m.Email == nil || m.verification == nil || !ip.IsValid() || ip.IsUnspecified() {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return false
	}
	return true
}

// Never disclose a transport outcome or invalidate another request's token.
// A later resend replaces the committed action, including ambiguous sends.
func (m *Module) sendVerification(ctx context.Context, pending EmailActionToken) {
	if err := m.Email.SendAction(ctx, pending); err != nil {
		slog.WarnContext(ctx, "verification_delivery", "outcome", "unconfirmed")
	}
}

func (m *Module) resendVerification(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if !m.verificationReady(w, r) || !httpapi.AllowRequest(w, r, m.verification.resend, httpapi.ClientIP(ctx).String()) {
		return
	}
	in, err := httpapi.DecodeJSON[resendInput](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	email := *in.Email
	if !httpapi.AllowRequest(w, r, m.verification.cooldown, email) || !httpapi.AllowRequest(w, r, m.verification.daily, email) {
		return
	}

	// Apply the same response floor to hits and misses. Delivery is local simulation only.
	floor := time.NewTimer(100 * time.Millisecond)
	defer floor.Stop()
	actions := m.Email.actions
	owner, err := actions.store.UserByEmail(ctx, email)
	if err != nil && !errors.Is(err, ErrUserNotFound) {
		httpapi.WriteError(w, r, err)
		return
	}
	if err == nil && !owner.EmailVerified && owner.Status == "active" {
		pending, issueErr := actions.Issue(ctx, EmailVerification, owner)
		if issueErr == nil {
			m.sendVerification(ctx, pending)
		} else if !errors.Is(issueErr, ErrInvalidEmailAction) {
			// A per-account failure must never change the anonymous response.
			slog.WarnContext(ctx, "verification_resend", "outcome", "error")
		}
	}
	select {
	case <-floor.C:
		httpapi.WriteJSON(w, r, http.StatusAccepted, map[string]string{"message": "Verification request accepted."})
	case <-ctx.Done():
	}
}

func (m *Module) verifyEmail(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if !m.verificationReady(w, r) || !httpapi.AllowRequest(w, r, m.verification.verify, httpapi.ClientIP(ctx).String()) {
		return
	}
	in, err := httpapi.DecodeJSON[verificationInput](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	var proof registrationProof
	if in.Password != nil {
		proof.password, err = m.verificationPassword(r, in)
	} else {
		if !m.googleReady(w, r) || !httpapi.AllowRequest(w, r, m.google.exchange.device, strings.ToLower(*in.Device)) {
			return
		}
		v := m.google.verifier
		var id GoogleIdentity
		id, err = v.verifyChallenge(ctx, *in.Google, *in.Handle, v.verificationBinding(*in.Device, *in.Token))
		if err != nil && !errors.Is(err, ErrGoogleToken) {
			err = postgres.ErrUnavailable
		}
		proof.google = &id
	}
	if err == nil {
		err = m.Email.actions.confirm(ctx, *in.Token, proof)
	}
	if errors.Is(err, ErrInvalidEmailAction) || errors.Is(err, ErrGoogleToken) {
		err = httpapi.ErrInvalidAction
	}
	if err != nil {
		authError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, map[string]string{"message": "Email verified."})
}

func (m *Module) verificationPassword(r *http.Request, in verificationInput) (*passwordCandidate, error) {
	if m.passwords == nil {
		return nil, postgres.ErrUnavailable
	}
	ctx := r.Context()
	target, err := m.Email.actions.verificationTarget(ctx, *in.Token)
	if err != nil {
		return nil, err
	}
	secret := []byte(*in.Password)
	*in.Password = ""
	defer clear(secret)
	c, err := m.passwords.checkPassword(ctx, httpapi.ClientIP(ctx), target.Email, secret)
	if err == nil && (c == nil || c.id != target.ID) {
		return nil, ErrInvalidEmailAction
	}
	return c, err
}
