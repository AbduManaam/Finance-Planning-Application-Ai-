package identity

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"log/slog"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/internal/platform/tokens"
)

const sessionLifetime = 15 * 24 * time.Hour

var (
	// ErrInvalidRefresh covers unknown, malformed, revoked and mismatched credentials.
	ErrInvalidRefresh = errors.New("identity: invalid refresh token")
	// ErrSessionExpired indicates the absolute family deadline has passed.
	ErrSessionExpired = errors.New("identity: session expired")
	// ErrRefreshReuse is returned only after committing the family revocation.
	ErrRefreshReuse = errors.New("identity: refresh token reuse detected")
	// ErrDeviceKey prevents starting a production session service without a distinct key.
	ErrDeviceKey = errors.New("identity: invalid device HMAC key")
)

// SessionTokens is an internal result. Only an explicit response mapper may
// extract the bearer secrets, and only after a successful commit.
type SessionTokens struct {
	Access    tokens.AccessToken `json:"-"`
	SessionID string             `json:"-"`
	DeviceID  string             `json:"-"`
	ExpiresAt time.Time          `json:"-"`
	refresh   string
}

// RefreshToken returns the opaque credential for the session response only.
func (v SessionTokens) RefreshToken() string { return v.refresh }
func (SessionTokens) String() string         { return "identity.SessionTokens[redacted]" }

// GoString protects diagnostic dumps.
func (v SessionTokens) GoString() string { return v.String() }

// LogValue prevents structured loggers from serialising credentials.
func (v SessionTokens) LogValue() slog.Value { return slog.StringValue(v.String()) }

// SessionService uses PostgreSQL for every decision. Redis receives only a
// bounded negative hint after a replay revocation has committed.
type SessionService struct {
	store     *Store
	access    *tokens.Service
	clock     clock.Clock
	client    *redis.Client
	log       *slog.Logger
	deviceKey []byte
}

func (SessionService) String() string { return "identity.SessionService[redacted]" }

// GoString keeps key material out of diagnostic dumps.
func (s SessionService) GoString() string { return s.String() }

// LogValue redacts the complete service.
func (s SessionService) LogValue() slog.Value { return slog.StringValue(s.String()) }

// NewSessionService loads the installation HMAC key only for API servers.
func NewSessionService(store *Store, access *tokens.Service, clk clock.Clock, client *redis.Client,
	log *slog.Logger, env config.Environment) (*SessionService, error) {
	if store == nil || store.db == nil {
		return nil, postgres.ErrUnavailable
	}
	if access == nil || clk == nil {
		return nil, tokens.ErrConfiguration
	}
	key, err := deviceSecret(env)
	if err != nil {
		return nil, err
	}
	if log == nil {
		log = slog.Default()
	}
	return &SessionService{store: store, access: access, clock: clk, client: client, log: log, deviceKey: key}, nil
}

func deviceSecret(env config.Environment) ([]byte, error) {
	raw, set := os.LookupEnv("PAYPLAN_DEVICE_HMAC_KEY")
	if !set && (env == config.EnvDevelopment || env == config.EnvTesting) {
		key := make([]byte, 32)
		rand.Read(key)
		return key, nil
	}
	if len(raw) != 44 || raw == os.Getenv("PAYPLAN_RATE_LIMIT_KEY") {
		return nil, ErrDeviceKey
	}
	key, err := base64.StdEncoding.Strict().DecodeString(raw)
	if err != nil || len(key) != 32 || bytes.Count(key, key[:1]) == 32 {
		return nil, ErrDeviceKey
	}
	return key, nil
}

func (s *SessionService) fingerprint(install string) []byte {
	id, err := uuid.Parse(install)
	if err != nil || id.Version() != 4 || id.Variant() != uuid.RFC4122 || id.String() != install {
		return nil
	}
	mac := hmac.New(sha256.New, s.deviceKey)
	mac.Write([]byte(install))
	return mac.Sum(nil)
}

func newRefresh(source io.Reader) (string, error) {
	var secret [32]byte
	defer clear(secret[:])
	if _, err := io.ReadFull(source, secret[:]); err != nil {
		return "", ErrStore
	}
	return base64.RawURLEncoding.EncodeToString(secret[:]), nil
}

func refreshHash(raw string) ([32]byte, error) {
	if len(raw) != 43 {
		return [32]byte{}, ErrInvalidRefresh
	}
	buf, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	defer clear(buf)
	if err != nil || len(buf) != 32 {
		return [32]byte{}, ErrInvalidRefresh
	}
	return sha256.Sum256([]byte(raw)), nil
}

type family struct {
	user, device, id string
	created, expiry  time.Time
}

// issue runs inside the caller's transaction, after all eligibility checks.
// Generation, signing, insert and audit failures all roll back the mutation.
func (s *SessionService) issue(ctx context.Context, tx pgx.Tx, f family, parent *string, now time.Time) (SessionTokens, error) {
	raw, err := newRefresh(rand.Reader)
	if err != nil {
		return SessionTokens{}, err
	}
	access, err := s.access.Issue(f.user, f.id, f.device, f.expiry)
	if err != nil {
		return SessionTokens{}, err
	}
	hash := sha256.Sum256([]byte(raw))
	_, err = tx.Exec(ctx, `INSERT INTO refresh_tokens (session_id,parent_id,token_hash,created_at,expires_at)
  VALUES ($1,$2,$3,$4,$5)`, f.id, parent, hash[:], now, f.expiry)
	if err != nil {
		return SessionTokens{}, err
	}
	event := "session_created"
	if parent != nil {
		event = "refresh_rotated"
	}
	if err := f.audit(ctx, tx, event, "success"); err != nil {
		return SessionTokens{}, err
	}
	return SessionTokens{Access: access, SessionID: f.id, DeviceID: f.device, ExpiresAt: f.expiry, refresh: raw}, nil
}

func (f family) audit(ctx context.Context, tx pgx.Tx, event, outcome string) error {
	_, err := tx.Exec(ctx, `INSERT INTO security_audit_logs(actor_type,event_type,outcome,target_user_id,device_id,session_id)
  VALUES ('system',$1,$2,$3,$4,$5)`, event, outcome, f.user, f.device, f.id)
	return err
}
