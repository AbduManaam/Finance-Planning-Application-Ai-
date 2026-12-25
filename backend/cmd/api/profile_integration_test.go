package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/httpapi"
)

const profilePath = "/v1/account/profile"

func profileRequest(h http.Handler, method, access, body, media string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "https://api.example.org"+profilePath, strings.NewReader(body))
	req.RemoteAddr = "192.0.2.37:3456"
	if access != "" {
		req.Header.Set("Authorization", "Bearer "+access)
	}
	if media != "" {
		req.Header.Set("Content-Type", media)
	}
	r := httptest.NewRecorder()
	h.ServeHTTP(r, req)
	return r
}

func patchLocale(h http.Handler, access, locale string) *httptest.ResponseRecorder {
	return profileRequest(h, "PATCH", access, `{"preferred_locale":"`+locale+`"}`, "application/json")
}

func checkProfile(t *testing.T, r *httptest.ResponseRecorder, pair authResult, locale string, linked bool) {
	t.Helper()
	var result authResult
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if r.Code != 200 || r.Header().Get("Content-Type") != "application/json" || r.Header().Get("Cache-Control") != "no-store" ||
		r.Header().Get("Pragma") != "no-cache" || r.Header().Get("Set-Cookie") != "" || d.Decode(&result.User) != nil || result.User == nil {
		t.Fatalf("profile schema or headers failed, status %d", r.Code)
	}
	p := result.User
	if p.ID != pair.User.ID || p.Email != pair.User.Email || !p.Verified || p.Locale != locale || !p.Created.Equal(pair.User.Created) ||
		!p.Methods.Password || p.Methods.Google == nil || *p.Methods.Google != linked {
		t.Fatal("incorrect profile metadata")
	}
}

func TestIntegrationProfileLifecycle(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	checkProfile(t, manage(f.handler, "GET", profilePath, pair.Access), pair, "en", false)
	subject := uuid.NewString()
	f.change(t, `INSERT INTO oauth_identities(user_id,provider,provider_subject,provider_email_verified)
 VALUES ($1,'google',$2,true)`, f.user, subject)
	for _, lang := range []string{"ml", "hi", "en"} {
		checkProfile(t, patchLocale(f.handler, pair.Access, lang), pair, lang, true)
		checkProfile(t, manage(f.handler, "GET", profilePath, pair.Access), pair, lang, true)
	}
	var audits int
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM security_audit_logs
 WHERE event_type='profile_updated' AND outcome='success' AND target_user_id=$1 AND metadata='{}'`, f.user).Scan(&audits); err != nil || audits != 3 {
		t.Fatal("unexpected audit data")
	}
	f.checkList(t, pair.Access, pair)
	next := f.success(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), false)
	if next.SID != pair.Session.ID || !next.Deadline.Equal(pair.Deadline) {
		t.Fatal("profile change affected session")
	}
	checkProfile(t, manage(f.handler, "GET", profilePath, next.Access), pair, "en", true)
	for _, secret := range []string{f.email, f.user, f.pass, pair.Access, pair.Refresh, subject, "argon2id", "preferred_locale"} {
		if strings.Contains(f.logs.String(), secret) {
			t.Fatal("profile data in request logs")
		}
	}
}

func TestIntegrationProfileValidation(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	for _, body := range []string{`{}`, `{"preferred_locale":"fr"}`, `{"preferred_locale":"ML"}`, `{"preferred_locale":" en"}`, `{"preferred_locale":""}`} {
		authFailure(t, profileRequest(f.handler, "PATCH", pair.Access, body, "application/json"), 422, "VALIDATION_ERROR")
	}
	for _, body := range []string{"", `{`, `[]`, `{"preferred_locale":true}`, `{"preferred_locale":null}`, `{"PREFERRED_LOCALE":"ml"}`,
		`{"preferred_locale":"hi","preferred_locale":"ml"}`, `{"preferred_locale":"hi"}{}`} {
		authFailure(t, profileRequest(f.handler, "PATCH", pair.Access, body, "application/json"), 400, "MALFORMED_JSON")
	}
	secret := uuid.NewString()
	for _, field := range []string{"email", "email_verified", "email_verified_at", "status", "role", "roles", "user_id", "id", "created_at", "auth_methods", "provider_subject", "password", "password_hash", "refresh_token", "balance", "unknown"} {
		body := `{"preferred_locale":"ml","` + field + `":"` + secret + `"}`
		r := profileRequest(f.handler, "PATCH", pair.Access, body, "application/json")
		authFailure(t, r, 400, "MALFORMED_JSON")
		if strings.Contains(r.Body.String(), secret) {
			t.Fatal("reflected prohibited value")
		}
	}
	if strings.Contains(f.logs.String(), secret) {
		t.Fatal("logged prohibited value")
	}
	authFailure(t, profileRequest(f.handler, "PATCH", pair.Access, "{}", "text/plain"), 415, "UNSUPPORTED_MEDIA_TYPE")
	authFailure(t, profileRequest(f.handler, "PATCH", pair.Access, strings.Repeat(" ", 1<<20)+"{}", "application/json"), 413, "PAYLOAD_TOO_LARGE")
	checkProfile(t, manage(f.handler, "GET", profilePath, pair.Access), pair, "en", false)
}

func TestIntegrationProfileOwnership(t *testing.T) {
	f := newAuthFixture(t)
	first := f.login(t)
	f.email = "second@example.org"
	var other string
	err := f.pool.Pool().QueryRow(t.Context(), `WITH u AS (INSERT INTO users(email,email_verified,email_verified_at) VALUES($1,true,now()) RETURNING id)
 INSERT INTO user_credentials(user_id,password_hash) SELECT u.id,p.password_hash FROM u,user_credentials p WHERE p.user_id=$2 RETURNING user_id`, f.email, f.user).Scan(&other)
	if err != nil {
		t.Fatal("second account setup failed")
	}
	f.user = other
	second := f.login(t)
	checkProfile(t, manage(f.handler, "GET", profilePath+"?user_id="+other, first.Access), first, "en", false)
	authFailure(t, profileRequest(f.handler, "PATCH", first.Access, `{"user_id":"`+other+`","preferred_locale":"ml"}`, "application/json"), 400, "MALFORMED_JSON")
	checkProfile(t, patchLocale(f.handler, first.Access, "hi"), first, "hi", false)
	checkProfile(t, manage(f.handler, "GET", profilePath, second.Access), second, "en", false)
	checkEnded(t, manage(f.handler, "POST", logoutPath, first.Access))
	for _, method := range []string{"GET", "PATCH"} {
		authFailure(t, manage(f.handler, method, profilePath, ""), 401, httpapi.ErrUnauthorized.Error())
		authFailure(t, manage(f.handler, method, profilePath, first.Access), 401, "TOKEN_REVOKED")
	}
	checkProfile(t, patchLocale(f.handler, second.Access, "ml"), second, "ml", false)
}

func TestIntegrationProfileConcurrentWrites(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)
	second := f.server(t)
	type response struct {
		r    *httptest.ResponseRecorder
		lang string
	}
	responses := make(chan response, 8)
	start := make(chan struct{})
	for i := range cap(responses) {
		h := []http.Handler{f.handler, second}[i%2]
		lang := []string{"hi", "ml"}[i%2]
		go func() { <-start; responses <- response{patchLocale(h, pair.Access, lang), lang} }()
	}
	close(start)
	for range cap(responses) {
		reply := <-responses
		checkProfile(t, reply.r, pair, reply.lang, false)
	}
	var lang string
	var count int
	err := f.pool.Pool().QueryRow(t.Context(), `SELECT preferred_locale,(SELECT count(*) FROM security_audit_logs WHERE target_user_id=$1 AND event_type='profile_updated') FROM users WHERE id=$1`, f.user).Scan(&lang, &count)
	if err != nil || count != 8 || (lang != "ml" && lang != "hi") {
		t.Fatal("inconsistent concurrent profile writes")
	}
	checkProfile(t, manage(second, "GET", profilePath, pair.Access), pair, lang, false)
}

func TestIntegrationProfileWaitForAccount(t *testing.T) {
	for _, change := range []string{"block", "revoke"} {
		t.Run(change, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			ctx := t.Context()
			pool := f.pool.Pool()
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal("lock setup")
			}
			defer func() { _ = tx.Rollback(ctx) }()
			var pid int
			if err = tx.QueryRow(ctx, `SELECT pg_backend_pid() FROM users WHERE id=$1 FOR UPDATE`, f.user).Scan(&pid); err != nil {
				t.Fatal("lock setup")
			}
			replies := make(chan *httptest.ResponseRecorder, 1)
			go func() { replies <- patchLocale(f.handler, pair.Access, "ml") }()
			// Wait until middleware has accepted the JWT and PATCH is blocked.
			waiting := false
			for start := time.Now(); time.Since(start) < 3*time.Second; time.Sleep(10 * time.Millisecond) {
				if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)))`, pid).Scan(&waiting); err != nil {
					t.Fatal("cannot inspect lock")
				}
				if waiting {
					break
				}
			}
			if !waiting {
				t.Fatal("profile update did not wait for the account lock")
			}
			if change == "block" {
				_, err = tx.Exec(ctx, `UPDATE users SET status='blocked',blocked_at=now() WHERE id=$1`, f.user)
			} else {
				_, err = tx.Exec(ctx, `UPDATE user_sessions SET revoked_at=now(),revoked_reason='logout' WHERE id=$1`, pair.Session.ID)
			}
			if err != nil || tx.Commit(ctx) != nil {
				t.Fatal("concurrent change failed")
			}
			if change == "block" {
				authFailure(t, <-replies, 403, "ACCOUNT_BLOCKED")
			} else {
				authFailure(t, <-replies, 401, "TOKEN_REVOKED")
			}
			var unchanged bool
			if err = pool.QueryRow(ctx, `SELECT preferred_locale='en' AND NOT EXISTS(SELECT FROM security_audit_logs WHERE event_type='profile_updated') FROM users WHERE id=$1`, f.user).Scan(&unchanged); err != nil || !unchanged {
				t.Fatal("stale grant changed profile")
			}
		})
	}
}

func TestIntegrationProfileFailures(t *testing.T) {
	for _, dep := range []string{"audit", "postgres", "redis"} {
		t.Run(dep, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			switch dep {
			case "audit":
				f.change(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT stop_profile CHECK(event_type<>'profile_updated')`)
				authFailure(t, patchLocale(f.handler, pair.Access, "ml"), 500, "INTERNAL_ERROR")
				checkProfile(t, manage(f.handler, "GET", profilePath, pair.Access), pair, "en", false)
				return
			case "postgres":
				f.pool.Close()
			case "redis":
				if err := f.client.Close(); err != nil {
					t.Fatal(err)
				}
			}
			authFailure(t, manage(f.handler, "GET", profilePath, pair.Access), 503, "SERVICE_UNAVAILABLE")
			authFailure(t, patchLocale(f.handler, pair.Access, "hi"), 503, "SERVICE_UNAVAILABLE")
		})
	}
}

func TestIntegrationProfileSharedLimit(t *testing.T) {
	f := newAuthFixture(t)
	f.cfg.Security.APIRequestsPerMinute = 200
	f.handler = f.server(t)
	second := f.server(t)
	pair := f.login(t)
	for range 59 {
		if r := manage(f.handler, "GET", profilePath, pair.Access); r.Code != 200 {
			t.Fatal("early profile denial")
		}
	}
	f.checkList(t, pair.Access, pair)
	authFailure(t, patchLocale(second, pair.Access, "ml"), 429, "RATE_LIMITED")
	var lang string
	if err := f.pool.Pool().QueryRow(t.Context(), `SELECT preferred_locale FROM users WHERE id=$1`, f.user).Scan(&lang); err != nil || lang != "en" {
		t.Fatal("quota denial mutated profile")
	}
}
