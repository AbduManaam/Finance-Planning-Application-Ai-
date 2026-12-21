package identity

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/platform/password"
)

const (
	forgotPath = "/v1/auth/forgot-password"
	resetPath  = "/v1/auth/reset-password"
)

func (f *verificationAPI) forgot(email string) *httptest.ResponseRecorder {
	return f.post(forgotPath, map[string]string{"email": email})
}

// Acquire all permits to synchronise with every accepted background request.
func (f *verificationAPI) drainRecovery(t *testing.T) {
	t.Helper()
	slots := f.delivery.recoverySlots
	timer := time.NewTimer(12 * time.Second)
	defer timer.Stop()
	for range cap(slots) {
		select {
		case slots <- struct{}{}:
		case <-timer.C:
			t.Fatal("recovery task stuck")
		}
	}
	for range cap(slots) {
		<-slots
	}
}

func (f *verificationAPI) recoverLink(t *testing.T, email string) string {
	t.Helper()
	before := len(f.resets)
	w := f.forgot(email)
	f.drainRecovery(t)
	if w.Code != 202 || len(f.resets) != before+1 {
		t.Fatalf("recovery status %d, messages %d", w.Code, len(f.resets))
	}
	raw := f.resets[before]
	if strings.Contains(w.Body.String(), raw) || strings.Contains(f.logs.String(), raw) {
		t.Fatal("recovery leaked")
	}
	return raw
}

func resetBody(raw, secret string) map[string]string {
	return map[string]string{"token": raw, "new_password": secret}
}

func (f *verificationAPI) reset(raw, secret string) *httptest.ResponseRecorder {
	return f.post(resetPath, resetBody(raw, secret))
}

func (f *verificationAPI) activePassword(t *testing.T) *linkAPI {
	t.Helper()
	a := &linkAPI{googleAPI: f.googleAPI, email: linkEmail, secret: rand.Text()}
	d, err := password.Hash(t.Context(), []byte(a.secret))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = f.sessions.store.CreateWithPassword(t.Context(), a.email, "en", d); err != nil {
		t.Fatal(err)
	}
	f.exec(t, "UPDATE users SET email_verified=true,email_verified_at=now()")
	a.login = a.passwordLogin(t, testGoogleDevice)
	return a
}

func (f *verificationAPI) assertRevoked(t *testing.T, pair tokenResponse, device string) {
	t.Helper()
	googleStatus(t, f.postAs(linkNoncePath, pair.Access, struct{}{}), 401, "TOKEN_REVOKED")
	googleStatus(t, f.post("/v1/auth/refresh", map[string]string{"refresh_token": pair.Refresh, "device_id": device}), 401, "SESSION_REVOKED")
}

func TestIntegrationRecoverySquatting(t *testing.T) {
	f := verificationFixture(t)
	verification, old := f.signup(t)
	raw := f.recoverLink(t, " Owner@Example.ORG ")
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE purpose='password_reset' AND expires_at-created_at=interval '20 minutes'", 1)
	googleStatus(t, f.reset(raw, old), 422, "VALIDATION_ERROR")
	googleStatus(t, f.reset(raw, "too short"), 422, "VALIDATION_ERROR")
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	next := rand.Text()
	w := f.reset(raw, next)
	result := googleStatus(t, w, 200, "")
	if result.Access != "" || result.Refresh != "" || f.confirmations != 1 {
		t.Fatal("automatic login or missing confirmation")
	}
	f.count(t, "SELECT count(*) FROM users WHERE email_verified AND email_verified_at IS NOT NULL", 1)
	f.count(t, "SELECT count(*) FROM user_sessions", 0)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE purpose='email_verify' AND revoked_at IS NOT NULL", 1)
	googleStatus(t, f.post(verifyPath, passwordConfirmation(verification, old)), 400, invalidActionCode)
	googleStatus(t, f.reset(raw, rand.Text()), 400, invalidActionCode)
	googleStatus(t, f.post("/v1/auth/login", map[string]string{"email": inbox, "password": old, "device_id": testGoogleDevice}), 401, "INVALID_CREDENTIALS")
	login := googleStatus(t, f.post("/v1/auth/login", map[string]string{"email": inbox, "password": next, "device_id": testGoogleDevice}), 200, "")
	if login.Access == "" || login.Refresh == "" {
		t.Fatal("fresh login failed")
	}
	for _, s := range []string{inbox, old, next, raw, verification, login.Refresh} {
		if strings.Contains(f.logs.String()+w.Body.String(), s) {
			t.Fatal("secret exposed")
		}
	}
}

func TestIntegrationRecoveryAllFamilies(t *testing.T) {
	f := verificationFixture(t)
	a := f.activePassword(t)
	googleStatus(t, a.link(a.linkInput(t, nil)), 200, "")
	second := uuid.NewString()
	in := f.input(t, testSubject, a.email)
	g := googleStatus(t, f.post(googlePath, in), 200, "")
	other := a.passwordLogin(t, second)
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 3)
	raw := f.recoverLink(t, a.email)
	f.clk.seconds.Add(2)
	googleStatus(t, f.reset(raw, rand.Text()), 200, "")
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_reason='password_reset'", 3)
	f.count(t, "SELECT count(*) FROM oauth_identities WHERE provider='google' AND provider_email_verified", 1)
	f.assertRevoked(t, a.login, testGoogleDevice)
	f.assertRevoked(t, g, testGoogleDevice)
	f.assertRevoked(t, other, second)
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, a.email)), 200, "")
}

func TestIntegrationRecoveryUniformAdmission(t *testing.T) {
	f := verificationFixture(t)
	_, _ = f.signup(t)
	tx, err := f.db.Pool().Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err = tx.Exec(t.Context(), "SELECT id FROM users FOR UPDATE"); err != nil {
		t.Fatal(err)
	}
	// Holding the user row cannot delay the anonymous response.
	start := time.Now()
	hit := f.forgot(inbox)
	if time.Since(start) > 2*time.Second {
		t.Fatal("response waited for account lock")
	}
	miss := f.forgot("absent@example.org")
	if hit.Code != 202 || miss.Code != 202 || hit.Body.String() != miss.Body.String() || hit.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("recovery enumerates accounts")
	}
	for _, email := range []string{" OWNER@example.org ", "absent@example.org"} {
		w := f.forgot(email)
		if w.Code != 429 || w.Header().Get("Retry-After") == "" {
			t.Fatal("missing cooldown")
		}
	}
	if err = tx.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	f.drainRecovery(t)
	if len(f.resets) != 1 {
		t.Fatal("unexpected mail count")
	}
	if f.forgot("invalid").Code != 422 || f.forgot("last@example.org").Code != 429 {
		t.Fatal("validation or subnet limit")
	}
}

func TestIntegrationRecoveryGoogleOnly(t *testing.T) {
	f := verificationFixture(t)
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, linkEmail)), 200, "")
	if f.forgot(linkEmail).Code != 202 {
		t.Fatal("account type disclosed")
	}
	f.drainRecovery(t)
	if len(f.resets) != 0 {
		t.Fatal("passwordless recovery delivered")
	}
	// Even a separately persisted B09.1 action must never add a password.
	user, err := f.sessions.store.UserByEmail(t.Context(), linkEmail)
	if err != nil {
		t.Fatal(err)
	}
	token, err := f.delivery.actions.Issue(t.Context(), PasswordRecovery, user)
	if err != nil {
		t.Fatal(err)
	}
	googleStatus(t, f.reset(token.raw, rand.Text()), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM user_credentials", 0)
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 1)
}

func TestIntegrationRecoveryInvalidActions(t *testing.T) {
	f := verificationFixture(t)
	verify, _ := f.signup(t)
	raw := f.recoverLink(t, inbox)
	user, err := f.sessions.store.UserByEmail(t.Context(), inbox)
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := f.delivery.actions.Issue(t.Context(), PasswordRecovery, user)
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{verify, raw, strings.Repeat("A", 43)} {
		googleStatus(t, f.reset(bad, rand.Text()), 400, invalidActionCode)
	}
	googleStatus(t, f.reset("bad", rand.Text()), 422, "VALIDATION_ERROR")
	f.exec(t, "UPDATE users SET email='other@example.org'")
	googleStatus(t, f.reset(fresh.raw, rand.Text()), 400, invalidActionCode)
	f.exec(t, "UPDATE users SET email='owner@example.org',status='blocked',blocked_at=now()")
	googleStatus(t, f.reset(fresh.raw, rand.Text()), 400, invalidActionCode)
	f.exec(t, "UPDATE users SET status='deleted',blocked_at=NULL,deleted_at=now()")
	googleStatus(t, f.reset(fresh.raw, rand.Text()), 400, invalidActionCode)
	f.exec(t, "UPDATE users SET status='active',deleted_at=NULL")
	f.clk.seconds.Add(1200)
	googleStatus(t, f.reset(fresh.raw, rand.Text()), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 0)
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
}

func TestIntegrationRecoveryConcurrent(t *testing.T) {
	f := verificationFixture(t)
	_, _ = f.signup(t)
	raw := f.recoverLink(t, inbox)
	results := make(chan int, 2)
	for range 2 {
		go func() { results <- f.reset(raw, rand.Text()).Code }()
	}
	a, b := <-results, <-results
	if min(a, b) != 200 || max(a, b) != 400 || f.confirmations != 1 {
		t.Fatalf("concurrent reset %d %d", a, b)
	}
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='password_reset_completed'", 1)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='password_reset_requested'", 1)
}

func TestIntegrationRecoveryConcurrentCredentials(t *testing.T) {
	f := verificationFixture(t)
	a := f.activePassword(t)
	raw := f.recoverLink(t, a.email)
	ctx := t.Context()
	// Pause login and linking after credential verification, before their final
	// transaction. Race an actual refresh against reset, then resume both.
	match, err := f.sessions.store.passwordCandidate(ctx, a.email)
	if err != nil || match == nil {
		t.Fatal("missing candidate")
	}
	grant, err := f.sessions.store.finishAuthentication(ctx, a.email, match)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := f.sessions.access.Verify(a.login.Access)
	if err != nil {
		t.Fatal(err)
	}
	auth := AuthContext{UserID: claims.UserID, DeviceID: claims.DeviceID, SessionID: claims.SessionID, IssuedAt: claims.IssuedAt, ExpiresAt: claims.ExpiresAt}
	credential := GoogleIdentity{Subject: testSubject, Email: a.email, issued: f.clk.Now().Unix(), expires: f.clk.Now().Unix() + 300}
	rotated := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		rotated <- f.post("/v1/auth/refresh", map[string]string{"refresh_token": a.login.Refresh, "device_id": testGoogleDevice})
	}()
	googleStatus(t, f.reset(raw, rand.Text()), 200, "")
	w := <-rotated
	if w.Code == 200 {
		f.assertRevoked(t, googleStatus(t, w, 200, ""), testGoogleDevice)
	} else {
		googleStatus(t, w, 401, "SESSION_REVOKED")
	}
	if _, err = f.sessions.Create(ctx, grant, uuid.NewString()); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatal("stale login accepted")
	}
	if _, err = f.sessions.linkGoogle(ctx, auth, credential, a.email, match); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatal("stale linking proof accepted")
	}
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 0)
}

func TestIntegrationRecoveryAbuseLimits(t *testing.T) {
	f := verificationFixture(t)
	for i := 0; i < 4; i++ {
		d, err := f.limits.forgotDaily.Allow(t.Context(), inbox)
		if err != nil || d.Allowed != (i < 3) {
			t.Fatal("daily quota")
		}
	}
	for i := 0; i < 11; i++ {
		w := f.reset(strings.Repeat("A", 43), rand.Text())
		if (i < 10 && w.Code != 400) || (i == 10 && w.Code != 429) {
			t.Fatalf("reset quota %d", w.Code)
		}
	}
}

func TestIntegrationRecoveryRollbackAndDelivery(t *testing.T) {
	f := verificationFixture(t)
	a := f.activePassword(t)
	f.fail = true
	raw := f.recoverLink(t, a.email)
	f.exec(t, "ALTER TABLE security_audit_logs ADD CONSTRAINT reject_reset CHECK(event_type<>'password_reset_token_consumed')")
	next := rand.Text()
	googleStatus(t, f.reset(raw, next), 500, "INTERNAL_ERROR")
	if f.confirmations != 0 {
		t.Fatal("confirmed a rollback")
	}
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL", 1)
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 1)
	a.passwordLogin(t, testGoogleDevice)
	f.exec(t, "ALTER TABLE security_audit_logs DROP CONSTRAINT reject_reset")
	w := f.reset(raw, next)
	googleStatus(t, w, 200, "")
	if f.confirmations != 1 || strings.Contains(w.Body.String()+f.logs.String(), raw) {
		t.Fatal("unsafe confirmation failure")
	}
	f.assertRevoked(t, a.login, testGoogleDevice)
	googleStatus(t, f.reset(raw, rand.Text()), 400, invalidActionCode)
}

func TestIntegrationRecoveryOutages(t *testing.T) {
	f := verificationFixture(t)
	_, _ = f.signup(t)
	raw := f.recoverLink(t, inbox)
	_ = f.client.Close()
	googleStatus(t, f.forgot(inbox), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, f.reset(raw, rand.Text()), 503, "SERVICE_UNAVAILABLE")
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 0)
	g := verificationFixture(t)
	g.db.Close()
	googleStatus(t, g.forgot(inbox), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, g.reset(raw, rand.Text()), 503, "SERVICE_UNAVAILABLE")
}
