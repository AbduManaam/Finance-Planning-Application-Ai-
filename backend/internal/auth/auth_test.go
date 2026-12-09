package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/redis/go-redis/v9"
	"google.golang.org/api/idtoken"
)

func testEphemeral(t *testing.T) (ephemeral, *miniredis.Miniredis) {
	t.Helper()
	r := miniredis.RunT(t)
	c := redis.NewClient(&redis.Options{Addr: r.Addr()})
	t.Cleanup(func() { _ = c.Close() })
	return ephemeral{c, []byte(strings.Repeat("h", 32))}, r
}

func TestOTPAtomicConsumeExpiryAndLock(t *testing.T) {
	e, r := testEphemeral(t)
	ctx := context.Background()
	if _, err := e.saveOTP(ctx, "phone", "device", "123456"); err != nil {
		t.Fatal(err)
	}
	var successes atomic.Int32
	var wg sync.WaitGroup
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			status, _, err := e.verifyOTP(ctx, "phone", "device", "123456")
			if err != nil {
				t.Error(err)
			}
			if status == 1 {
				successes.Add(1)
			}
		}()
	}
	wg.Wait()
	if successes.Load() != 1 {
		t.Fatal("OTP must be single-use under concurrency")
	}
	_, _ = e.saveOTP(ctx, "expired", "device", "123456")
	r.FastForward(5 * time.Minute)
	if status, _, _ := e.verifyOTP(ctx, "expired", "device", "123456"); status == 1 {
		t.Fatal("expired OTP accepted")
	}
	_, _ = e.saveOTP(ctx, "locked", "device", "123456")
	for i := 1; i <= 5; i++ {
		status, left, err := e.verifyOTP(ctx, "locked", "device", "000000")
		if err != nil {
			t.Fatal(err)
		}
		if i < 5 && (status != 0 || left != 5-i) {
			t.Fatalf("wrong attempts: %d %d", status, left)
		}
		if i == 5 && (status != 2 || left != 900) {
			t.Fatal("fifth attempt must lock for 15 minutes")
		}
	}
	if retry, _ := e.saveOTP(ctx, "locked", "device", "654321"); retry != 900 {
		t.Fatal("resend cleared lock")
	}
	if status, _, _ := e.verifyOTP(ctx, "locked", "device", "123456"); status != 2 {
		t.Fatal("correct code bypassed lock")
	}
	r.FastForward(15 * time.Minute)
	if retry, _ := e.saveOTP(ctx, "locked", "device", "654321"); retry != 0 {
		t.Fatal("lock did not expire")
	}
	if status, _, _ := e.verifyOTP(ctx, "locked", "other-device", "654321"); status == 1 {
		t.Fatal("OTP not bound to device")
	}
	if status, _, _ := e.verifyOTP(ctx, "locked", "device", "654321"); status != 1 {
		t.Fatal("valid OTP refused")
	}
}

func TestResendDoesNotResetAttempts(t *testing.T) {
	e, _ := testEphemeral(t)
	ctx := context.Background()
	for range 4 {
		_, _, _ = e.verifyOTP(ctx, "phone", "device", "000000")
	}
	_, _ = e.saveOTP(ctx, "phone", "device", "123456")
	if status, _, _ := e.verifyOTP(ctx, "phone", "device", "000000"); status != 2 {
		t.Fatal("resend reset attempts")
	}
}

func TestNonceAndRateLimits(t *testing.T) {
	e, r := testEphemeral(t)
	ctx := context.Background()
	n, err := e.nonce(ctx, "device")
	if err != nil {
		t.Fatal(err)
	}
	if ok, _ := e.consumeNonce(ctx, n, "other"); ok {
		t.Fatal("wrong device consumed nonce")
	}
	if ok, _ := e.consumeNonce(ctx, n, "device"); !ok {
		t.Fatal("valid nonce refused")
	}
	if ok, _ := e.consumeNonce(ctx, n, "device"); ok {
		t.Fatal("nonce replay accepted")
	}
	n, _ = e.nonce(ctx, "device")
	r.FastForward(5 * time.Minute)
	if ok, _ := e.consumeNonce(ctx, n, "device"); ok {
		t.Fatal("expired nonce accepted")
	}
	if retry, _ := e.limit(ctx, "test", 1, time.Minute); retry != 0 {
		t.Fatal("first request limited")
	}
	if retry, _ := e.limit(ctx, "test", 1, time.Minute); retry != 60 {
		t.Fatal("second request not limited")
	}
	r.FastForward(time.Minute)
	if retry, _ := e.limit(ctx, "test", 1, time.Minute); retry != 0 {
		t.Fatal("limit did not expire")
	}
}

func TestAccessTokenValidation(t *testing.T) {
	key := []byte(strings.Repeat("k", 32))
	now := time.Now().Truncate(time.Second)
	raw, err := issueAccess(key, "user", "device", "family", now)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = verifyAccess(key, raw, now); err != nil {
		t.Fatal(err)
	}
	if _, err = verifyAccess(key, raw, now.Add(15*time.Minute)); !errors.Is(err, errUnauthorized) {
		t.Fatal("expired token accepted")
	}
	if _, err = verifyAccess([]byte(strings.Repeat("z", 32)), raw, now); err == nil {
		t.Fatal("wrong signature accepted")
	}
	for _, mutation := range []string{"issuer", "audience", "subject", "device", "family", "expiry", "algorithm"} {
		t.Run(mutation, func(t *testing.T) {
			c := accessClaims{"device", "family", jwt.RegisteredClaims{Issuer: "payplan", Subject: "user", Audience: jwt.ClaimStrings{"payplan-api"}, ExpiresAt: jwt.NewNumericDate(now.Add(time.Minute))}}
			method := jwt.SigningMethodHS256
			switch mutation {
			case "issuer":
				c.Issuer = "other"
			case "audience":
				c.Audience = jwt.ClaimStrings{"other"}
			case "subject":
				c.Subject = ""
			case "device":
				c.Device = ""
			case "family":
				c.Family = ""
			case "expiry":
				c.ExpiresAt = nil
			case "algorithm":
				method = jwt.SigningMethodHS384
			}
			bad, _ := jwt.NewWithClaims(method, c).SignedString(key)
			if _, err := verifyAccess(key, bad, now); err == nil {
				t.Fatal("invalid token accepted")
			}
		})
	}
}

func TestGoogleClaimsAndPrivacy(t *testing.T) {
	now := time.Now()
	p := &idtoken.Payload{Issuer: "https://accounts.google.com", Subject: "google-sub", Expires: now.Add(time.Minute).Unix(), IssuedAt: now.Unix(), Claims: map[string]any{"nonce": "challenge"}}
	if sub, err := googleSubject(p, "challenge", now); err != nil || sub != "google-sub" {
		t.Fatal("valid claims refused")
	}
	if _, err := googleSubject(p, "other", now); err == nil {
		t.Fatal("nonce mismatch accepted")
	}
	p.Issuer = "attacker"
	if _, err := googleSubject(p, "challenge", now); err == nil {
		t.Fatal("issuer mismatch accepted")
	}
	p.Issuer = "accounts.google.com"
	p.Expires = now.Unix()
	if _, err := googleSubject(p, "challenge", now); err == nil {
		t.Fatal("expired Google token accepted")
	}
	key := []byte(strings.Repeat("x", 32))
	if keyedHash(key, "phone", "value") == keyedHash(key, "google", "value") {
		t.Fatal("identity namespaces collide")
	}
}

func TestUnconfiguredAndMalformedRequests(t *testing.T) {
	r := chi.NewRouter()
	var disabled *Handler
	disabled.Routes(r)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/v1/auth/google", strings.NewReader(`{}`)))
	if w.Code != 503 {
		t.Fatal("unconfigured auth must fail closed")
	}
	e, _ := testEphemeral(t)
	h := &Handler{ephemeral: e}
	r = chi.NewRouter()
	h.Routes(r)
	for _, body := range []string{`{}`, `{"device_id":"abcdefghijklmnop","unknown":1}`, `{"device_id":"abcdefghijklmnop"} {}`, `{"device_id":"abcdefghijklmnop","phone":"+91123"}`} {
		w = httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/v1/auth/otp", strings.NewReader(body)))
		if w.Code != 400 {
			t.Fatalf("malformed request status %d", w.Code)
		}
	}
	_, err := Open(context.Background(), Config{JWTKey: base64.StdEncoding.EncodeToString(make([]byte, 32)), HMACKey: "weak"})
	if err == nil {
		t.Fatal("weak keys accepted")
	}
}
