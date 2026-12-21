package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/tokens"
)

const (
	loginPath   = "/v1/auth/login"
	refreshPath = "/v1/auth/refresh"
)

type authFixture struct {
	*registerFixture
	handler                    http.Handler
	jwt                        *tokens.Service
	auth                       *identity.Module
	user, install, email, pass string
}

// Seed an existing account in the disposable schema. Registration itself
// always creates unverified accounts. Both APIs run the real checks.
func newAuthFixture(t *testing.T) *authFixture {
	t.Helper()
	f := newRegisterFixture(t)
	x := &authFixture{registerFixture: f, install: uuid.NewString(), email: "example@example.org", pass: rand.Text() + "🔐 "}
	digest, err := password.Hash(t.Context(), []byte(x.pass))
	if err != nil {
		t.Fatal(err)
	}
	phc, err := digest.PHC()
	if err != nil {
		t.Fatal(err)
	}
	err = f.pool.Pool().QueryRow(t.Context(), `WITH u AS (
  INSERT INTO users(email,email_verified,email_verified_at) VALUES ($1,true,now()) RETURNING id)
  INSERT INTO user_credentials(user_id,password_hash) SELECT id,$2 FROM u RETURNING user_id`, x.email, phc).Scan(&x.user)
	if err != nil {
		t.Fatal("failed to seed account")
	}
	x.handler = f.server(t)
	clk := clock.System{}
	x.jwt, err = tokens.Load(f.cfg.Env, clk)
	if err != nil {
		t.Fatal(err)
	}
	sessions, err := identity.NewSessionService(f.registration(t).Store, x.jwt, clk, f.client, f.log, f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	x.auth, err = identity.NewModule(identity.Dependencies{Clock: clk, AccessTokens: x.jwt, Sessions: sessions, RequireHTTPS: true})
	if err != nil {
		t.Fatal(err)
	}
	return x
}

func (f *authFixture) change(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.pool.Pool().Exec(t.Context(), query, args...); err != nil {
		t.Fatal("account fixture update failed")
	}
}

func (f *authFixture) loginInput() map[string]string {
	return map[string]string{"email": f.email, "password": f.pass, "device_id": f.install, "app_version": "1.2.3-beta", "platform": "android"}
}

func (f *authFixture) refreshInput(raw string) map[string]string {
	return map[string]string{"device_id": f.install, "refresh_token": raw}
}

func authPost(h http.Handler, path string, input map[string]string) *httptest.ResponseRecorder {
	data, err := json.Marshal(input)
	if err != nil {
		panic("invalid test input")
	}
	req := httptest.NewRequest(http.MethodPost, "https://api.example.org"+path, bytes.NewReader(data))
	req.RemoteAddr = "192.0.2.37:3456"
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func authFailure(t *testing.T, r *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var v struct {
		Error struct {
			Code string
			ID   string `json:"request_id"`
		}
	}
	if err := json.Unmarshal(r.Body.Bytes(), &v); err != nil || r.Code != status || v.Error.Code != code ||
		v.Error.ID == "" || (r.Header().Get("X-Request-ID") != v.Error.ID) || strings.Contains(r.Body.String(), `"access_token"`) {
		t.Fatalf("expected %d %s, got HTTP %d or invalid error envelope", status, code, r.Code)
	}
	if status == 429 {
		n, err := strconv.Atoi(r.Header().Get("Retry-After"))
		if err != nil || n < 1 {
			t.Fatal("invalid retry delay")
		}
	}
}

type authResult struct {
	Access    string    `json:"access_token"`
	Refresh   string    `json:"refresh_token"`
	Type      string    `json:"token_type"`
	Seconds   int       `json:"access_expires_in"`
	AccessEnd time.Time `json:"access_expires_at"`
	Deadline  time.Time `json:"refresh_expires_at"`
	SID       string    `json:"session_id"`
	Session   *struct {
		ID       string    `json:"id"`
		Device   string    `json:"device_id"`
		Method   string    `json:"auth_method"`
		Deadline time.Time `json:"expires_at"`
	} `json:"session"`
	User *struct {
		ID       string    `json:"id"`
		Email    string    `json:"email"`
		Verified bool      `json:"email_verified"`
		Locale   string    `json:"preferred_locale"`
		Created  time.Time `json:"created_at"`
		Methods  struct {
			Password bool  `json:"password"`
			Google   *bool `json:"google_linked"`
		} `json:"auth_methods"`
	} `json:"user"`
}

func (f *authFixture) success(t *testing.T, r *httptest.ResponseRecorder, login bool) authResult {
	t.Helper()
	var v authResult
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if r.Code != 200 || r.Header().Get("Cache-Control") != "no-store" || r.Header().Get("Pragma") != "no-cache" ||
		r.Header().Get("Content-Type") != "application/json" || r.Header().Get("Set-Cookie") != "" || d.Decode(&v) != nil {
		t.Fatalf("invalid token response, status %d", r.Code)
	}
	c, err := f.jwt.Verify(v.Access)
	if err != nil || c.UserID != f.user || v.Type != "Bearer" || len(v.Refresh) != 43 || v.Seconds < 1 || v.Seconds > 900 ||
		!c.ExpiresAt.Equal(v.AccessEnd) || v.AccessEnd.After(v.Deadline) || v.Deadline.After(time.Now().Add(15*24*time.Hour)) {
		t.Fatal("invalid token bundle")
	}
	if login {
		if v.SID != "" || v.User == nil || v.Session == nil || v.Session.ID != c.SessionID || v.Session.Device != c.DeviceID ||
			v.Session.Method != "password" || !v.Deadline.Equal(v.Session.Deadline) || v.User.Email != f.email || !v.User.Verified ||
			v.User.ID != f.user || v.User.Locale != "en" || !v.User.Methods.Password || v.User.Methods.Google == nil || *v.User.Methods.Google || v.User.Created.IsZero() {
			t.Fatal("invalid login schema")
		}
	} else if v.SID != c.SessionID || v.User != nil || v.Session != nil {
		t.Fatal("invalid refresh schema")
	}
	return v
}

func (f *authFixture) login(t *testing.T) authResult {
	t.Helper()
	return f.success(t, authPost(f.handler, loginPath, f.loginInput()), true)
}

func TestIntegrationAuthHTTPFlow(t *testing.T) {
	f := newAuthFixture(t)
	input := f.loginInput()
	input["email"] = " Example@EXAMPLE.org "
	first := f.success(t, authPost(f.handler, loginPath, input), true)
	var version string
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT app_version FROM devices WHERE id=$1`, first.Session.Device).Scan(&version); err != nil || version != input["app_version"] {
		t.Fatal("device metadata not bound")
	}
	wrong := f.refreshInput(first.Refresh)
	wrong["device_id"] = uuid.NewString()
	authFailure(t, authPost(f.handler, refreshPath, wrong), 401, "INVALID_REFRESH_TOKEN")
	next := f.success(t, authPost(f.handler, refreshPath, f.refreshInput(first.Refresh)), false)
	if first.Session.ID != next.SID || !first.Deadline.Equal(next.Deadline) || next.Refresh == first.Refresh || next.Access == first.Access {
		t.Fatal("rotation changed deadline or reused credential")
	}
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(first.Refresh)), 401, "TOKEN_REUSE_DETECTED")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(next.Refresh)), 401, "SESSION_REVOKED")
	if _, err := f.jwt.Verify(next.Access); err != nil {
		t.Fatal("expected cryptographically valid token")
	}
	authFailure(t, f.probe(t, "Bearer "+next.Access), 401, "TOKEN_REVOKED")
	for _, value := range []string{first.Access, first.Refresh, next.Access, next.Refresh, f.pass, f.email, f.install, f.user, first.Session.ID,
		os.Getenv("PAYPLAN_DEVICE_HMAC_KEY"), os.Getenv("PAYPLAN_JWT_PRIVATE_KEY"), "$argon2id$"} {
		if strings.Contains(f.logs.String(), value) {
			t.Fatal("credential or personal data logged")
		}
	}
}

func TestIntegrationAuthHTTPLoginDenials(t *testing.T) {
	f := newAuthFixture(t)
	in := f.loginInput()
	in["password"] = rand.Text()
	authFailure(t, authPost(f.handler, loginPath, in), 401, "INVALID_CREDENTIALS")
	in["email"] = "absent@example.org"
	authFailure(t, authPost(f.handler, loginPath, in), 401, "INVALID_CREDENTIALS")
	checkAccepted(t, postRegistration(f.handler, "198.51.100.1", "pending@example.org", f.pass, "en"))
	in["email"], in["password"] = "pending@example.org", f.pass
	authFailure(t, authPost(f.handler, loginPath, in), 403, "EMAIL_NOT_VERIFIED")
	f.change(t, `UPDATE users SET status='blocked',blocked_at=now() WHERE id=$1`, f.user)
	authFailure(t, authPost(f.handler, loginPath, f.loginInput()), 403, "ACCOUNT_BLOCKED")
	f.change(t, `UPDATE users SET status='deleted',deleted_at=now() WHERE id=$1`, f.user)
	authFailure(t, authPost(f.handler, loginPath, f.loginInput()), 401, "INVALID_CREDENTIALS")
	var issued bool
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT EXISTS(SELECT FROM user_sessions)`).Scan(&issued); err != nil || issued {
		t.Fatal("issued session for denied login")
	}
}

func TestIntegrationAuthHTTPConcurrentReplay(t *testing.T) {
	f := newAuthFixture(t)
	first := f.login(t)
	other := f.server(t)
	start := make(chan struct{})
	results := make(chan *httptest.ResponseRecorder, 2)
	for _, h := range []http.Handler{f.handler, other} {
		go func() { <-start; results <- authPost(h, refreshPath, f.refreshInput(first.Refresh)) }()
	}
	close(start)
	winner, denied := <-results, <-results
	if winner.Code != 200 {
		winner, denied = denied, winner
	}
	next := f.success(t, winner, false)
	authFailure(t, denied, 401, "TOKEN_REUSE_DETECTED")
	authFailure(t, f.probe(t, "Bearer "+next.Access), 401, "TOKEN_REVOKED")
}

func TestIntegrationAuthHTTPDeviceConfiguration(t *testing.T) {
	f := newRegisterFixture(t)
	for _, value := range []string{"", "malformed", os.Getenv("PAYPLAN_RATE_LIMIT_KEY")} {
		t.Setenv("PAYPLAN_DEVICE_HMAC_KEY", value)
		srv, err := buildServer(f.cfg, f.pool, f.mig, f.client, f.log)
		if srv != nil || !errors.Is(err, identity.ErrDeviceKey) {
			t.Fatal("unsafe production device key accepted")
		}
	}
}
