package admin

import (
	"context"
	"crypto/rand"
	"encoding/base32"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/migrations"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pquerna/otp/totp"
)

const origin = "https://admin.example.test"

type quota bool

func (q quota) Allow(context.Context, string) (redis.RateDecision, error) {
	return redis.RateDecision{Allowed: bool(q)}, nil
}

func TestDefaultDeny(t *testing.T) {
	for _, role := range []string{"super_admin", "support", "content", "user", ""} {
		if permitted(role, "unknown") || permitted(role, "audit.read") != (role == "super_admin") {
			t.Fatal(role)
		}
	}
	for _, key := range []string{"PAYPLAN_ADMIN_KEY", "PAYPLAN_ADMIN_ORIGIN", "PAYPLAN_ADMIN_CIDRS"} {
		t.Setenv(key, "")
	}
	if m, err := Load(nil); m != nil || err != nil {
		t.Fatal("unexpected activation")
	}
	t.Setenv("PAYPLAN_ADMIN_ORIGIN", origin)
	if _, err := Load(nil); err == nil {
		t.Fatal("partial config")
	}
	key := make([]byte, 32)
	rand.Read(key)
	for _, cidr := range []string{"", "0.0.0.0/0", "::/0", "bad"} {
		if _, err := newModule(&pgxpool.Pool{}, origin, cidr, base64.StdEncoding.EncodeToString(key)); err == nil {
			t.Fatal(cidr)
		}
	}
	if _, err := newModule(&pgxpool.Pool{}, origin, "127.0.0.1/32", ""); err == nil {
		t.Fatal("empty key")
	}
}

func database(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("PAYPLAN_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable PostgreSQL")
	}
	ctx := t.Context()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(root.Close)
	name := "a01_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = root.Exec(context.Background(), "DROP SCHEMA "+name+" CASCADE") })
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal("invalid test URL")
	}
	q := u.Query()
	q.Set("search_path", name)
	u.RawQuery = q.Encode()
	pool, err := postgres.Open(ctx, config.PostgresConfig{URL: u.String(), MaxConns: 5, ConnectTimeout: 5 * time.Second}, false)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = mig.Up(ctx); err != nil {
		t.Fatal(err)
	}
	return pool.Pool()
}

func TestAdminLifecycle(t *testing.T) {
	db := database(t)
	ctx := t.Context()
	key := make([]byte, 32)
	rand.Read(key)
	m, err := newModule(db, origin, "192.0.2.0/24", base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	if m.ValidateProxies([]netip.Prefix{netip.MustParsePrefix("192.0.2.1/32")}) == nil {
		t.Fatal("proxy cannot be allowed as a client")
	}
	now := time.Unix(1800000000, 0)
	m.now = func() time.Time { return now }
	deps := httpapi.Dependencies{Admin: m, AdminLimiter: quota(true)}
	router := httpapi.NewRouter(deps)
	call := func(path, body string, c *http.Cookie, alter func(*http.Request)) *httptest.ResponseRecorder {
		method := "GET"
		if body != "" {
			method = "POST"
		}
		req := httptest.NewRequest(method, origin+"/admin/v1/"+path, strings.NewReader(body))
		req.RemoteAddr = "192.0.2.10:9021"
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-PayPlan-Admin", "1")
		if c != nil {
			req.AddCookie(c)
		}
		if alter != nil {
			alter(req)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	expect := func(r *httptest.ResponseRecorder, want int) {
		t.Helper()
		if r.Code != want {
			t.Fatalf("status %d expected %d", r.Code, want)
		}
	}
	exec := func(sql string) {
		t.Helper()
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	for _, change := range []func(*http.Request){
		func(r *http.Request) { r.TLS = nil },
		func(r *http.Request) { r.Host = "other.example.test" },
		func(r *http.Request) { r.Header.Del("X-PayPlan-Admin") },
		func(r *http.Request) { r.Header.Set("Origin", "https://untrusted.example.test") },
		func(r *http.Request) {
			r.RemoteAddr = "198.51.100.1:443"
			r.Header.Set("X-Forwarded-For", "192.0.2.10")
		},
	} {
		expect(call("login", "{}", nil, change), 403)
	}
	expect(call("session", "", nil, func(r *http.Request) { r.Header.Set("Authorization", "Bearer mobile") }), 401)
	expect(call("users/123/transactions", "", nil, nil), 404)
	deps.AdminLimiter = quota(false)
	router = httpapi.NewRouter(deps)
	expect(call("login", "{}", nil, nil), 429)
	deps.AdminLimiter = quota(true)
	router = httpapi.NewRouter(deps)
	secret := make([]byte, 20)
	rand.Read(secret)
	e := Enrollment{Email: "op@example.test", Role: "super_admin", Password: rand.Text(), Secret: base32.StdEncoding.EncodeToString(secret)}
	code := func() string {
		v, err := totp.GenerateCode(e.Secret, now)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	e.Code = code()
	if err = m.Provision(ctx, e); err != nil {
		t.Fatal(err)
	}
	cfg := db.Config()
	cfg.ConnConfig.RuntimeParams["role"] = "payplan_api_role"
	runtimeDB, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(runtimeDB.Close)
	m.db = runtimeDB
	if _, err = runtimeDB.Exec(ctx, "UPDATE admin_accounts SET role='support'"); err == nil {
		t.Fatal("runtime can change roles")
	}
	login := func(pass, otp string) string {
		t.Helper()
		b, err := json.Marshal(map[string]string{"email": e.Email, "password": pass, "code": otp})
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	expect(call("login", login(e.Password, e.Code), nil, nil), 401)
	expect(call("login", strings.Replace(login(e.Password, e.Code), e.Email, "unknown@example.test", 1), nil, nil), 401)
	now = now.Add(90 * time.Second)
	expect(call("login", login("wrong", code()), nil, nil), 401)
	expect(call("login", login(e.Password, e.Code), nil, nil), 401)
	expect(call("login", "{}", nil, nil), 422)
	body := login(e.Password, code())
	// Concurrent requests with one code must yield exactly one session.
	responses := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { responses <- call("login", body, nil, nil) }()
	}
	a, b := <-responses, <-responses
	if a.Code != 200 {
		a, b = b, a
	}
	expect(a, 200)
	expect(b, 401)
	cookie := a.Result().Cookies()[0]
	if !cookie.Secure || !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || cookie.MaxAge != 1800 || cookie.Path != "/" || cookie.Domain != "" {
		t.Fatal("cookie protections")
	}
	expect(call("session", "", cookie, nil), 200)
	events := call("audit", "", cookie, nil)
	expect(events, 200)
	for _, value := range []string{e.Email, e.Password, e.Secret, cookie.Value, "192.0.2.10", "password", "token_hash"} {
		if strings.Contains(events.Body.String(), value) {
			t.Fatal("audit leaked private information")
		}
	}
	if !strings.Contains(events.Body.String(), "denied") {
		t.Fatal("missing denial")
	}
	for _, sql := range []string{"DELETE FROM admin_audit", "UPDATE admin_audit SET outcome='denied'", "TRUNCATE admin_audit"} {
		if _, err = db.Exec(ctx, sql); err == nil {
			t.Fatal("audit mutable")
		}
	}
	testOperations(t, db, m, cookie, call)
	testDirectory(t, exec, func(body string, status int) string {
		rec := call("directory", body, cookie, nil)
		expect(rec, status)
		return rec.Body.String()
	})
	if body := call("audit", "", cookie, nil).Body.String(); !strings.Contains(body, "directory") || strings.Contains(body, "@example.test") {
		t.Fatal("directory audit projection")
	}
	exec("UPDATE admin_accounts SET enabled=false")
	expect(call("session", "", cookie, nil), 401)
	exec("UPDATE admin_accounts SET enabled=true")
	expect(call("session", "", cookie, nil), 401)
	now = now.Add(90 * time.Second)
	relogin := call("login", login(e.Password, code()), nil, nil)
	expect(relogin, 200)
	cookie = relogin.Result().Cookies()[0]
	exec("UPDATE admin_accounts SET role='support'")
	expect(call("session", "", cookie, nil), 401)
	signIn := func() *http.Cookie {
		now = now.Add(90 * time.Second)
		r := call("login", login(e.Password, code()), nil, nil)
		expect(r, 200)
		return r.Result().Cookies()[0]
	}
	cookie = signIn()
	expect(call("audit", "", cookie, nil), 403)
	expect(call("block", "{}", cookie, nil), 403)
	expect(call("directory", "{}", cookie, nil), 200)
	expect(call("tickets", "", cookie, nil), 200)
	expect(call("logout", "{}", cookie, nil), 204)
	expect(call("session", "", cookie, nil), 401)
	exec("UPDATE admin_accounts SET role='content'")
	cookie = signIn()
	expect(call("audit", "", cookie, nil), 403)
	expect(call("directory", "{}", cookie, nil), 403)
	expect(call("lookup", "{}", cookie, nil), 403)
	expect(call("content", "", cookie, nil), 200)
	exec("UPDATE admin_sessions SET expires_at=now()-interval '1 second'")
	expect(call("session", "", cookie, nil), 401)
	exec("ALTER TABLE admin_audit ADD CONSTRAINT test_stop CHECK(action <> 'login') NOT VALID")
	now = now.Add(90 * time.Second)
	blocked := call("login", login(e.Password, code()), nil, nil)
	expect(blocked, 503)
	if len(blocked.Result().Cookies()) != 0 {
		t.Fatal("session issued without audit")
	}
	exec("ALTER TABLE admin_audit DROP CONSTRAINT test_stop")
	expect(call("login", login(e.Password, code()), nil, nil), 200)
	for range 5 {
		expect(call("login", login("wrong", code()), nil, nil), 401)
	}
	now = now.Add(90 * time.Second)
	expect(call("login", login(e.Password, code()), nil, nil), 401)
	var locked bool
	if err = db.QueryRow(ctx, "SELECT locked_until > now() FROM admin_accounts").Scan(&locked); err != nil || !locked {
		t.Fatal("lockout missing")
	}
}
