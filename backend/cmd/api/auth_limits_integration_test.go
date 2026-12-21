package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/redis"
)

func TestIntegrationAuthHTTPTransport(t *testing.T) {
	f := newAuthFixture(t)
	f.cfg.Security.TrustProxyHeaders = true
	f.cfg.Security.TrustedProxies = []netip.Prefix{netip.MustParsePrefix("198.51.100.0/24")}
	h := f.server(t)
	for _, path := range []string{loginPath, refreshPath} {
		for _, tc := range []struct {
			peer  string
			proto []string
			code  int
		}{
			{"192.0.2.1", []string{"https"}, 400},
			{"198.51.100.2", []string{"http"}, 400},
			{"198.51.100.2", []string{"https", "https"}, 400},
			{"198.51.100.2", []string{"https"}, 422},
		} {
			req := httptest.NewRequest(http.MethodPost, path, strings.NewReader("{}"))
			req.Header.Set("Content-Type", "application/json")
			req.RemoteAddr = tc.peer + ":9999"
			for _, value := range tc.proto {
				req.Header.Add("X-Forwarded-Proto", value)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.code {
				t.Fatalf("unexpected ingress decision %d", rec.Code)
			}
		}
	}
}

func TestIntegrationAuthHTTPQuotas(t *testing.T) {
	f := newAuthFixture(t)
	f.cfg.Security.APIRequestsPerMinute = 200
	first, second := f.server(t), f.server(t)
	pair := f.success(t, authPost(first, loginPath, f.loginInput()), true)
	// Admit two further login attempts without spending time on extra hashes.
	key, err := config.LoadRateLimitKey(f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	quota, err := redis.NewRateLimiter(f.client, f.cfg, redis.RateLimitPolicy{
		Name: "login", Scope: redis.LimitEmail, Limit: 8, Window: 15 * time.Minute, CooldownAfter: 3,
	}, key, f.log)
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if d, err := quota.Allow(t.Context(), f.email); err != nil || !d.Allowed {
			t.Fatal("failed to prepare shared cooldown")
		}
	}
	authFailure(t, authPost(second, loginPath, f.loginInput()), 429, "RATE_LIMITED")
	bad := f.refreshInput(pair.Refresh)
	bad["device_id"] = uuid.NewString()
	// A known credential cannot evade the session quota by varying the device.
	for i := range 30 {
		h := []http.Handler{first, second}[i%2]
		authFailure(t, authPost(h, refreshPath, bad), 401, "INVALID_REFRESH_TOKEN")
	}
	authFailure(t, authPost(second, refreshPath, f.refreshInput(pair.Refresh)), 429, "RATE_LIMITED")
	unknown := f.refreshInput(strings.Repeat("A", 43))
	for range 29 {
		authFailure(t, authPost(first, refreshPath, unknown), 401, "INVALID_REFRESH_TOKEN")
	}
	authFailure(t, authPost(second, refreshPath, unknown), 429, "RATE_LIMITED")
	var consumed bool
	if err = f.pool.Pool().QueryRow(t.Context(), `SELECT rotated_at IS NOT NULL FROM refresh_tokens WHERE session_id=$1`, pair.Session.ID).Scan(&consumed); err != nil || consumed {
		t.Fatal("denied refresh consumed credential")
	}
}

func TestIntegrationAuthHTTPExpiredFamily(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	b := make([]byte, 32)
	rand.Read(b)
	raw := base64.RawURLEncoding.EncodeToString(b)
	digest := sha256.Sum256([]byte(raw))
	f.change(t, `WITH s AS (INSERT INTO user_sessions (user_id,device_id,auth_method,created_at,expires_at)
 VALUES ($1,$2,'password',now()-interval '16 days',now()-interval '1 day') RETURNING id,created_at,expires_at)
 INSERT INTO refresh_tokens (session_id,token_hash,created_at,expires_at) SELECT id,$3,created_at,expires_at FROM s`, f.user, pair.Session.Device, digest[:])
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(raw)), 401, "SESSION_EXPIRED")
}

func TestIntegrationAuthHTTPFailedPersistence(t *testing.T) {
	f := newAuthFixture(t)
	f.change(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT stop_session CHECK (event_type<>'session_created')`)
	denied := authPost(f.handler, loginPath, f.loginInput())
	authFailure(t, denied, 500, "INTERNAL_ERROR")
	if strings.Contains(denied.Body.String(), f.email) || strings.Contains(denied.Body.String(), "stop_session") || strings.Contains(denied.Body.String(), f.pass) {
		t.Fatal("failed login leaked data")
	}
	var persisted bool
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT EXISTS(SELECT FROM user_sessions) OR EXISTS(SELECT FROM refresh_tokens)`).Scan(&persisted); err != nil || persisted {
		t.Fatal("partial session persisted")
	}
}
