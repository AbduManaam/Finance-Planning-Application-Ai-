package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/internal/platform/tokens"
	"payplan/backend/migrations"
)

const (
	googlePath = "/v1/auth/google"
	noncePath  = googlePath + "/nonce"
)

func TestGoogleSignInGate(t *testing.T) {
	v, clk, _ := googleFixture(t, nil)
	cfg := config.Config{Env: config.EnvProduction}
	key := make([]byte, 32)
	rand.Read(key)
	t.Setenv("PAYPLAN_GOOGLE_ENABLED", "true")
	if g, err := NewGoogleAuthentication(cfg, v.nonces, clk, key, nil); err != nil || g != nil {
		t.Fatal("production enabled")
	}
	cfg.Env = config.EnvDevelopment
	t.Setenv("PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS", "")
	if _, err := NewGoogleAuthentication(cfg, v.nonces, clk, key, nil); !errors.Is(err, ErrGoogleConfig) {
		t.Fatal("missing presenter accepted")
	}
	t.Setenv("PAYPLAN_GOOGLE_ENABLED", "false")
	if g, err := NewGoogleAuthentication(cfg, v.nonces, clk, key, nil); err != nil || g != nil {
		t.Fatal("sign-in enabled without opt-in")
	}
}

func identityDatabase(t *testing.T) *postgres.Pool {
	t.Helper()
	raw := os.Getenv("PAYPLAN_TEST_DATABASE_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_DATABASE_URL not set")
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal("invalid test database URL")
	}
	open := func(dsn string) *postgres.Pool {
		p, err := postgres.Open(t.Context(), config.PostgresConfig{URL: dsn, MaxConns: 10}, false)
		if err != nil {
			t.Fatal("test database unavailable")
		}
		t.Cleanup(p.Close)
		return p
	}
	admin := open(raw)
	schema := "google_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = admin.Pool().Exec(t.Context(), "CREATE SCHEMA "+schema); err != nil {
		t.Fatal("schema setup")
	}
	t.Cleanup(func() {
		if _, err := admin.Pool().Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error("schema cleanup")
		}
	})
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db := open(u.String())
	mig, err := postgres.NewMigrator(db, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = mig.Up(t.Context()); err != nil {
		t.Fatal("migration failed")
	}
	return db
}

type googleAPI struct {
	verifier *GoogleVerifier
	handler  http.Handler
	db       *postgres.Pool
	sessions *SessionService
	clk      *googleClock
	key      *rsa.PrivateKey
	logs     *bytes.Buffer
}

func newGoogleAPI(t *testing.T) *googleAPI {
	return newGoogleAPIWith(t, nil)
}

func newGoogleAPIWith(t *testing.T, configure func(*Dependencies, *redis.Client, []byte)) *googleAPI {
	t.Helper()
	client := googleRedis(t)
	v, clk, key := googleFixture(t, client)
	db := identityDatabase(t)
	store, err := NewStore(db)
	if err != nil {
		t.Fatal(err)
	}
	f := &googleAPI{db: db, clk: clk, key: key, logs: new(bytes.Buffer)}
	log := slog.New(slog.NewJSONHandler(f.logs, nil))
	access, err := tokens.Load(config.EnvTesting, clk)
	if err != nil {
		t.Fatal(err)
	}
	f.sessions, err = NewSessionService(store, access, clk, client, log, config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("PAYPLAN_GOOGLE_ENABLED", "true")
	secret := make([]byte, 32)
	rand.Read(secret)
	g, err := NewGoogleAuthentication(config.Config{Env: config.EnvTesting}, client, clk, secret, log)
	if err != nil {
		t.Fatal(err)
	}
	g.verifier.keys.client.Transport = v.keys.client.Transport
	f.verifier = g.verifier
	passwords, err := NewPasswordAuthenticator(store, client, config.Config{Env: config.EnvTesting}, secret, log)
	if err != nil {
		t.Fatal(err)
	}
	allow := registerLimit(func(string) (redis.RateDecision, error) { return redis.RateDecision{Allowed: true}, nil })
	deps := Dependencies{Clock: clk, AccessTokens: access, Sessions: f.sessions, Google: g, Passwords: passwords, RefreshSubnet: allow, RefreshFamily: allow}
	if configure != nil {
		configure(&deps, client, secret)
	}
	m, err := NewModule(deps)
	if err != nil {
		t.Fatal(err)
	}
	f.handler = httpapi.NewRouter(httpapi.Dependencies{Identity: m, Logger: log, Limiter: allow})
	return f
}

func (f *googleAPI) post(path string, body map[string]string) *httptest.ResponseRecorder {
	return f.postAs(path, "", body)
}

func (f *googleAPI) postAs(path, access string, body any) *httptest.ResponseRecorder {
	data, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(data))
	if access != "" {
		req.Header.Set("Authorization", "Bearer "+access)
	}
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, req)
	return w
}

func googleStatus(t *testing.T, w *httptest.ResponseRecorder, status int, code string) tokenResponse {
	t.Helper()
	if w.Code != status || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Pragma") != "no-cache" {
		t.Fatalf("unexpected status or headers, got %d want %d", w.Code, status)
	}
	var out tokenResponse
	if json.Unmarshal(w.Body.Bytes(), &out) != nil {
		t.Fatal("invalid response")
	}
	if status != 200 {
		var failure struct{ Error struct{ Code string } }
		if json.Unmarshal(w.Body.Bytes(), &failure) != nil || failure.Error.Code != code || out.Access != "" || out.Refresh != "" || out.User != nil || out.Session != nil {
			t.Fatal("unexpected denial or credentials disclosed")
		}
	}
	return out
}

func (f *googleAPI) input(t *testing.T, sub, email string) map[string]string {
	t.Helper()
	w := f.post(noncePath, map[string]string{"device_id": testGoogleDevice})
	googleStatus(t, w, 200, "")
	var c struct {
		Handle  string `json:"challenge_id"`
		Nonce   string
		Seconds int `json:"expires_in"`
	}
	if json.Unmarshal(w.Body.Bytes(), &c) != nil || !validChallengePart(c.Handle) || !validChallengePart(c.Nonce) || c.Seconds != 300 {
		t.Fatal("challenge response")
	}
	claims := googleClaims(f.clk, c.Nonce)
	claims["sub"], claims["email"] = sub, email
	return map[string]string{"id_token": signGoogle(t, f.key, "first", claims), "challenge_id": c.Handle, "device_id": testGoogleDevice, "platform": "android", "app_version": "1.2.3", "preferred_locale": "ml"}
}

func (f *googleAPI) exec(t *testing.T, sql string) {
	t.Helper()
	if _, err := f.db.Pool().Exec(t.Context(), sql); err != nil {
		t.Fatal("fixture mutation failed")
	}
}

func (f *googleAPI) count(t *testing.T, query string, want int) {
	t.Helper()
	var n int
	if err := f.db.Pool().QueryRow(t.Context(), query).Scan(&n); err != nil || n != want {
		t.Fatalf("unexpected count %d, expected %d", n, want)
	}
}

func TestIntegrationGoogleSession(t *testing.T) {
	f := newGoogleAPI(t)
	in := f.input(t, testSubject, "Member@gmail.com")
	in["device_id"] = uuid.NewString()
	googleStatus(t, f.post(googlePath, in), 401, "INVALID_GOOGLE_TOKEN")
	in["device_id"] = testGoogleDevice
	first := googleStatus(t, f.post(googlePath, in), 200, "")
	googleStatus(t, f.post(googlePath, in), 401, "INVALID_GOOGLE_TOKEN")
	if first.User == nil || first.Session == nil || first.User.Methods.Password || !first.User.Methods.Google || !first.User.Verified || first.User.Locale != "ml" || first.User.Email != "member@gmail.com" || first.Session.Method != "google" || first.Seconds != 900 || first.RefreshExpiry.Sub(f.clk.Now()) != 15*24*time.Hour || !first.Session.Expires.Equal(first.RefreshExpiry) {
		t.Fatal("invalid Google session")
	}
	c, err := f.sessions.access.Verify(first.Access)
	if err != nil || c.UserID != first.User.ID || c.DeviceID != first.Session.Device || c.SessionID != first.Session.ID || f.sessions.authorize(t.Context(), c) != nil {
		t.Fatal("JWT authorization failed")
	}
	f.count(t, "SELECT count(*) FROM user_credentials", 0)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='google_login' AND outcome='success'", 1)
	next := f.input(t, testSubject, "different@example.org")
	next["preferred_locale"] = "hi"
	again := googleStatus(t, f.post(googlePath, next), 200, "")
	if again.User == nil || again.Session == nil || again.User.ID != first.User.ID || again.Session.ID == first.Session.ID || again.User.Email != first.User.Email || again.User.Locale != "ml" {
		t.Fatal("subject lookup changed local identity")
	}
	f.count(t, "SELECT count(*) FROM oauth_identities WHERE provider_email='member@gmail.com' AND last_login_at IS NOT NULL", 1)
	for _, raw := range []string{testSubject, testGoogleDevice, first.User.Email, in["id_token"], in["challenge_id"], first.Access, first.Refresh} {
		if strings.Contains(f.logs.String(), raw) {
			t.Fatal("sensitive log entry")
		}
	}
	f.clk.seconds.Add(60)
	rotated := googleStatus(t, f.post("/v1/auth/refresh", map[string]string{"device_id": testGoogleDevice, "refresh_token": first.Refresh}), 200, "")
	if rotated.Refresh == first.Refresh || !rotated.RefreshExpiry.Equal(first.RefreshExpiry) || rotated.SessionID != first.Session.ID {
		t.Fatal("session extended or rotation failed")
	}
	f.exec(t, "DELETE FROM oauth_identities")
	if !errors.Is(f.sessions.authorize(t.Context(), c), httpapi.ErrRevoked) {
		t.Fatal("unlinked session authorized")
	}
	if _, err := f.sessions.Rotate(t.Context(), rotated.Refresh, testGoogleDevice); !errors.Is(err, ErrInvalidRefresh) {
		t.Fatal("unlinked session refreshed")
	}
}

func TestIntegrationGoogleConflict(t *testing.T) {
	f := newGoogleAPI(t)
	digest, err := password.Hash(t.Context(), []byte(rand.Text()))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = f.sessions.store.CreateWithPassword(t.Context(), "member@gmail.com", "en", digest); err != nil {
		t.Fatal(err)
	}
	in := f.input(t, testSubject, "Member@gmail.com")
	googleStatus(t, f.post(googlePath, in), 409, "ACCOUNT_LINK_REQUIRED")
	googleStatus(t, f.post(googlePath, in), 401, "INVALID_GOOGLE_TOKEN")
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, "other@example.org")), 403, "EMAIL_NOT_VERIFIED")
	f.count(t, "SELECT count(*) FROM users WHERE NOT email_verified", 1)
	f.count(t, "SELECT count(*) FROM user_credentials", 1)
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	f.count(t, "SELECT count(*) FROM user_sessions", 0)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='google_login' AND outcome='denied'", 2)
}

func TestIntegrationGoogleDenials(t *testing.T) {
	f := newGoogleAPI(t)
	signIn := func(status int, code string) {
		googleStatus(t, f.post(googlePath, f.input(t, testSubject, "member@gmail.com")), status, code)
	}
	signIn(200, "")
	f.exec(t, "UPDATE devices SET is_active=false")
	signIn(401, "INVALID_GOOGLE_TOKEN")
	f.exec(t, "UPDATE devices SET is_active=true; UPDATE users SET status='blocked',blocked_at=now()")
	signIn(403, "ACCOUNT_BLOCKED")
	f.exec(t, "UPDATE users SET status='deleted',blocked_at=NULL,deleted_at=now()")
	signIn(401, "INVALID_GOOGLE_TOKEN")
	f.count(t, "SELECT count(*) FROM user_sessions", 1)
}

func TestIntegrationGoogleConcurrency(t *testing.T) {
	f := newGoogleAPI(t)
	var requests []map[string]string
	for range 5 {
		requests = append(requests, f.input(t, testSubject, "member@gmail.com"))
	}
	var wg sync.WaitGroup
	results := make(chan int, 10)
	for _, in := range requests {
		for range 2 {
			wg.Go(func() { results <- f.post(googlePath, in).Code })
		}
	}
	wg.Wait()
	close(results)
	counts := map[int]int{}
	for code := range results {
		counts[code]++
	}
	if counts[200] != 5 || counts[401] != 5 {
		t.Fatalf("unexpected signup decisions %v", counts)
	}
	f.count(t, "SELECT count(*) FROM users", 1)
	f.count(t, "SELECT count(*) FROM oauth_identities", 1)
	f.count(t, "SELECT count(*) FROM user_sessions", 5)
	f.count(t, "SELECT count(*) FROM devices", 1)
}

func TestIntegrationGoogleEmailRace(t *testing.T) {
	f := newGoogleAPI(t)
	inputs := []map[string]string{f.input(t, testSubject, "MEMBER@gmail.com"), f.input(t, "another-sub", "member@gmail.com")}
	results := make(chan int, 2)
	for _, in := range inputs {
		go func() { results <- f.post(googlePath, in).Code }()
	}
	a, b := <-results, <-results
	if min(a, b) != 200 || max(a, b) != 409 {
		t.Fatalf("expected one signup and one collision, got %d and %d", a, b)
	}
	f.count(t, "SELECT count(*) FROM users", 1)
	f.count(t, "SELECT count(*) FROM oauth_identities", 1)
	f.count(t, "SELECT count(*) FROM user_sessions", 1)
}

func TestIntegrationGoogleExpiry(t *testing.T) {
	f := newGoogleAPI(t)
	in := f.input(t, testSubject, "member@gmail.com")
	delete(in, "preferred_locale")
	delete(in, "app_version")
	delete(in, "platform")
	first := googleStatus(t, f.post(googlePath, in), 200, "")
	if first.User == nil || first.User.Locale != "en" {
		t.Fatal("default locale")
	}
	f.clk.seconds.Add(15*86400 - 10)
	last := googleStatus(t, f.post("/v1/auth/refresh", map[string]string{"device_id": testGoogleDevice, "refresh_token": first.Refresh}), 200, "")
	if last.Seconds != 10 || !last.AccessExpiry.Equal(first.RefreshExpiry) {
		t.Fatal("access expiry exceeded session deadline")
	}
	f.clk.seconds.Add(10)
	googleStatus(t, f.post("/v1/auth/refresh", map[string]string{"device_id": testGoogleDevice, "refresh_token": last.Refresh}), 401, "SESSION_EXPIRED")
}

func TestIntegrationGoogleFailures(t *testing.T) {
	f := newGoogleAPI(t)
	in := f.input(t, testSubject, "member@gmail.com")
	f.exec(t, "ALTER TABLE refresh_tokens ADD CONSTRAINT fail_issue CHECK(false)")
	googleStatus(t, f.post(googlePath, in), 500, "INTERNAL_ERROR")
	googleStatus(t, f.post(googlePath, in), 401, "INVALID_GOOGLE_TOKEN")
	for _, table := range []string{"users", "oauth_identities", "devices", "user_sessions", "refresh_tokens", "security_audit_logs"} {
		f.count(t, "SELECT count(*) FROM "+table, 0)
	}
	in = f.input(t, testSubject, "member@gmail.com")
	f.db.Close()
	googleStatus(t, f.post(googlePath, in), 503, "SERVICE_UNAVAILABLE")
	in = f.input(t, testSubject, "member@gmail.com")
	if err := f.sessions.client.Close(); err != nil {
		t.Fatal("Redis close")
	}
	googleStatus(t, f.post(googlePath, in), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, f.post(noncePath, map[string]string{"device_id": testGoogleDevice}), 503, "SERVICE_UNAVAILABLE")
}

func TestIntegrationGoogleQuotas(t *testing.T) {
	f := newGoogleAPI(t)
	body := map[string]string{"device_id": testGoogleDevice}
	googleStatus(t, f.post(googlePath, body), 422, "VALIDATION_ERROR")
	in := f.input(t, testSubject, "member@gmail.com")
	googleStatus(t, f.post(googlePath, in), 200, "")
	for range 9 {
		googleStatus(t, f.post(noncePath, body), 200, "")
		googleStatus(t, f.post(googlePath, in), 401, "INVALID_GOOGLE_TOKEN")
	}
	for path, input := range map[string]map[string]string{googlePath: in, noncePath: body} {
		w := f.post(path, input)
		googleStatus(t, w, 429, "RATE_LIMITED")
		if w.Header().Get("Retry-After") == "" {
			t.Fatal("missing cooldown")
		}
	}
	for range 9 {
		googleStatus(t, f.post(noncePath, map[string]string{"device_id": uuid.NewString()}), 200, "")
	}
	googleStatus(t, f.post(noncePath, map[string]string{"device_id": uuid.NewString()}), 429, "RATE_LIMITED")
}
