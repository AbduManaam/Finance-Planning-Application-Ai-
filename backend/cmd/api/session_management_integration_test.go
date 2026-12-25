package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/clock"
)

const (
	sessionsPath  = "/v1/auth/sessions"
	logoutPath    = "/v1/auth/logout"
	logoutAllPath = "/v1/auth/logout-all"
)

func manage(h http.Handler, method, path, access string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "https://api.example.org"+path, nil)
	req.RemoteAddr = "192.0.2.37:3456"
	if access != "" {
		req.Header.Set("Authorization", "Bearer "+access)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func checkEnded(t *testing.T, r *httptest.ResponseRecorder) {
	t.Helper()
	if r.Code != 204 || r.Body.Len() != 0 || r.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("expected empty no-store response, got %d", r.Code)
	}
}

func (f *authFixture) checkList(t *testing.T, access string, pairs ...authResult) {
	t.Helper()
	r := manage(f.handler, "GET", sessionsPath, access)
	var body struct {
		Sessions []struct {
			ID       string    `json:"id"`
			Device   string    `json:"device_id"`
			Method   string    `json:"auth_method"`
			Platform string    `json:"platform"`
			Version  string    `json:"app_version"`
			Created  time.Time `json:"created_at"`
			Last     time.Time `json:"last_refreshed_at"`
			Expires  time.Time `json:"expires_at"`
			Current  *bool     `json:"is_current"`
		} `json:"sessions"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if r.Code != 200 || r.Header().Get("Cache-Control") != "no-store" || dec.Decode(&body) != nil || len(body.Sessions) != len(pairs) {
		t.Fatalf("invalid session list, status %d", r.Code)
	}
	for i := 0; i < len(body.Sessions) && i < len(pairs); i++ {
		v := body.Sessions[i]
		want := pairs[i]
		if v.ID != want.Session.ID || v.Device != want.Session.Device || v.Method != "password" || v.Platform != "android" || v.Version != "1.2.3-beta" ||
			v.Created.IsZero() || v.Last.Before(v.Created) || !v.Expires.Equal(want.Deadline) || v.Expires.Sub(v.Created) != 15*24*time.Hour ||
			v.Current == nil || *v.Current != (want.Access == access) {
			t.Fatal("incorrect session metadata")
		}
	}
}

func (f *authFixture) checkDenied(t *testing.T, pair authResult, install string) {
	t.Helper()
	authFailure(t, manage(f.handler, "GET", sessionsPath, pair.Access), 401, "TOKEN_REVOKED")
	authFailure(t, authPost(f.handler, refreshPath, map[string]string{"device_id": install, "refresh_token": pair.Refresh}), 401, "SESSION_REVOKED")
}

func (f *authFixture) checkHint(t *testing.T, key string, want bool) {
	t.Helper()
	opts, err := goredis.ParseURL(f.cfg.Redis.URL)
	if err != nil {
		t.Fatal("invalid test Redis")
	}
	c := goredis.NewClient(opts)
	defer func() { _ = c.Close() }()
	ttl, err := c.PTTL(t.Context(), key).Result()
	if err != nil || ttl > 15*time.Minute || want != (ttl > 0) {
		t.Fatal("unexpected denial hint or TTL")
	}
}

func TestIntegrationManageLogout(t *testing.T) {
	f := newAuthFixture(t)
	install := f.install
	first := f.login(t)
	rotated := f.success(t, authPost(f.handler, refreshPath, f.refreshInput(first.Refresh)), false)
	f.install = uuid.NewString()
	second := f.login(t)
	f.checkList(t, first.Access, second, first)
	checkEnded(t, manage(f.handler, "POST", logoutPath, first.Access))
	f.checkDenied(t, first, install)
	f.checkDenied(t, rotated, install)
	f.checkList(t, second.Access, second)
	f.success(t, authPost(f.handler, refreshPath, f.refreshInput(second.Refresh)), false)
	claims, err := f.jwt.Verify(first.Access)
	if err != nil {
		t.Fatal("expected cryptographically valid access token")
	}
	f.checkHint(t, "auth:jti_ban:"+claims.TokenID, true)
	f.checkHint(t, "auth:session_revoked:"+first.Session.ID, true)
	f.checkHint(t, "auth:session_revoked:"+second.Session.ID, false)
	var audit int
	if err = f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM security_audit_logs WHERE event_type='logout' AND outcome='success' AND target_user_id=$1 AND session_id=$2`, f.user, first.Session.ID).Scan(&audit); err != nil || audit != 1 {
		t.Fatal("logout audit missing")
	}
}

func TestIntegrationManageOwnership(t *testing.T) {
	f := newAuthFixture(t)
	first := f.login(t)
	old := f.install
	f.install = uuid.NewString()
	second := f.login(t)
	foreign := uuid.NewString()
	f.change(t, `WITH u AS (INSERT INTO users(email,email_verified,email_verified_at) VALUES('other@example.org',true,now()) RETURNING id),
  c AS (INSERT INTO user_credentials(user_id,password_hash) SELECT u.id,p.password_hash FROM u,user_credentials p WHERE p.user_id=$1 RETURNING user_id),
  d AS (INSERT INTO devices(user_id,device_fingerprint_hash) SELECT user_id,decode(repeat('ab',32),'hex') FROM c RETURNING id,user_id)
  INSERT INTO user_sessions(id,user_id,device_id,auth_method) SELECT $2,user_id,id,'password' FROM d`, f.user, foreign)
	expired := uuid.NewString()
	f.change(t, `INSERT INTO user_sessions(id,user_id,device_id,auth_method,created_at,expires_at)
  VALUES($1,$2,$3,'password',now()-interval '16 days',now()-interval '1 day')`, expired, f.user, first.Session.Device)
	f.checkList(t, second.Access, second, first)
	remove := func(id string) *httptest.ResponseRecorder {
		return manage(f.handler, "DELETE", sessionsPath+"/"+id, second.Access)
	}
	authFailure(t, remove("bad-id"), 422, "VALIDATION_ERROR")
	for _, id := range []string{foreign, expired, uuid.NewString()} {
		authFailure(t, remove(id), 404, "SESSION_NOT_FOUND")
	}
	checkEnded(t, remove(strings.ToUpper(first.Session.ID)))
	authFailure(t, remove(first.Session.ID), 404, "SESSION_NOT_FOUND")
	f.checkDenied(t, first, old)
	f.checkList(t, second.Access, second)
	claims, err := f.jwt.Verify(second.Access)
	if err != nil {
		t.Fatal("invalid caller")
	}
	f.checkHint(t, "auth:jti_ban:"+claims.TokenID, false)
	f.checkHint(t, "auth:session_revoked:"+first.Session.ID, true)
	checkEnded(t, remove(second.Session.ID))
	f.checkDenied(t, second, f.install)
	var untouched bool
	if err = f.pool.Pool().QueryRow(t.Context(), `SELECT revoked_at IS NULL FROM user_sessions WHERE id=$1`, foreign).Scan(&untouched); err != nil || !untouched {
		t.Fatal("foreign session changed")
	}
	for _, s := range []string{foreign, first.Session.ID, first.Access, second.Refresh, f.install, f.email, f.pass} {
		if strings.Contains(f.logs.String(), s) {
			t.Fatal("sensitive request logged")
		}
	}
}

func TestIntegrationManageLogoutAll(t *testing.T) {
	f := newAuthFixture(t)
	first := f.login(t)
	old := f.install
	f.install = uuid.NewString()
	second := f.login(t)
	checkEnded(t, manage(f.handler, "POST", logoutAllPath, second.Access))
	f.checkDenied(t, first, old)
	f.checkDenied(t, second, f.install)
	f.checkHint(t, "auth:revoked_before:"+f.user, true)
	fresh := f.login(t)
	f.checkList(t, fresh.Access, fresh)
}

func TestIntegrationManageRollback(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	f.change(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT stop_revocation CHECK(event_type NOT IN ('logout','logout_all','session_revoked'))`)
	for _, tc := range []struct{ method, path string }{{"POST", logoutPath}, {"POST", logoutAllPath}, {"DELETE", sessionsPath + "/" + pair.Session.ID}} {
		authFailure(t, manage(f.handler, tc.method, tc.path, pair.Access), 500, "INTERNAL_ERROR")
		f.checkList(t, pair.Access, pair)
	}
	f.checkHint(t, "auth:session_revoked:"+pair.Session.ID, false)
	f.checkHint(t, "auth:revoked_before:"+f.user, false)
	f.success(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), false)
}

func TestIntegrationManageRefreshRace(t *testing.T) {
	f := newAuthFixture(t)
	other := f.server(t)
	pair := f.login(t)
	start := make(chan struct{})
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { <-start; done <- authPost(other, refreshPath, f.refreshInput(pair.Refresh)) }()
	close(start)
	revoke := manage(f.handler, "POST", logoutPath, pair.Access)
	refresh := <-done
	checkEnded(t, revoke)
	if refresh.Code == 200 {
		next := f.success(t, refresh, false)
		f.checkDenied(t, next, f.install)
	} else {
		authFailure(t, refresh, 401, "SESSION_REVOKED")
	}
	f.checkDenied(t, pair, f.install)
}

func TestIntegrationManageLimits(t *testing.T) {
	f := newAuthFixture(t)
	f.cfg.Security.APIRequestsPerMinute = 200
	first, second := f.server(t), f.server(t)
	f.handler = first
	pair := f.login(t)
	for i := range 60 {
		if r := manage([]http.Handler{first, second}[i%2], "GET", sessionsPath, pair.Access); r.Code != 200 {
			t.Fatalf("request %d failed with %d", i, r.Code)
		}
	}
	authFailure(t, manage(second, "POST", logoutAllPath, pair.Access), 429, "RATE_LIMITED")
	f.success(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), false)
}

func TestIntegrationManageHintFailure(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	// Admission still uses live Redis. Only the post-commit hint writer is offline.
	clk := clock.System{}
	reg := f.registration(t)
	sessions, err := identity.NewSessionService(reg.Store, f.jwt, clk, nil, f.log, f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	deps := identity.Dependencies{Clock: clk, Registration: reg, Sessions: sessions, AccessTokens: f.jwt, RequireHTTPS: true}
	key, err := config.LoadRateLimitKey(f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	if err = configureAuthentication(&deps, f.cfg, f.client, key, f.log); err != nil {
		t.Fatal(err)
	}
	module, err := identity.NewModule(deps)
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Route("/v1", module.MountRoutes)
	checkEnded(t, manage(r, "POST", logoutPath, pair.Access))
	f.checkHint(t, "auth:session_revoked:"+pair.Session.ID, false)
	f.checkDenied(t, pair, f.install)
	if !strings.Contains(f.logs.String(), "revocation_cache_write_failed") {
		t.Fatal("missing redacted hint warning")
	}
}

func TestIntegrationManageOutages(t *testing.T) {
	for _, dep := range []string{"postgres", "redis"} {
		t.Run(dep, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			for path, method := range map[string]string{sessionsPath: "GET", logoutPath: "POST", logoutAllPath: "POST", sessionsPath + "/" + pair.Session.ID: "DELETE"} {
				authFailure(t, manage(f.handler, method, path, ""), 401, httpapi.ErrUnauthorized.Error())
			}
			if dep == "postgres" {
				f.pool.Close()
			} else if err := f.client.Close(); err != nil {
				t.Fatal(err)
			}
			authFailure(t, manage(f.handler, "GET", sessionsPath, pair.Access), 503, "SERVICE_UNAVAILABLE")
			authFailure(t, manage(f.handler, "POST", logoutPath, pair.Access), 503, "SERVICE_UNAVAILABLE")
			if dep == "redis" && f.probe(t, "Bearer "+pair.Access).Code != 204 {
				t.Fatal("failed admission mutated session")
			}
		})
	}
}
