package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/mailer"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/migrations"
)

type registerFixture struct {
	pool   *postgres.Pool
	client *redis.Client
	cfg    config.Config
	mig    *postgres.Migrator
	logs   bytes.Buffer
	log    *slog.Logger
}

func newRegisterFixture(t *testing.T) *registerFixture {
	t.Helper()
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	sharedTestKey(t)
	// Exercise production configuration validation. No route submits email.
	t.Setenv("PAYPLAN_EMAIL_PROVIDER", "resend")
	t.Setenv("PAYPLAN_ZOHO_API_KEY", "")
	t.Setenv("PAYPLAN_RESEND_API_KEY", "re_"+rand.Text())
	t.Setenv("PAYPLAN_EMAIL_FROM_NAME", "PayPlan")
	t.Setenv("PAYPLAN_EMAIL_FROM_ADDRESS", "accounts@auth.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_VERIFIED_DOMAIN", "auth.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_TRACKING_DISABLED", "true")
	t.Setenv("PAYPLAN_EMAIL_ACTION_ORIGIN", "https://payplan.in")
	t.Setenv("PAYPLAN_EMAIL_TIMEOUT", "3s")
	_, pool := openCmdIsolatedSchema(t)
	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = mig.Up(t.Context()); err != nil {
		t.Fatal("fixture migration failed")
	}
	cfg := testHTTPConfig()
	cfg.Env = config.EnvTesting
	cfg.Redis = config.RedisConfig{URL: raw, PoolSize: 8, DialTimeout: time.Second, ReadTimeout: 250 * time.Millisecond, WriteTimeout: 250 * time.Millisecond}
	client, err := redis.New(cfg.Redis, cfg.Env)
	if err != nil {
		t.Fatal("could not open Redis fixture")
	}
	t.Cleanup(func() { _ = client.Close() })
	cfg.Env = config.EnvProduction
	f := &registerFixture{pool: pool, client: client, cfg: cfg, mig: mig}
	f.log = slog.New(slog.NewJSONHandler(&f.logs, nil))
	return f
}

func TestIntegrationMailProductionConfig(t *testing.T) {
	f := newRegisterFixture(t)
	t.Setenv("PAYPLAN_EMAIL_TRACKING_DISABLED", "")
	if srv, err := buildServer(f.cfg, f.pool, f.mig, f.client, f.log); srv != nil || !errors.Is(err, mailer.ErrConfiguration) {
		t.Fatal("production accepted unconfirmed email tracking policy")
	}
}

func (f *registerFixture) server(t *testing.T) http.Handler {
	t.Helper()
	srv, err := buildServer(f.cfg, f.pool, f.mig, f.client, f.log)
	if err != nil {
		t.Fatal(err)
	}
	return srv.Handler
}

func (f *registerFixture) registration(t *testing.T) identity.Registration {
	t.Helper()
	key, err := config.LoadRateLimitKey(f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	reg, err := registrationDependencies(f.cfg, f.pool, f.client, key, f.log)
	if err != nil {
		t.Fatal(err)
	}
	return reg
}

func postRegistration(h http.Handler, ip, email, p, locale string) *httptest.ResponseRecorder {
	body := fmt.Sprintf(`{"email":%q,"password":%q`, email, p)
	if locale != "" {
		body += fmt.Sprintf(`,"preferred_locale":%q`, locale)
	}
	req := httptest.NewRequest(http.MethodPost, "/v1/auth/register", strings.NewReader(body+"}"))
	req.RemoteAddr = ip + ":3210"
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", p)
	req.Header.Set("Authorization", "Bearer "+p)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func checkAccepted(t *testing.T, r *httptest.ResponseRecorder) {
	t.Helper()
	if r.Code != 202 || r.Body.String() != `{"message":"Registration request accepted."}` ||
		r.Header().Get("Content-Type") != "application/json" || r.Header().Get("X-Request-ID") == "" ||
		r.Header().Get("Set-Cookie") != "" || r.Header().Get("Location") != "" || r.Header().Get("Retry-After") != "" {
		t.Fatalf("unexpected registration response, status %d", r.Code)
	}
}

func TestIntegrationRecoveryProductionHold(t *testing.T) {
	f := newRegisterFixture(t)
	h := f.server(t)
	for _, path := range []string{"/v1/auth/forgot-password", "/v1/auth/reset-password"} {
		r := httptest.NewRequest(http.MethodPost, "https://payplan.in"+path, strings.NewReader("{}"))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 503 || !strings.Contains(w.Body.String(), "SERVICE_UNAVAILABLE") {
			t.Fatalf("production recovery route returned %d", w.Code)
		}
	}
}

func TestIntegrationVerificationServerSimulation(t *testing.T) {
	f := newRegisterFixture(t)
	f.cfg.Env = config.EnvTesting
	t.Setenv("PAYPLAN_EMAIL_PROVIDER", "")
	h := f.server(t)
	checkAccepted(t, postRegistration(h, "192.0.2.1", "owner@example.org", rand.Text(), "en"))
	var actions int
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM email_action_tokens WHERE purpose='email_verify'`).Scan(&actions); err != nil || actions != 1 {
		t.Fatal("simulated server did not issue verification")
	}
}

func TestIntegrationZohoServerSimulation(t *testing.T) {
	f := newRegisterFixture(t)
	t.Setenv("PAYPLAN_EMAIL_PROVIDER", "zoho")
	t.Setenv("PAYPLAN_RESEND_API_KEY", "")
	t.Setenv("PAYPLAN_ZOHO_API_KEY", rand.Text())
	t.Setenv("PAYPLAN_ZOHO_DC", "IN")
	t.Setenv("PAYPLAN_ZOHO_API_URL", "")
	t.Setenv("PAYPLAN_ZOHO_CONTENT_RETENTION_DISABLED", "true")
	if srv, err := buildServer(f.cfg, f.pool, f.mig, f.client, f.log); srv != nil || !errors.Is(err, mailer.ErrConfiguration) {
		t.Fatal("production accepted Zoho")
	}
	f.cfg.Env = config.EnvTesting
	t.Setenv("PAYPLAN_EMAIL_FROM_ADDRESS", "accounts@auth-staging.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_VERIFIED_DOMAIN", "auth-staging.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_ACTION_ORIGIN", "https://staging.payplan.in")
	h := f.server(t)
	checkAccepted(t, postRegistration(h, "192.0.2.1", "offline@example.org", rand.Text(), "en"))
	var actions int
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM email_action_tokens a
		JOIN users u ON u.id=a.user_id WHERE a.purpose='email_verify' AND NOT u.email_verified`).Scan(&actions); err != nil || actions != 1 {
		t.Fatal("expected one pending registration after simulated submission")
	}
}

func TestIntegrationRegisterUniformAcceptance(t *testing.T) {
	f := newRegisterFixture(t)
	h := f.server(t)
	ctx := t.Context()
	db := f.pool.Pool()
	store := f.registration(t).Store
	previous := []byte(rand.Text())
	defer clear(previous)
	d, err := password.Hash(ctx, previous)
	if err != nil {
		t.Fatal(err)
	}
	existing, err := store.CreateWithPassword(ctx, "existing@example.org", "hi", d)
	if err != nil {
		t.Fatal(err)
	}
	var googleID string
	err = db.QueryRow(ctx, `WITH a AS (
		INSERT INTO users(email,email_verified,email_verified_at) VALUES ($1,true,now()) RETURNING id
	) INSERT INTO oauth_identities(user_id,provider,provider_subject)
	SELECT id,'google',$2 FROM a RETURNING user_id`, "google@example.org", rand.Text()).Scan(&googleID)
	if err != nil {
		t.Fatal("could not seed Google-only account")
	}
	p := " " + rand.Text() + "🌱 "
	for _, email := range []string{" Ａlice@Example.ORG ", " Existing@Example.org ", "google@example.org"} {
		rec := postRegistration(h, "192.0.2.1", email, p, "ml")
		checkAccepted(t, rec)
		if strings.Contains(fmt.Sprint(rec.Header()), p) {
			t.Fatal("credential echoed in headers")
		}
	}
	u, err := store.UserByEmail(ctx, "alice@example.org")
	if err != nil || u.EmailVerified || u.PreferredLocale != "ml" || u.Status != "active" {
		t.Fatal("unverified registration mismatch")
	}
	saved, err := store.Password(ctx, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := saved.Verify(ctx, []byte(p)); err != nil || !ok {
		t.Fatal("password changed during registration")
	}
	if after, err := store.UserByID(ctx, existing.ID); err != nil || after != existing {
		t.Fatal("existing account changed")
	}
	old, err := store.Password(ctx, existing.ID)
	if err != nil || old != d {
		t.Fatal("existing credential replaced")
	}
	if _, err := store.Password(ctx, googleID); !errors.Is(err, identity.ErrNoPassword) {
		t.Fatal("password attached to Google account")
	}
	if g, err := store.UserByID(ctx, googleID); err != nil || !g.EmailVerified || g.PreferredLocale != "en" {
		t.Fatal("Google-only profile changed")
	}
	var users, creds, issued int
	err = db.QueryRow(ctx, `SELECT (SELECT count(*) FROM users),(SELECT count(*) FROM user_credentials),
		(SELECT count(*) FROM email_action_tokens)+(SELECT count(*) FROM user_sessions)+(SELECT count(*) FROM refresh_tokens)`).Scan(&users, &creds, &issued)
	if err != nil || users != 3 || creds != 2 || issued != 0 {
		t.Fatal("unexpected account, credential or token count")
	}
	var total, created, denied, unsafe int
	err = db.QueryRow(ctx, `SELECT count(*),
		count(*) FILTER (WHERE outcome='success' AND target_user_id=$1),
		count(*) FILTER (WHERE outcome='denied' AND target_user_id IS NULL),
		count(*) FILTER (WHERE actor_type<>'system' OR actor_id IS NOT NULL OR metadata<>'{}'::jsonb OR ip_hash IS NOT NULL)
		FROM security_audit_logs WHERE event_type='register'`, u.ID).Scan(&total, &created, &denied, &unsafe)
	if err != nil || total != 3 || created != 1 || denied != 2 || unsafe != 0 {
		t.Fatal("incorrect or unsafe registration audit")
	}
	for _, secret := range []string{p, strings.TrimSpace(p), "@example", "192.0.2.1", "$argon2", "uq_users_active_email", "23505"} {
		if strings.Contains(strings.ToLower(f.logs.String()), strings.ToLower(secret)) {
			t.Fatal("sensitive registration log")
		}
	}
}

func TestIntegrationRegisterConcurrent(t *testing.T) {
	f := newRegisterFixture(t)
	handlers := []http.Handler{f.server(t), f.server(t)}
	const attempts = 8
	results := make(chan *httptest.ResponseRecorder, attempts)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range attempts {
		wg.Go(func() {
			<-start
			address := "race@example.org"
			if i%2 == 0 {
				address = " ＲACE@Example.org "
			}
			results <- postRegistration(handlers[i%2], fmt.Sprintf("192.0.%d.1", i), address, rand.Text(), "")
		})
	}
	close(start)
	wg.Wait()
	close(results)
	accepted := 0
	for rec := range results {
		if rec.Code == 202 {
			checkAccepted(t, rec)
			accepted++
			continue
		}
		retry, err := strconv.Atoi(rec.Header().Get("Retry-After"))
		if rec.Code != 429 || err != nil || retry < 1 || retry > 60 {
			t.Fatalf("unexpected concurrent status %d", rec.Code)
		}
		checkAPIEnvelope(t, rec, "RATE_LIMITED")
	}
	var users, creds, audits int
	err := f.pool.Pool().QueryRow(t.Context(), `SELECT
		(SELECT count(*) FROM users WHERE preferred_locale='en' AND NOT email_verified),
		(SELECT count(*) FROM user_credentials),(SELECT count(*) FROM security_audit_logs)`).Scan(&users, &creds, &audits)
	if err != nil || accepted != 1 || users != 1 || creds != 1 || audits != 1 {
		t.Fatal("duplicate or missing registration")
	}
}

func TestIntegrationRegisterQuotaWindows(t *testing.T) {
	f := newRegisterFixture(t)
	h := f.server(t)
	reg := f.registration(t)
	ctx := t.Context()
	for range 5 {
		if d, err := reg.Subnet.Allow(ctx, "192.0.2.100"); err != nil || !d.Allowed {
			t.Fatal("subnet quota setup failed")
		}
	}
	for range 3 {
		if d, err := reg.Daily.Allow(ctx, "daily@example.org"); err != nil || !d.Allowed {
			t.Fatal("daily quota setup failed")
		}
	}
	for _, tc := range []struct {
		ip, email string
		seconds   int
	}{
		{"192.0.2.1", "subnet@example.org", 3600}, {"198.51.100.1", " DAILY@Example.org ", 86400},
	} {
		rec := postRegistration(h, tc.ip, tc.email, rand.Text(), "")
		retry, err := strconv.Atoi(rec.Header().Get("Retry-After"))
		if rec.Code != 429 || err != nil || retry > tc.seconds || retry < tc.seconds-30 {
			t.Fatal("quota window mismatch")
		}
		checkAPIEnvelope(t, rec, "RATE_LIMITED")
	}
	// No limit state or local fallback may admit a request during a Redis outage.
	if err := f.client.Close(); err != nil {
		t.Fatal("closing fixture failed")
	}
	rec := postRegistration(h, "203.0.113.3", "outage@example.org", rand.Text(), "")
	if rec.Code != 503 {
		t.Fatal("failure did not close registration")
	}
	checkAPIEnvelope(t, rec, "SERVICE_UNAVAILABLE")
	var count int
	if err := f.pool.Pool().QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&count); err != nil || count != 0 {
		t.Fatal("denied requests persisted")
	}
}

func TestIntegrationRegisterRollback(t *testing.T) {
	f := newRegisterFixture(t)
	reg := f.registration(t)
	ctx := t.Context()
	var prepared bool
	// Fail inside the B09 boundary after both inserts, before commit.
	reg.PrepareVerification = func(ctx context.Context, tx pgx.Tx, u identity.User) error {
		var exists bool
		err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users u JOIN user_credentials c ON u.id=c.user_id
			WHERE u.id=$1 AND NOT u.email_verified)`, u.ID).Scan(&exists)
		prepared = err == nil && exists
		return errors.New("private fixture failure")
	}
	mod, err := identity.NewModule(identity.Dependencies{Clock: clock.System{}, Registration: reg})
	if err != nil {
		t.Fatal(err)
	}
	h := httpapi.NewRouter(httpapi.Dependencies{Identity: mod, Logger: f.log, Limiter: reg.Subnet})
	rec := postRegistration(h, "192.0.2.1", "failure@example.org", rand.Text(), "")
	if !prepared || rec.Code != 500 || strings.Contains(rec.Body.String()+f.logs.String(), "private fixture") {
		t.Fatal("unsafe or missing preparation failure")
	}
	checkAPIEnvelope(t, rec, "INTERNAL_ERROR")
	// Reject the final audit write in this isolated schema. No partial user
	// or credential should survive, even without a verification preparer.
	db := f.pool.Pool()
	if _, err := db.Exec(ctx, `ALTER TABLE security_audit_logs ADD CONSTRAINT test_reject_register CHECK (event_type <> 'register')`); err != nil {
		t.Fatal("could not install test constraint")
	}
	rec = postRegistration(f.server(t), "198.51.100.1", "audit@example.org", rand.Text(), "")
	if rec.Code != 500 || strings.Contains(rec.Body.String()+f.logs.String(), "test_reject_register") {
		t.Fatal("audit failure was not safely handled")
	}
	checkAPIEnvelope(t, rec, "INTERNAL_ERROR")
	var count int
	err = db.QueryRow(ctx, `SELECT (SELECT count(*) FROM users)+(SELECT count(*) FROM user_credentials)+
		(SELECT count(*) FROM security_audit_logs)`).Scan(&count)
	if err != nil || count != 0 {
		t.Fatal("partial registration persisted")
	}
	f.pool.Close()
	rec = postRegistration(h, "203.0.113.1", "unavailable@example.org", rand.Text(), "")
	if rec.Code != 503 {
		t.Fatal("database outage not classified")
	}
	checkAPIEnvelope(t, rec, "SERVICE_UNAVAILABLE")
}

func TestIntegrationRegisterMultibyteEmail(t *testing.T) {
	f := newRegisterFixture(t)
	email := strings.Repeat("🌱", 308) + "@example.org"
	rec := postRegistration(f.server(t), "192.0.2.7", email, rand.Text(), "hi")
	checkAccepted(t, rec)
	u, err := f.registration(t).Store.UserByEmail(t.Context(), email)
	if err != nil || u.PreferredLocale != "hi" {
		t.Fatal("320-code-point address failed")
	}
}
