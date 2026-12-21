package identity

import (
	"context"
	"errors"
	"log/slog"
	"net/netip"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

var (
	// ErrInvalidCredentials covers all credential mismatches, including absent accounts.
	ErrInvalidCredentials = errors.New("invalid email or password")
	// ErrAccountBlocked and ErrEmailNotVerified require a matching password.
	ErrAccountBlocked = errors.New("account blocked")
	// ErrEmailNotVerified prevents session issuance before inbox verification.
	ErrEmailNotVerified = errors.New("email not verified")
)

// LoginRateLimit carries the remaining wait for B07's Retry-After response.
type LoginRateLimit struct{ RetryAfter time.Duration }

func (*LoginRateLimit) Error() string { return "login rate limited" }

// AuthenticatedIdentity is internal proof of a password check, not a session.
// B07 must recheck eligibility and credential freshness in its issuance transaction.
type AuthenticatedIdentity struct {
	UserID            string    `json:"-"`
	PasswordUpdatedAt time.Time `json:"-"`
	credentialProof   [32]byte
}

func (AuthenticatedIdentity) String() string { return "identity.AuthenticatedIdentity[redacted]" }

// GoString keeps diagnostic formatting free of account identifiers.
func (id AuthenticatedIdentity) GoString() string { return id.String() }

// PasswordAuthenticator shares the registration Argon2 budget. Construct once
// per process, with a shared Redis client and deployment rate-limit secret.
type PasswordAuthenticator struct {
	store         *Store
	subnet, email *redis.RateLimiter
}

// NewPasswordAuthenticator always requires distributed quota enforcement.
func NewPasswordAuthenticator(store *Store, client *redis.Client, cfg config.Config, key []byte, log *slog.Logger) (*PasswordAuthenticator, error) {
	if store == nil || store.db == nil {
		return nil, postgres.ErrUnavailable
	}
	if client == nil {
		return nil, redis.ErrRateLimitUnavailable
	}
	cfg.Security.RateLimitFailClosed = true
	subnet, err := redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "login", Scope: redis.LimitSubnet, Limit: 15, Window: 5 * time.Minute,
	}, key, log)
	if err != nil {
		return nil, err
	}
	email, err := redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "login", Scope: redis.LimitEmail, Limit: 8, Window: 15 * time.Minute, CooldownAfter: 3,
	}, key, log)
	if err != nil {
		return nil, err
	}
	return &PasswordAuthenticator{store: store, subnet: subnet, email: email}, nil
}

func chargeLogin(ctx context.Context, limiter *redis.RateLimiter, subject string) error {
	d, err := limiter.Allow(ctx, subject)
	if err != nil {
		return err
	}
	if !d.Allowed {
		return &LoginRateLimit{RetryAfter: d.RetryAfter}
	}
	return nil
}

// Authenticate borrows the caller's password bytes. Pass the trusted client
// address from middleware. No database connection is held during Argon2id.
func (a *PasswordAuthenticator) Authenticate(ctx context.Context, ip netip.Addr, rawEmail string, plaintext []byte) (AuthenticatedIdentity, error) {
	var zero AuthenticatedIdentity
	email, err := validatedEmail(rawEmail)
	if err != nil {
		return zero, err
	}
	candidate, err := a.checkPassword(ctx, ip, email, plaintext)
	if err != nil {
		return zero, err
	}
	return a.store.finishAuthentication(ctx, email, candidate)
}

// checkPassword shares login quotas and bounded Argon2id work with reauthentication.
// Its result must be rechecked under lock by the transaction it authorises.
func (a *PasswordAuthenticator) checkPassword(ctx context.Context, ip netip.Addr, email string, plaintext []byte) (*passwordCandidate, error) {
	if !password.ValidLoginInput(plaintext) {
		return nil, password.ErrInvalidPassword
	}
	if !ip.IsValid() || ip.Zone() != "" || ip.IsUnspecified() {
		return nil, redis.ErrRateLimitUnavailable
	}
	if err := chargeLogin(ctx, a.subnet, ip.String()); err != nil {
		return nil, err
	}
	if err := chargeLogin(ctx, a.email, email); err != nil {
		return nil, err
	}

	candidate, err := a.store.passwordCandidate(ctx, email)
	if err != nil {
		return nil, err
	}
	matched := false
	if candidate == nil {
		err = password.VerifyDummy(ctx, plaintext)
	} else {
		matched, err = candidate.digest.Verify(ctx, plaintext)
	}
	if err != nil || !matched {
		return nil, err
	}
	return candidate, nil
}
