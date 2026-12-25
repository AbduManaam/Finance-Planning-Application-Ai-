package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync"
	"testing"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

func (f *registerFixture) authenticator(t *testing.T) *identity.PasswordAuthenticator {
	t.Helper()
	key, err := config.LoadRateLimitKey(f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	a, err := identity.NewPasswordAuthenticator(f.registration(t).Store, f.client, f.cfg, key, f.log)
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func (f *registerFixture) verifiedUser(t *testing.T) (identity.User, []byte) {
	t.Helper()
	p := []byte(" " + rand.Text() + "🌱 ")
	t.Cleanup(func() { clear(p) })
	h := f.server(t)
	checkAccepted(t, postRegistration(h, "192.0.2.2", "member@example.org", string(p), "en"))
	// Only this isolated fixture marks a user verified.
	var id string
	err := f.pool.Pool().QueryRow(t.Context(), `UPDATE users SET email_verified=true,email_verified_at=now()
		WHERE email=$1 RETURNING id`, "member@example.org").Scan(&id)
	if err != nil {
		t.Fatal("could not prepare verified fixture")
	}
	u, err := f.registration(t).Store.UserByID(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	return u, p
}

func TestIntegrationAuthenticateAccounts(t *testing.T) {
	f := newRegisterFixture(t)
	a := f.authenticator(t)
	u, p := f.verifiedUser(t)
	ip := netip.MustParseAddr("192.0.2.5")
	ctx := t.Context()
	db := f.pool.Pool()
	store := f.registration(t).Store
	d, err := store.Password(ctx, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	phc, err := d.PHC()
	if err != nil {
		t.Fatal(err)
	}
	// Seed independent account states in the disposable schema.
	for _, name := range []string{"unverified", "blocked", "deleted", "corrupt"} {
		user, err := store.CreateWithPassword(ctx, name+"@example.org", "", d)
		if err != nil {
			t.Fatal(err)
		}
		switch name {
		case "blocked":
			_, err = db.Exec(ctx, `UPDATE users SET status='blocked',blocked_at=now() WHERE id=$1`, user.ID)
		case "deleted":
			_, err = db.Exec(ctx, `UPDATE users SET status='deleted',deleted_at=now() WHERE id=$1`, user.ID)
		case "corrupt":
			_, err = db.Exec(ctx, `UPDATE user_credentials SET password_hash=$1 WHERE user_id=$2`, strings.Replace(phc, "65536", "99999", 1), user.ID)
		}
		if err != nil {
			t.Fatal("account state fixture failed")
		}
	}
	_, err = db.Exec(ctx, `WITH u AS (INSERT INTO users(email,email_verified,email_verified_at) VALUES ($1,true,now()) RETURNING id)
		INSERT INTO oauth_identities(user_id,provider,provider_subject) SELECT id,'google',$2 FROM u`, "google@example.org", rand.Text())
	if err != nil {
		t.Fatal("Google-only fixture failed")
	}

	id, err := a.Authenticate(ctx, ip, " Ｍember@Example.ORG ", p)
	if err != nil || id.UserID != u.ID || id.PasswordUpdatedAt.IsZero() {
		t.Fatal("valid credential rejected")
	}
	wire, err := json.Marshal(id)
	if err != nil || string(wire) != "{}" || strings.Contains(fmt.Sprintf("%v %#v", id, id), u.ID) {
		t.Fatal("internal result exposed")
	}
	wrong := []byte(rand.Text())
	defer clear(wrong)
	cases := []struct {
		email string
		input []byte
		want  error
	}{
		{u.Email, wrong, identity.ErrInvalidCredentials},
		{u.Email, wrong[:1], identity.ErrInvalidCredentials},
		{"absent@example.org", p, identity.ErrInvalidCredentials},
		{"google@example.org", p, identity.ErrInvalidCredentials},
		{"corrupt@example.org", p, identity.ErrInvalidCredentials},
		{"unverified@example.org", wrong, identity.ErrInvalidCredentials},
		{"unverified@example.org", p, identity.ErrEmailNotVerified},
		{"blocked@example.org", wrong, identity.ErrInvalidCredentials},
		{"blocked@example.org", p, identity.ErrAccountBlocked},
		{"deleted@example.org", p, identity.ErrInvalidCredentials},
	}
	for i, tc := range cases {
		got, err := a.Authenticate(ctx, ip, tc.email, tc.input)
		if !errors.Is(err, tc.want) || err.Error() != tc.want.Error() || got != (identity.AuthenticatedIdentity{}) {
			t.Fatalf("unexpected authentication decision %d", i)
		}
	}
	var success, failed, unsafe, issued int
	err = db.QueryRow(ctx, `SELECT
		count(*) FILTER (WHERE event_type='login_success' AND outcome='success' AND target_user_id=$1),
		count(*) FILTER (WHERE event_type='login_failed' AND outcome='denied' AND target_user_id IS NULL),
		count(*) FILTER (WHERE metadata<>'{}'::jsonb OR actor_id IS NOT NULL OR ip_hash IS NOT NULL),
		(SELECT count(*) FROM user_sessions)+(SELECT count(*) FROM refresh_tokens)
		FROM security_audit_logs WHERE event_type IN ('login_success','login_failed')`, u.ID).Scan(&success, &failed, &unsafe, &issued)
	if err != nil || success != 1 || failed != len(cases) || unsafe != 0 || issued != 0 {
		t.Fatal("unexpected audit or session state")
	}
	rec := httptest.NewRecorder()
	f.server(t).ServeHTTP(rec, httptest.NewRequest("POST", "https://api.example.org/v1/auth/login", nil))
	if rec.Code != 400 {
		t.Fatal("login did not reject missing JSON")
	}
	for _, secret := range []string{string(p), string(wrong), phc, "$argon2", "@example.org", ip.String(), u.ID} {
		if strings.Contains(f.logs.String(), secret) {
			t.Fatal("authentication data logged")
		}
	}
}

func TestIntegrationAuthenticateConcurrent(t *testing.T) {
	f := newRegisterFixture(t)
	u, p := f.verifiedUser(t)
	services := []*identity.PasswordAuthenticator{f.authenticator(t), f.authenticator(t)}
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := range 2 {
		wg.Go(func() {
			<-start
			id, err := services[i].Authenticate(t.Context(), netip.MustParseAddr("192.0.2.1"), u.Email, p)
			if err != nil || id.UserID != u.ID {
				t.Error("concurrent verification failed")
			}
		})
	}
	close(start)
	wg.Wait()
	var count int
	err := f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM security_audit_logs WHERE event_type='login_success'`).Scan(&count)
	if err != nil || count != 2 {
		t.Fatal("concurrent audit event lost")
	}
}

func TestIntegrationAuthenticateLimits(t *testing.T) {
	f := newRegisterFixture(t)
	ctx := t.Context()
	a := f.authenticator(t)
	key, err := config.LoadRateLimitKey(f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	// Fill the same Redis windows without spending Argon2 time or waiting for backoff.
	seed := func(scope redis.RateLimitScope, subject string, n int, window time.Duration) {
		t.Helper()
		limiter, err := redis.NewRateLimiter(f.client, f.cfg, redis.RateLimitPolicy{Name: "login", Scope: scope, Limit: n, Window: window}, key, f.log)
		if err != nil {
			t.Fatal(err)
		}
		for range n {
			if d, err := limiter.Allow(ctx, subject); err != nil || !d.Allowed {
				t.Fatal("quota setup failed")
			}
		}
	}
	seed(redis.LimitSubnet, "192.0.2.100", 15, 5*time.Minute)
	seed(redis.LimitEmail, "taken@example.org", 8, 15*time.Minute)
	// A closed database makes the pre-lookup order observable.
	f.pool.Close()
	p := []byte(rand.Text())
	defer clear(p)
	for _, tc := range []struct {
		ip, email string
		window    time.Duration
	}{
		{"192.0.2.3", "other@example.org", 5 * time.Minute},
		{"198.51.100.1", " Ｔaken@Example.ORG ", 15 * time.Minute},
	} {
		id, err := a.Authenticate(ctx, netip.MustParseAddr(tc.ip), tc.email, p)
		var limit *identity.LoginRateLimit
		if !errors.As(err, &limit) || limit.RetryAfter <= tc.window-30*time.Second || limit.RetryAfter > tc.window || id.UserID != "" {
			t.Fatal("quota did not run before database access")
		}
	}
}

func TestIntegrationAuthenticateFailures(t *testing.T) {
	f := newRegisterFixture(t)
	ctx := t.Context()
	u, p := f.verifiedUser(t)
	a := f.authenticator(t)
	ip := netip.MustParseAddr("203.0.113.9")
	if _, err := f.pool.Pool().Exec(ctx, `ALTER TABLE security_audit_logs ADD CONSTRAINT deny_login_test CHECK (event_type <> 'login_success')`); err != nil {
		t.Fatal("audit fault setup failed")
	}
	id, err := a.Authenticate(ctx, ip, u.Email, p)
	if !errors.Is(err, identity.ErrStore) || id.UserID != "" || strings.Contains(err.Error(), "deny_login_test") {
		t.Fatal("unsafe audit failure")
	}
	f.pool.Close()
	if id, err = a.Authenticate(ctx, ip, u.Email, p); !errors.Is(err, postgres.ErrUnavailable) || id.UserID != "" {
		t.Fatal("database failure admitted")
	}
	if err := f.client.Close(); err != nil {
		t.Fatal(err)
	}
	if id, err = a.Authenticate(ctx, ip, u.Email, p); !errors.Is(err, redis.ErrRateLimitUnavailable) || id.UserID != "" {
		t.Fatal("Redis failure admitted")
	}
}

func TestIntegrationAuthenticateConcurrentBlock(t *testing.T) {
	f := newRegisterFixture(t)
	u, p := f.verifiedUser(t)
	a := f.authenticator(t)
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	tx, err := f.pool.Pool().Begin(ctx)
	if err != nil {
		t.Fatal("block transaction failed")
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, `UPDATE users SET status='blocked',blocked_at=now() WHERE id=$1`, u.ID); err != nil {
		t.Fatal("block fixture failed")
	}
	done := make(chan error, 1)
	go func() {
		id, err := a.Authenticate(ctx, netip.MustParseAddr("192.0.2.3"), u.Email, p)
		if id.UserID != "" {
			err = errors.New("stale authentication")
		}
		done <- err
	}()
	// Wait for the verifier's post-hash lock, then make the block visible.
	for {
		select {
		case early := <-done:
			if early == nil {
				t.Fatal("stale credentials accepted")
			}
			t.Fatal("verification did not wait for concurrent account change")
		case <-ctx.Done():
			t.Fatal("account recheck timed out")
		case <-time.After(20 * time.Millisecond):
		}
		var waiting bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_locks WHERE NOT granted AND
			pg_backend_pid()=ANY(pg_blocking_pids(pid)))`).Scan(&waiting); err != nil {
			t.Fatal("lock check failed")
		}
		if waiting {
			break
		}
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal("could not commit block")
	}
	if err = <-done; !errors.Is(err, identity.ErrAccountBlocked) {
		t.Fatal("concurrent block ignored")
	}
}
