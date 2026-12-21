package identity

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"maps"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/password"
)

const (
	linkPath      = "/v1/account/link-google"
	linkNoncePath = linkPath + "/nonce"
	linkEmail     = "member@gmail.com"
)

type linkAPI struct {
	*googleAPI
	login  tokenResponse
	email  string
	secret string
}

func newLinkAPI(t *testing.T) *linkAPI {
	t.Helper()
	return newLinkAPIForEmail(t, linkEmail)
}

func newLinkAPIForEmail(t *testing.T, email string) *linkAPI {
	t.Helper()
	f := &linkAPI{googleAPI: newGoogleAPI(t), email: email, secret: rand.Text()}
	// Place the fixed issuer clock just after the database credential revision.
	f.clk.seconds.Add(time.Now().Unix() - f.clk.Now().Unix() + 5)
	digest, err := password.Hash(t.Context(), []byte(f.secret))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = f.sessions.store.CreateWithPassword(t.Context(), email, "hi", digest); err != nil {
		t.Fatal(err)
	}
	f.exec(t, "UPDATE users SET email_verified=true,email_verified_at=now()")
	f.login = f.passwordLogin(t, testGoogleDevice)
	return f
}

func (f *linkAPI) passwordLogin(t *testing.T, device string) tokenResponse {
	t.Helper()
	return googleStatus(t, f.post("/v1/auth/login", map[string]string{"email": f.email, "password": f.secret, "device_id": device}), 200, "")
}

func (f *linkAPI) linkInput(t *testing.T, alter func(jwt.MapClaims)) map[string]any {
	t.Helper()
	w := f.postAs(linkNoncePath, f.login.Access, struct{}{})
	googleStatus(t, w, 200, "")
	var c struct {
		Handle  string `json:"challenge_id"`
		Nonce   string
		Seconds int `json:"expires_in"`
	}
	if json.Unmarshal(w.Body.Bytes(), &c) != nil || !validChallengePart(c.Handle) || !validChallengePart(c.Nonce) || c.Seconds != 300 {
		t.Fatal("invalid linking challenge")
	}
	claims := googleClaims(f.clk, c.Nonce)
	if alter != nil {
		alter(claims)
	}
	return map[string]any{"current_password": f.secret, "consent": true, "id_token": signGoogle(t, f.key, "first", claims), "challenge_id": c.Handle}
}

func (f *linkAPI) link(in map[string]any) *httptest.ResponseRecorder {
	return f.postAs(linkPath, f.login.Access, in)
}

func TestIntegrationGoogleLinkSuccess(t *testing.T) {
	f := newLinkAPI(t)
	in := f.linkInput(t, nil)
	w := f.link(in)
	result := googleStatus(t, w, 200, "")
	var profile loginProfile
	if json.Unmarshal(w.Body.Bytes(), &profile) != nil || !profile.Verified || profile.Email != linkEmail || profile.ID != f.login.User.ID || profile.Locale != "hi" || !profile.Methods.Password || !profile.Methods.Google || result.Access != "" || result.Refresh != "" {
		t.Fatal("incorrect linked profile")
	}
	googleStatus(t, f.link(in), 401, "INVALID_GOOGLE_TOKEN")
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 1)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='google_linked' AND outcome='success'", 1)
	f.count(t, "SELECT count(*) FROM user_credentials", 1)
	googleStatus(t, f.post("/v1/auth/refresh", map[string]string{"refresh_token": f.login.Refresh, "device_id": testGoogleDevice}), 200, "")
	g := googleStatus(t, f.post(googlePath, f.input(t, testSubject, linkEmail)), 200, "")
	if g.User == nil || g.User.ID != profile.ID || !g.User.Methods.Password || !g.User.Methods.Google || g.Session.Method != "google" {
		t.Fatal("Google sign-in did not reuse the account")
	}
	if p := f.passwordLogin(t, testGoogleDevice); p.User.ID != profile.ID || !p.User.Methods.Google {
		t.Fatal("password sign-in failed after linking")
	}
	for _, secret := range []string{f.secret, in["id_token"].(string), in["challenge_id"].(string), f.login.Access, testSubject, profile.ID, linkEmail} {
		if strings.Contains(f.logs.String(), secret) {
			t.Fatal("private value in logs")
		}
	}
}

func TestIntegrationGoogleLinkOwnership(t *testing.T) {
	f := newLinkAPI(t)
	in := f.linkInput(t, nil)
	for _, path := range []string{linkPath, linkNoncePath} {
		googleStatus(t, f.postAs(path, "", in), 401, httpapi.ErrUnauthorized.Error())
	}
	missing := maps.Clone(in)
	delete(missing, "consent")
	googleStatus(t, f.link(missing), 422, "VALIDATION_ERROR")
	missing["consent"] = false
	googleStatus(t, f.link(missing), 422, "VALIDATION_ERROR")
	missing["user_id"] = uuid.NewString()
	googleStatus(t, f.link(missing), 400, "MALFORMED_JSON")
	in["current_password"] = rand.Text()
	googleStatus(t, f.link(in), 401, "INVALID_CREDENTIALS")
	in["current_password"] = f.secret
	googleStatus(t, f.link(in), 401, "INVALID_GOOGLE_TOKEN")
	mismatch := f.linkInput(t, func(c jwt.MapClaims) { c["email"] = "other@gmail.com" })
	googleStatus(t, f.link(mismatch), 409, "EMAIL_MISMATCH")
	f.exec(t, "UPDATE users SET email_verified=false,email_verified_at=NULL")
	googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 403, "EMAIL_NOT_VERIFIED")
	googleStatus(t, f.link(in), 403, "EMAIL_NOT_VERIFIED")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
}

func TestIntegrationGoogleLinkThirdParty(t *testing.T) {
	f := newLinkAPIForEmail(t, "member@example.org")
	thirdParty := func(c jwt.MapClaims) { c["email"] = f.email }
	in := f.linkInput(t, thirdParty)
	// A provider's third-party address cannot mark the local account verified.
	f.exec(t, "UPDATE users SET email_verified=false,email_verified_at=NULL")
	googleStatus(t, f.link(in), 403, "EMAIL_NOT_VERIFIED")
	googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 403, "EMAIL_NOT_VERIFIED")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	// Simulate independent PayPlan inbox proof on the existing password account.
	f.exec(t, "UPDATE users SET email_verified=true,email_verified_at=now()")
	googleStatus(t, f.link(f.linkInput(t, thirdParty)), 200, "")
	f.count(t, "SELECT count(*) FROM oauth_identities WHERE provider_email='member@example.org'", 1)
}

func TestIntegrationGoogleLinkBinding(t *testing.T) {
	f := newLinkAPI(t)
	in := f.linkInput(t, nil)
	second := f.passwordLogin(t, testGoogleDevice)
	googleStatus(t, f.postAs(linkPath, second.Access, in), 401, "INVALID_GOOGLE_TOKEN")
	googleStatus(t, f.post(googlePath, map[string]string{"challenge_id": in["challenge_id"].(string), "id_token": in["id_token"].(string), "device_id": testGoogleDevice}), 401, "INVALID_GOOGLE_TOKEN")
	login := f.input(t, testSubject, linkEmail)
	crossed := maps.Clone(in)
	crossed["id_token"], crossed["challenge_id"] = login["id_token"], login["challenge_id"]
	googleStatus(t, f.link(crossed), 401, "INVALID_GOOGLE_TOKEN")
	// A wrong binding must not consume the real challenge.
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	googleStatus(t, f.link(in), 200, "")
}

func TestGoogleLinkBindingParts(t *testing.T) {
	v, _, _ := googleFixture(t, nil)
	a := AuthContext{UserID: uuid.NewString(), SessionID: uuid.NewString(), DeviceID: uuid.NewString()}
	key := v.linkBinding(a)
	for _, change := range []func(*AuthContext){
		func(c *AuthContext) { c.UserID = uuid.NewString() },
		func(c *AuthContext) { c.SessionID = uuid.NewString() },
		func(c *AuthContext) { c.DeviceID = uuid.NewString() },
	} {
		other := a
		change(&other)
		if key == v.linkBinding(other) {
			t.Fatal("incomplete challenge binding")
		}
	}
}

func TestIntegrationGoogleLinkRevalidation(t *testing.T) {
	for _, tc := range []struct {
		name, sql string
		status    int
		code      string
	}{
		{"password revision", "UPDATE user_credentials SET password_updated_at=password_updated_at + interval '1 microsecond'", 401, "INVALID_CREDENTIALS"},
		{"password hash", "UPDATE user_credentials SET password_hash=password_hash || 'x'", 401, "INVALID_CREDENTIALS"},
		{"logout", "UPDATE user_sessions SET revoked_at=now(),revoked_reason='logout'", 401, "TOKEN_REVOKED"},
		{"device", "UPDATE devices SET is_active=false", 401, "TOKEN_REVOKED"},
		{"block", "UPDATE users SET status='blocked',blocked_at=now()", 403, "ACCOUNT_BLOCKED"},
		{"email", "UPDATE users SET email_verified=false,email_verified_at=NULL", 403, "EMAIL_NOT_VERIFIED"},
		{"access expiry", "SELECT 1", 401, "TOKEN_EXPIRED"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newLinkAPI(t)
			in := f.linkInput(t, nil)
			ctx := t.Context()
			// Wait for the actual request to finish verifying the password and reach
			// the advisory lock. Commit the concurrent change before it can proceed.
			tx, err := f.db.Pool().Begin(ctx)
			if err != nil {
				t.Fatal("begin concurrent writer")
			}
			defer func() { _ = tx.Rollback(ctx) }()
			if err = lockGoogleSubject(ctx, tx, testSubject); err != nil {
				t.Fatal("lock subject")
			}
			result := make(chan *httptest.ResponseRecorder, 1)
			go func() { result <- f.link(in) }()
			deadline := time.Now().Add(8 * time.Second)
			for {
				var blocked bool
				err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted
     AND locktype='advisory' AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))`).Scan(&blocked)
				if err != nil || time.Now().After(deadline) {
					t.Fatal("link transaction did not reach lock")
				}
				if blocked {
					break
				}
				time.Sleep(10 * time.Millisecond)
			}
			if tc.name == "access expiry" {
				f.clk.seconds.Add(900)
			}
			if _, err = tx.Exec(ctx, tc.sql); err != nil || tx.Commit(ctx) != nil {
				t.Fatal("commit concurrent change")
			}
			googleStatus(t, <-result, tc.status, tc.code)
			f.count(t, "SELECT count(*) FROM oauth_identities", 0)
		})
	}
}

func TestIntegrationGoogleLinkInvalidTokens(t *testing.T) {
	f := newLinkAPI(t)
	for _, alter := range []func(jwt.MapClaims){
		func(c jwt.MapClaims) { c["email_verified"] = false },
		func(c jwt.MapClaims) { c["nonce"] = randomChallengePart() },
		func(c jwt.MapClaims) { c["exp"] = f.clk.Now().Unix() },
		func(c jwt.MapClaims) { c["iat"] = f.clk.Now().Unix() - 301 },
		func(c jwt.MapClaims) { c["aud"] = testAndroid },
	} {
		googleStatus(t, f.link(f.linkInput(t, alter)), 401, "INVALID_GOOGLE_TOKEN")
	}
	in := f.linkInput(t, nil)
	in["id_token"] = "invalid.signature.invalid"
	googleStatus(t, f.link(in), 401, "INVALID_GOOGLE_TOKEN")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
}

func TestIntegrationGoogleLinkNonceExpiry(t *testing.T) {
	f := newLinkAPI(t)
	in := f.linkInput(t, nil)
	binding := f.verifier.linkBinding(AuthContext{UserID: f.login.User.ID, SessionID: f.login.Session.ID, DeviceID: f.login.Session.Device})
	handle := challengeHash(binding + in["challenge_id"].(string))
	opts, err := goredis.ParseURL(os.Getenv("PAYPLAN_TEST_REDIS_URL"))
	if err != nil {
		t.Fatal("test Redis config")
	}
	client := goredis.NewClient(opts)
	t.Cleanup(func() { _ = client.Close() })
	key := "payplan:oidc:google:nonce:v1:" + hex.EncodeToString(handle[:])
	ttl, err := client.PTTL(t.Context(), key).Result()
	if err != nil || ttl < 4*time.Minute || ttl > 5*time.Minute {
		t.Fatal("unexpected link TTL")
	}
	if !client.PExpire(t.Context(), key, time.Millisecond).Val() {
		t.Fatal("failed to expire link nonce")
	}
	time.Sleep(20 * time.Millisecond)
	googleStatus(t, f.link(in), 401, "INVALID_GOOGLE_TOKEN")
}

func TestIntegrationGoogleLinkOccupied(t *testing.T) {
	f := newLinkAPI(t)
	googleStatus(t, f.post(googlePath, f.input(t, testSubject, "other@gmail.com")), 200, "")
	googleStatus(t, f.link(f.linkInput(t, nil)), 409, "GOOGLE_ALREADY_LINKED")
	f.count(t, "SELECT count(*) FROM oauth_identities WHERE provider_email='other@gmail.com'", 1)
	f.count(t, "SELECT count(*) FROM user_sessions", 2)
}

func TestIntegrationGoogleLinkConcurrent(t *testing.T) {
	for _, other := range []string{testSubject, "new-subject"} {
		f := newLinkAPI(t)
		first := f.linkInput(t, nil)
		second := f.linkInput(t, func(c jwt.MapClaims) { c["sub"] = other })
		results := make(chan *httptest.ResponseRecorder, 2)
		go func() { results <- f.link(first) }()
		go func() { results <- f.link(second) }()
		a, b := <-results, <-results
		if a.Code == 409 {
			a, b = b, a
		}
		googleStatus(t, a, 200, "")
		googleStatus(t, b, 409, "GOOGLE_ALREADY_LINKED")
		f.count(t, "SELECT count(*) FROM oauth_identities", 1)
		f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='google_linked'", 1)
	}
}

func TestIntegrationGoogleLinkFailures(t *testing.T) {
	f := newLinkAPI(t)
	f.exec(t, "ALTER TABLE security_audit_logs ADD CONSTRAINT reject_link CHECK(event_type<>'google_linked')")
	in := f.linkInput(t, nil)
	googleStatus(t, f.link(in), 500, "INTERNAL_ERROR")
	googleStatus(t, f.link(in), 401, "INVALID_GOOGLE_TOKEN")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	f.count(t, "SELECT count(*) FROM user_sessions WHERE revoked_at IS NULL", 1)
	in = f.linkInput(t, nil)
	if err := f.sessions.client.Close(); err != nil {
		t.Fatal("Redis close")
	}
	googleStatus(t, f.link(in), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 503, "SERVICE_UNAVAILABLE")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
}

func TestIntegrationGoogleLinkDatabaseUnavailable(t *testing.T) {
	f := newLinkAPI(t)
	in := f.linkInput(t, nil)
	f.db.Close()
	googleStatus(t, f.link(in), 503, "SERVICE_UNAVAILABLE")
	googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 503, "SERVICE_UNAVAILABLE")
}

func TestIntegrationGoogleLinkRateLimits(t *testing.T) {
	f := newLinkAPI(t)
	for range 2 {
		in := f.linkInput(t, nil)
		in["current_password"] = rand.Text()
		googleStatus(t, f.link(in), 401, "INVALID_CREDENTIALS")
	}
	googleStatus(t, f.link(f.linkInput(t, nil)), 429, "RATE_LIMITED")
	for range 7 {
		googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 200, "")
	}
	googleStatus(t, f.postAs(linkNoncePath, f.login.Access, struct{}{}), 429, "RATE_LIMITED")
	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
}
