package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"

	"payplan/backend/internal/config"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/tokens"
)

type sessionClock struct{ instant time.Time }

func (c *sessionClock) Now() time.Time { return c.instant }

type sessionFixture struct {
	*registerFixture
	clk     *sessionClock
	access  *tokens.Service
	service *identity.SessionService
	id      identity.AuthenticatedIdentity
	install string
}

func sessionSetup(t *testing.T) *sessionFixture {
	t.Helper()
	f := newRegisterFixture(t)
	u, p := f.verifiedUser(t)
	id, err := f.authenticator(t).Authenticate(t.Context(), netip.MustParseAddr("192.0.2.8"), u.Email, p)
	if err != nil {
		t.Fatal(err)
	}
	clk := &sessionClock{id.PasswordUpdatedAt.UTC().Add(time.Minute)}
	access, err := tokens.Load(f.cfg.Env, clk)
	if err != nil {
		t.Fatal(err)
	}
	s, err := identity.NewSessionService(f.registration(t).Store, access, clk, f.client, f.log, f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	return &sessionFixture{f, clk, access, s, id, uuid.NewString()}
}

func (f *sessionFixture) create(t *testing.T, install string) identity.SessionTokens {
	t.Helper()
	pair, err := f.service.Create(t.Context(), f.id, install)
	if err != nil {
		t.Fatal(err)
	}
	return pair
}

func (f *sessionFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.pool.Pool().Exec(t.Context(), query, args...); err != nil {
		t.Fatal("failed to prepare session fixture")
	}
}

func (f *sessionFixture) check(t *testing.T, query string, args ...any) {
	t.Helper()
	var ok bool
	if err := f.pool.Pool().QueryRow(t.Context(), query, args...).Scan(&ok); err != nil || !ok {
		t.Fatal("unexpected persisted session state")
	}
}

func (f *sessionFixture) deny(t *testing.T, raw, device string, want error) {
	t.Helper()
	pair, err := f.service.Rotate(t.Context(), raw, device)
	if !errors.Is(err, want) || pair != (identity.SessionTokens{}) {
		t.Fatalf("expected %v, got %v or nonempty tokens", want, err)
	}
}

func TestIntegrationSessionLifecycle(t *testing.T) {
	f := sessionSetup(t)
	ctx := t.Context()
	initial := f.create(t, f.install)
	if !initial.ExpiresAt.Equal(f.clk.Now().Add(15 * 24 * time.Hour)) {
		t.Fatal("incorrect absolute expiry")
	}
	claims, err := f.access.Verify(initial.Access.Raw())
	if err != nil || claims.SessionID != initial.SessionID || claims.UserID != f.id.UserID || claims.DeviceID != initial.DeviceID ||
		!claims.ExpiresAt.Equal(claims.IssuedAt.Add(15*time.Minute)) {
		t.Fatal("JWT binding or lifetime mismatch")
	}
	f.clk.instant = initial.ExpiresAt.Add(-75 * time.Second)
	next, err := f.service.Rotate(ctx, initial.RefreshToken(), f.install)
	if err != nil || next.RefreshToken() == initial.RefreshToken() || next.Access.Raw() == initial.Access.Raw() ||
		next.SessionID != initial.SessionID || !next.ExpiresAt.Equal(initial.ExpiresAt) {
		t.Fatal("rotation failed")
	}
	c, err := f.access.Verify(next.Access.Raw())
	if err != nil || !c.ExpiresAt.Equal(initial.ExpiresAt.Truncate(time.Second)) {
		t.Fatal("JWT exceeded session")
	}
	first := sha256.Sum256([]byte(initial.RefreshToken()))
	second := sha256.Sum256([]byte(next.RefreshToken()))
	f.check(t, `SELECT count(*)=1 FROM refresh_tokens a JOIN refresh_tokens b ON a.id=b.parent_id
  JOIN user_sessions s ON s.id=a.session_id JOIN devices d ON d.id=s.device_id
  WHERE s.id=$1 AND a.token_hash=$2 AND b.token_hash=$3 AND b.session_id=s.id AND a.parent_id IS NULL
   AND a.rotated_at=b.created_at AND b.rotated_at IS NULL AND s.expires_at=a.expires_at AND s.expires_at=b.expires_at
   AND s.expires_at=s.created_at+interval '360 hours' AND d.last_seen_at=b.created_at AND s.last_refreshed_at=b.created_at`, initial.SessionID, first[:], second[:])
	f.check(t, `SELECT count(*)=2 AND bool_and(metadata='{}' AND outcome='success') FROM security_audit_logs
  WHERE session_id=$1 AND event_type IN ('session_created','refresh_rotated')`, initial.SessionID)
	f.log.Info("session test", "tokens", next, "service", f.service, "proof", f.id)
	wire, err := json.Marshal(next)
	if err != nil || string(wire) != "{}" {
		t.Fatal("token bundle serialised")
	}
	diagnostics := fmt.Sprintf("%v %#v %+v %#v %s", next, next, f.id, f.service, f.logs.String())
	for _, secret := range []string{next.RefreshToken(), next.Access.Raw(), next.SessionID, f.install, f.id.UserID, os.Getenv("PAYPLAN_DEVICE_HMAC_KEY"), "$argon2id$"} {
		if strings.Contains(diagnostics, secret) {
			t.Fatal("sensitive diagnostic")
		}
	}
	f.clk.instant = initial.ExpiresAt
	f.deny(t, next.RefreshToken(), f.install, identity.ErrSessionExpired)
	f.check(t, `SELECT count(*)=2 FROM refresh_tokens`)
}

func TestIntegrationSessionReplay(t *testing.T) {
	f := sessionSetup(t)
	ctx := t.Context()
	original := f.create(t, f.install)
	otherDevice := uuid.NewString()
	other := f.create(t, otherDevice)
	if other.DeviceID == original.DeviceID || other.SessionID == original.SessionID {
		t.Fatal("sessions not independent")
	}
	// Pretend the successful response never reached the client.
	replacement, err := f.service.Rotate(ctx, original.RefreshToken(), f.install)
	if err != nil {
		t.Fatal(err)
	}
	f.deny(t, original.RefreshToken(), f.install, identity.ErrRefreshReuse)
	f.check(t, `SELECT count(*)=1 FROM user_sessions s JOIN security_audit_logs a ON a.session_id=s.id
  WHERE s.id=$1 AND s.revoked_reason='reuse_detected' AND s.revoked_at IS NOT NULL AND
  a.event_type='refresh_reuse_detected' AND a.outcome='denied' AND a.metadata='{}'`, original.SessionID)
	f.deny(t, replacement.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.deny(t, original.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	if _, err = f.service.Rotate(ctx, other.RefreshToken(), otherDevice); err != nil {
		t.Fatal("unrelated family revoked")
	}
	opts, err := goredis.ParseURL(f.cfg.Redis.URL)
	if err != nil {
		t.Fatal("invalid Redis fixture")
	}
	client := goredis.NewClient(opts)
	defer func() { _ = client.Close() }()
	ttl, err := client.PTTL(ctx, "auth:session_revoked:"+original.SessionID).Result()
	if err != nil || ttl <= 0 || ttl > 15*time.Minute {
		t.Fatal("missing or unbounded denial")
	}
	n, err := client.Exists(ctx, "auth:session_revoked:"+other.SessionID, "auth:revoked_before:"+f.id.UserID).Result()
	if err != nil || n != 0 {
		t.Fatal("overbroad denial")
	}
}

func TestIntegrationSessionConcurrentRotation(t *testing.T) {
	f := sessionSetup(t)
	ctx := t.Context()
	original := f.create(t, f.install)
	pool, err := postgres.Open(ctx, config.PostgresConfig{URL: f.pool.Pool().Config().ConnString(), MaxConns: 2, ConnectTimeout: 5 * time.Second}, false)
	if err != nil {
		t.Fatal("second pool failed")
	}
	defer pool.Close()
	store, err := identity.NewStore(pool)
	if err != nil {
		t.Fatal(err)
	}
	access, err := tokens.Load(f.cfg.Env, f.clk)
	if err != nil {
		t.Fatal(err)
	}
	second, err := identity.NewSessionService(store, access, f.clk, f.client, f.log, f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	type reply struct {
		pair identity.SessionTokens
		err  error
	}
	results := make(chan reply, 2)
	start := make(chan struct{})
	for _, service := range []*identity.SessionService{f.service, second} {
		go func() {
			<-start
			p, err := service.Rotate(ctx, original.RefreshToken(), f.install)
			results <- reply{p, err}
		}()
	}
	close(start)
	winner, loser := <-results, <-results
	if winner.err != nil {
		winner, loser = loser, winner
	}
	if winner.err != nil || !errors.Is(loser.err, identity.ErrRefreshReuse) || loser.pair != (identity.SessionTokens{}) {
		t.Fatal("expected one rotation and one committed replay")
	}
	f.deny(t, winner.pair.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.check(t, `SELECT count(*)=2 AND count(parent_id)=1 FROM refresh_tokens WHERE session_id=$1`, original.SessionID)
}

func TestIntegrationSessionConcurrentAccountChanges(t *testing.T) {
	for _, change := range []struct{ name, query string }{
		{"block", `UPDATE users SET status='blocked',blocked_at=now() WHERE id=$1`},
		{"revision", `UPDATE user_credentials SET password_updated_at=password_updated_at+interval '2 minutes' WHERE user_id=$1`},
	} {
		t.Run(change.name, func(t *testing.T) {
			f := sessionSetup(t)
			ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
			defer cancel()
			original := f.create(t, f.install)
			tx, err := f.pool.Pool().Begin(ctx)
			if err != nil {
				t.Fatal("writer unavailable")
			}
			defer func() { _ = tx.Rollback(ctx) }()
			if _, err = tx.Exec(ctx, change.query, f.id.UserID); err != nil {
				t.Fatal("account change failed")
			}
			create, rotate := make(chan error, 1), make(chan error, 1)
			go func() { _, err := f.service.Create(ctx, f.id, uuid.NewString()); create <- err }()
			go func() { _, err := f.service.Rotate(ctx, original.RefreshToken(), f.install); rotate <- err }()
			for {
				var waiting int
				err = tx.QueryRow(ctx, `SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted
     AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`).Scan(&waiting)
				if err != nil || ctx.Err() != nil {
					t.Fatal("session operations did not wait on the writer")
				}
				if waiting == 2 {
					break
				}
				time.Sleep(10 * time.Millisecond)
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal("writer commit failed")
			}
			createErr, rotateErr := <-create, <-rotate
			if !errors.Is(createErr, identity.ErrInvalidCredentials) || !errors.Is(rotateErr, identity.ErrInvalidRefresh) {
				t.Fatal("stale identity admitted after concurrent change")
			}
			f.check(t, `SELECT count(*)=1 AND count(rotated_at)=0 FROM refresh_tokens`)
		})
	}
}
