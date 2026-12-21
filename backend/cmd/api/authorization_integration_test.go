package main

import (
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/tokens"
)

// A test-only destination exercises the production middleware without
// publishing an account endpoint or exposing test identity data.
func (f *authFixture) probe(t *testing.T, headers ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "https://api.example.org/protected", nil)
	for _, header := range headers {
		req.Header.Add("Authorization", header)
	}
	return f.requestProtected(t, req)
}

func (f *authFixture) requestProtected(t *testing.T, req *http.Request) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	f.auth.UserAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, ok := identity.FromContext(r.Context())
		if !ok || id.UserID != f.user || id.SessionID == "" || id.DeviceID == "" || id.JTI == "" || id.IssuedAt.IsZero() {
			t.Fatal("missing validated identity")
		}
		w.WriteHeader(http.StatusNoContent)
	})).ServeHTTP(rec, req)
	if _, ok := identity.FromContext(req.Context()); ok {
		t.Fatal("context leaked to caller")
	}
	return rec
}

func TestIntegrationAuthHTTPBearer(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	good := "Bearer " + pair.Access
	if f.probe(t, good).Code != 204 || f.probe(t, "bearer "+pair.Access).Code != 204 {
		t.Fatal("valid bearer denied")
	}
	for _, headers := range [][]string{nil, {"Basic " + rand.Text()}, {"Bearer "}, {"Bearer not-a-jwt"}, {good + "x"}, {"Bearer " + pair.Refresh}} {
		rec := f.probe(t, headers...)
		if rec.Code != 401 || !strings.HasPrefix(rec.Header().Get("WWW-Authenticate"), "Bearer realm=") {
			t.Fatal("missing bearer challenge")
		}
	}
	authFailure(t, f.probe(t, good, good), 400, "INVALID_REQUEST")
	authFailure(t, f.probe(t, good+", "+good), 400, "INVALID_REQUEST")
	req := httptest.NewRequest("GET", "https://api.example.org/protected?access_token="+pair.Access, nil)
	req.Header.Set("Authorization", good)
	authFailure(t, f.requestProtected(t, req), 400, "INVALID_REQUEST")
	req = httptest.NewRequest("GET", "https://api.example.org/protected", nil)
	req.Header.Set("Cookie", "access_token="+pair.Access)
	if f.requestProtected(t, req).Code != 401 {
		t.Fatal("cookie accepted")
	}
	past := &sessionClock{time.Now().Add(-time.Hour)}
	old, err := tokens.Load(f.cfg.Env, past)
	if err != nil {
		t.Fatal(err)
	}
	expired, err := old.Issue(f.user, pair.Session.ID, pair.Session.Device, pair.Deadline)
	if err != nil {
		t.Fatal(err)
	}
	resp := f.probe(t, "Bearer "+expired.Raw())
	authFailure(t, resp, 401, "TOKEN_EXPIRED")
	if !strings.Contains(resp.Header().Get("WWW-Authenticate"), "invalid_token") {
		t.Fatal("no invalid token challenge")
	}
	for _, ids := range [][3]string{
		{uuid.NewString(), pair.Session.ID, pair.Session.Device}, {f.user, uuid.NewString(), pair.Session.Device}, {f.user, pair.Session.ID, uuid.NewString()},
	} {
		bad, err := f.jwt.Issue(ids[0], ids[1], ids[2], pair.Deadline)
		if err != nil {
			t.Fatal(err)
		}
		authFailure(t, f.probe(t, "Bearer "+bad.Raw()), 401, "TOKEN_REVOKED")
	}
}

func TestIntegrationAuthHTTPAuthoritativeState(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	auth := "Bearer " + pair.Access
	if f.probe(t, auth).Code != 204 {
		t.Fatal("valid request denied")
	}
	f.change(t, `UPDATE users SET status='blocked',blocked_at=now()`)
	authFailure(t, f.probe(t, auth), 403, "ACCOUNT_BLOCKED")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 403, "ACCOUNT_BLOCKED")
	f.change(t, `UPDATE users SET status='active',blocked_at=NULL,email_verified=false,email_verified_at=NULL`)
	authFailure(t, f.probe(t, auth), 403, "EMAIL_NOT_VERIFIED")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 403, "EMAIL_NOT_VERIFIED")
	f.change(t, `UPDATE users SET status='deleted',deleted_at=now()`)
	authFailure(t, f.probe(t, auth), 401, "TOKEN_REVOKED")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 401, "INVALID_REFRESH_TOKEN")
}

func TestIntegrationAuthHTTPDeviceAndRevocation(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	auth := "Bearer " + pair.Access
	f.change(t, `UPDATE devices SET is_active=false`)
	authFailure(t, f.probe(t, auth), 401, "TOKEN_REVOKED")
	f.change(t, `UPDATE devices SET is_active=true,revoked_at=now()`)
	authFailure(t, f.probe(t, auth), 401, "TOKEN_REVOKED")
	f.change(t, `WITH u AS (INSERT INTO users(email) VALUES('other@example.org') RETURNING id)
  UPDATE devices SET revoked_at=NULL,user_id=(SELECT id FROM u)`)
	authFailure(t, f.probe(t, auth), 401, "TOKEN_REVOKED")
	f.change(t, `UPDATE devices SET user_id=$1`, f.user)
	if f.probe(t, auth).Code != 204 {
		t.Fatal("restored binding denied")
	}
	f.change(t, `UPDATE user_sessions SET revoked_at=now(),revoked_reason='logout'`)
	authFailure(t, f.probe(t, auth), 401, "TOKEN_REVOKED")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 401, "SESSION_REVOKED")
}

func TestIntegrationAuthHTTPOutages(t *testing.T) {
	for _, dep := range []string{"postgres", "redis"} {
		t.Run(dep, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			if dep == "postgres" {
				f.pool.Close()
				authFailure(t, f.probe(t, "Bearer "+pair.Access), 503, "SERVICE_UNAVAILABLE")
			} else if err := f.client.Close(); err != nil {
				t.Fatal(err)
			}
			authFailure(t, authPost(f.handler, loginPath, f.loginInput()), 503, "SERVICE_UNAVAILABLE")
			authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 503, "SERVICE_UNAVAILABLE")
			for path, code := range map[string]int{"/healthz": 200, "/readyz": 503} {
				rec := httptest.NewRecorder()
				f.handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
				if rec.Code != code {
					t.Fatalf("unexpected %s status %d", path, rec.Code)
				}
			}
		})
	}
}

func TestIntegrationAuthHTTPValidation(t *testing.T) {
	f := newAuthFixture(t)
	for key, value := range map[string]string{"email": "invalid", "password": "", "device_id": uuid.Nil.String(), "platform": "web", "app_version": "v1"} {
		in := f.loginInput()
		in[key] = value
		authFailure(t, authPost(f.handler, loginPath, in), 422, "VALIDATION_ERROR")
	}
	authFailure(t, authPost(f.handler, loginPath, map[string]string{"other": "secret"}), 400, "MALFORMED_JSON")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput("bad")), 422, "VALIDATION_ERROR")
	authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(strings.Repeat("A", 43))), 401, "INVALID_REFRESH_TOKEN")
	authFailure(t, authPost(f.handler, refreshPath, map[string]string{"device_id": uuid.NewString()}), 422, "VALIDATION_ERROR")
	in := f.loginInput()
	delete(in, "app_version")
	delete(in, "platform")
	f.success(t, authPost(f.handler, loginPath, in), true)
}
