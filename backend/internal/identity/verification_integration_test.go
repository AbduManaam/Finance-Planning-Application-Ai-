package identity

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/mailer"
	"payplan/backend/internal/platform/redis"
)

const (
	verifyPath        = "/v1/auth/verify-email"
	resendPath        = "/v1/auth/resend-verification"
	signupPath        = "/v1/auth/register"
	inbox             = "owner@example.org"
	invalidActionCode = "INVALID_OR_EXPIRED_TOKEN"
)

type verificationAPI struct {
	*googleAPI
	client        *redis.Client
	limits        *VerificationLimits
	mu            sync.Mutex
	sent          []string
	fail          bool
	delivery      *EmailDelivery
	resets        []string
	confirmations int
}

func verificationFixture(t *testing.T) *verificationAPI {
	t.Helper()
	f := new(verificationAPI)
	f.googleAPI = newGoogleAPIWith(t, func(d *Dependencies, client *redis.Client, key []byte) {
		f.client = client
		store := d.Sessions.store
		d.Registration = Registration{Store: store, Subnet: d.RefreshSubnet, Cooldown: d.RefreshSubnet, Daily: d.RefreshSubnet}
		limits, err := NewVerificationLimits(config.Config{Env: config.EnvTesting}, client, key, nil)
		if err != nil {
			t.Fatal(err)
		}
		d.Verification, f.limits = limits, limits
		actions, err := NewEmailActionService(store, d.Clock)
		if err != nil {
			t.Fatal(err)
		}
		mail, err := mailer.New(simulatedMail(func(_ context.Context, msg mailer.Message) error {
			f.mu.Lock()
			defer f.mu.Unlock()
			switch {
			case msg.Subject == "Your PayPlan password has changed" && !strings.Contains(msg.Text, "#token="):
				f.confirmations++
			default:
				prefix, tail, found := strings.Cut(msg.Text, "#token=")
				if !found || len(tail) < 43 || !validChallengePart(tail[:43]) {
					t.Error("missing email action fragment")
					return mailer.ErrMessage
				}
				switch {
				case strings.HasSuffix(prefix, "/verify-email"):
					f.sent = append(f.sent, tail[:43])
				case strings.HasSuffix(prefix, "/reset-password"):
					f.resets = append(f.resets, tail[:43])
				default:
					t.Error("unknown action")
				}
			}
			if f.fail {
				return errors.New(msg.Text)
			}
			return nil
		}), "https://payplan.test")
		if err != nil {
			t.Fatal(err)
		}
		d.Email, err = NewEmailDelivery(actions, mail)
		if err != nil {
			t.Fatal(err)
		}
		f.delivery = d.Email
	})
	f.clk.seconds.Add(time.Now().Unix() - f.clk.Now().Unix() + 10)
	return f
}

func (f *verificationAPI) signup(t *testing.T) (string, string) {
	t.Helper()
	password := rand.Text()
	w := f.post(signupPath, map[string]string{"email": inbox, "password": password})
	if w.Code != 202 || len(f.sent) != 1 {
		t.Fatalf("registration status %d, deliveries %d", w.Code, len(f.sent))
	}
	return f.sent[0], password
}

func passwordConfirmation(raw, secret string) map[string]string {
	return map[string]string{"token": raw, "current_password": secret}
}

func TestIntegrationVerificationLifecycle(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	f.count(t, "SELECT count(*) FROM users WHERE NOT email_verified", 1)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE expires_at-created_at=interval '24 hours'", 1)
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, verifyPath+"?token="+raw, nil))
	if w.Code != 405 {
		t.Fatal("GET allowed")
	}
	duplicate := f.post(signupPath, map[string]string{"email": inbox, "password": rand.Text()})
	if duplicate.Code != 202 || len(f.sent) != 1 {
		t.Fatal("duplicate registration altered delivery")
	}
	if f.post(verifyPath, map[string]string{"token": raw, "email": inbox, "current_password": secret}).Code != 400 {
		t.Fatal("unexpected client-supplied email")
	}
	for _, in := range []map[string]string{{"token": raw}, {"token": raw, "current_password": secret, "device_id": testGoogleDevice}} {
		if f.post(verifyPath, in).Code != 422 {
			t.Fatal("ambiguous or missing proof accepted")
		}
	}
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, rand.Text())), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL", 1)
	in := passwordConfirmation(raw, secret)
	verified := f.post(verifyPath, in)
	googleStatus(t, verified, 200, "")
	f.count(t, "SELECT count(*) FROM user_sessions", 0)
	f.count(t, "SELECT count(*) FROM users WHERE email_verified AND email_verified_at IS NOT NULL", 1)
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	login := googleStatus(t, f.post("/v1/auth/login", map[string]string{"email": inbox, "password": secret, "device_id": testGoogleDevice}), 200, "")
	if login.Access == "" || login.Refresh == "" {
		t.Fatal("missing session")
	}
	a := f.post(resendPath, map[string]string{"email": inbox})
	b := f.post(resendPath, map[string]string{"email": "missing@example.org"})
	if a.Code != 202 || b.Code != 202 || a.Body.String() != b.Body.String() || len(f.sent) != 1 {
		t.Fatal("resend enumeration")
	}
	for _, value := range []string{secret, raw, inbox, login.Access} {
		if strings.Contains(f.logs.String()+verified.Body.String()+duplicate.Body.String()+a.Body.String(), value) {
			t.Fatal("sensitive data exposed")
		}
	}
}

func TestIntegrationVerificationResend(t *testing.T) {
	f := verificationFixture(t)
	f.fail = true
	raw, secret := f.signup(t)
	f.fail = false
	body := map[string]string{"email": " Owner@Example.org "}
	accepted := f.post(resendPath, body)
	if accepted.Code != 202 || len(f.sent) != 2 || raw == f.sent[1] {
		t.Fatal("missing replacement")
	}
	w := f.post(resendPath, map[string]string{"email": inbox})
	if w.Code != 429 || w.Header().Get("Retry-After") == "" || len(f.sent) != 2 {
		t.Fatal("missing canonical cooldown")
	}
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, secret)), 400, invalidActionCode)
	googleStatus(t, f.post(verifyPath, passwordConfirmation(f.sent[1], secret)), 200, "")
	if strings.Contains(f.logs.String()+accepted.Body.String(), raw) {
		t.Fatal("provider error disclosed")
	}
}

func TestIntegrationVerificationLimits(t *testing.T) {
	f := verificationFixture(t)
	for i := 0; i < 6; i++ {
		got := f.post(resendPath, map[string]string{"email": strings.ToLower(rand.Text()) + "@example.org"})
		if (i < 5 && got.Code != 202) || (i == 5 && got.Code != 429) {
			t.Fatalf("resend quota %d", got.Code)
		}
	}
	for i := 0; i < 4; i++ {
		d, err := f.limits.daily.Allow(t.Context(), inbox)
		if err != nil || d.Allowed != (i < 3) {
			t.Fatal("daily quota")
		}
	}
	for i := 0; i < 11; i++ {
		w := f.post(verifyPath, passwordConfirmation(strings.Repeat("A", 43), rand.Text()))
		if (i < 10 && w.Code != 400) || (i == 10 && w.Code != 429) {
			t.Fatalf("verify quota %d", w.Code)
		}
	}
}

func TestIntegrationVerificationBindingAndExpiry(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	in := passwordConfirmation(raw, secret)
	f.exec(t, "UPDATE users SET email='changed@example.org'")
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	f.exec(t, "UPDATE users SET email='owner@example.org',status='blocked',blocked_at=now()")
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	f.exec(t, "UPDATE users SET status='active',blocked_at=NULL")
	f.clk.seconds.Add(86400)
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL", 1)
}

func TestIntegrationVerificationRollback(t *testing.T) {
	f := verificationFixture(t)
	f.exec(t, "ALTER TABLE security_audit_logs ADD CONSTRAINT reject_issue CHECK(event_type<>'email_verify_token_issued')")
	if f.post(signupPath, map[string]string{"email": inbox, "password": rand.Text()}).Code != 500 || len(f.sent) != 0 {
		t.Fatal("sent before commit")
	}
	f.count(t, "SELECT count(*) FROM users", 0)
	f.exec(t, "ALTER TABLE security_audit_logs DROP CONSTRAINT reject_issue")
	raw, secret := f.signup(t)
	f.exec(t, "ALTER TABLE security_audit_logs ADD CONSTRAINT reject_use CHECK(event_type<>'email_verify_token_consumed')")
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, secret)), 500, "INTERNAL_ERROR")
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL", 1)
	f.exec(t, "ALTER TABLE security_audit_logs DROP CONSTRAINT reject_use")
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, secret)), 200, "")
}

func TestIntegrationVerificationConcurrency(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	results := make(chan int, 2)
	for range 2 {
		go func() { results <- f.post(verifyPath, passwordConfirmation(raw, secret)).Code }()
	}
	a, b := <-results, <-results
	if min(a, b) != 200 || max(a, b) != 400 {
		t.Fatalf("confirmations %d %d", a, b)
	}
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='email_verified'", 1)
}

func TestIntegrationVerificationResendRace(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	result := make(chan int, 1)
	go func() { result <- f.post(verifyPath, passwordConfirmation(raw, secret)).Code }()
	w := f.post(resendPath, map[string]string{"email": inbox})
	status := <-result
	if w.Code != 202 {
		t.Fatal("resend failed")
	}
	switch status {
	case 200:
		if len(f.sent) != 1 {
			t.Fatal("sent after confirmation")
		}
	case 400:
		if len(f.sent) != 2 {
			t.Fatal("missing replacement")
		}
		googleStatus(t, f.post(verifyPath, passwordConfirmation(f.sent[1], secret)), 200, "")
	default:
		t.Fatalf("unexpected race result %d", status)
	}
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 1)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL AND revoked_at IS NULL", 0)
}

func (f *verificationAPI) googleConfirmation(t *testing.T, raw, sub, email string) map[string]string {
	t.Helper()
	challenge := f.post(noncePath, map[string]string{"device_id": testGoogleDevice, "verification_token": raw})
	googleStatus(t, challenge, 200, "")
	var c struct {
		Handle string `json:"challenge_id"`
		Nonce  string
	}
	if json.Unmarshal(challenge.Body.Bytes(), &c) != nil {
		t.Fatal("invalid challenge")
	}
	claims := googleClaims(f.clk, c.Nonce)
	claims["sub"], claims["email"] = sub, email
	return map[string]string{"token": raw, "device_id": testGoogleDevice, "challenge_id": c.Handle, "id_token": signGoogle(t, f.key, "first", claims)}
}

func TestIntegrationVerificationGoogle(t *testing.T) {
	f := verificationFixture(t)
	for range 2 {
		googleStatus(t, f.post(googlePath, f.input(t, testSubject, inbox)), 403, "EMAIL_NOT_VERIFIED")
	}
	if len(f.sent) != 1 {
		t.Fatal("expected one verification")
	}
	raw := f.sent[0]
	f.count(t, "SELECT count(*) FROM user_credentials", 0)
	f.count(t, "SELECT count(*) FROM user_sessions", 0)
	f.count(t, "SELECT count(*) FROM users WHERE NOT email_verified", 1)
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, rand.Text())), 400, invalidActionCode)
	googleStatus(t, f.post(verifyPath, f.googleConfirmation(t, raw, "123456789", inbox)), 400, invalidActionCode)
	googleStatus(t, f.post(verifyPath, f.googleConfirmation(t, raw, testSubject, "wrong@example.org")), 400, invalidActionCode)
	in := f.googleConfirmation(t, raw, testSubject, inbox)
	in["token"] = strings.Repeat("A", 43)
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	in["token"] = raw
	googleStatus(t, f.post(verifyPath, in), 200, "")
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM user_sessions", 0)
	login := googleStatus(t, f.post(googlePath, f.input(t, testSubject, inbox)), 200, "")
	if login.Access == "" || login.User.Methods.Password || !login.User.Verified {
		t.Fatal("google verification login")
	}
	if strings.Contains(f.logs.String(), raw) || strings.Contains(f.logs.String(), in["id_token"]) {
		t.Fatal("Google exposure")
	}
}

func TestIntegrationVerificationRegistrationProof(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	// Even a fresh Google identity with this email cannot prove the password registration.
	googleStatus(t, f.post(verifyPath, f.googleConfirmation(t, raw, testSubject, inbox)), 400, invalidActionCode)
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, inbox)), 409, "ACCOUNT_LINK_REQUIRED")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	// Simulate a concurrent credential replacement between Argon2id and Consume.
	ctx := t.Context()
	candidate, err := f.sessions.store.passwordCandidate(ctx, inbox)
	if err != nil || candidate == nil {
		t.Fatal("missing password")
	}
	f.exec(t, "UPDATE user_credentials SET password_updated_at=password_updated_at+interval '1 second'")
	actions, err := NewEmailActionService(f.sessions.store, f.clk)
	if err != nil {
		t.Fatal(err)
	}
	if !errors.Is(actions.confirm(ctx, raw, registrationProof{password: candidate}), ErrInvalidEmailAction) {
		t.Fatal("accepted a stale credential")
	}
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, secret)), 200, "")
}

func TestIntegrationVerificationGoogleChallenge(t *testing.T) {
	f := verificationFixture(t)
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, inbox)), 403, "EMAIL_NOT_VERIFIED")
	raw := f.sent[0]
	in := f.googleConfirmation(t, raw, testSubject, inbox)
	googleStatus(t, f.post(googlePath, map[string]string{"device_id": testGoogleDevice, "challenge_id": in["challenge_id"], "id_token": in["id_token"]}), 401, "INVALID_GOOGLE_TOKEN")
	f.clk.seconds.Add(300)
	googleStatus(t, f.post(verifyPath, in), 400, invalidActionCode)
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NULL", 1)
	googleStatus(t, f.post(verifyPath, f.googleConfirmation(t, raw, testSubject, inbox)), 200, "")
}

func TestIntegrationVerificationOutages(t *testing.T) {
	f := verificationFixture(t)
	raw, secret := f.signup(t)
	_ = f.client.Close()
	googleStatus(t, f.post(verifyPath, passwordConfirmation(raw, secret)), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, f.post(resendPath, map[string]string{"email": inbox}), 503, "SERVICE_UNAVAILABLE")
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
	g := verificationFixture(t)
	g.db.Close()
	googleStatus(t, g.post(verifyPath, passwordConfirmation(raw, secret)), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, g.post(resendPath, map[string]string{"email": inbox}), 503, "SERVICE_UNAVAILABLE")
}
