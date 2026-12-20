package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/redis"
)

type registerLimit func(string) (redis.RateDecision, error)

func (f registerLimit) Allow(_ context.Context, s string) (redis.RateDecision, error) { return f(s) }

func registrationRouter(t *testing.T, reg Registration, logs *bytes.Buffer) (*Module, http.Handler) {
	t.Helper()
	m, err := NewModule(Dependencies{Clock: clock.System{}, Registration: reg})
	if err != nil {
		t.Fatal(err)
	}
	h := httpapi.NewRouter(httpapi.Dependencies{
		Logger: slog.New(slog.NewJSONHandler(logs, nil)), Identity: m,
		Limiter: registerLimit(func(string) (redis.RateDecision, error) { return redis.RateDecision{Allowed: true}, nil }),
	})
	return m, h
}

func registrationRequest(h http.Handler, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "/v1/auth/register", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestRegisterValidation(t *testing.T) {
	var logs bytes.Buffer
	block := registerLimit(func(string) (redis.RateDecision, error) {
		t.Fatal("invalid input reached registration quota")
		return redis.RateDecision{}, nil
	})
	_, h := registrationRouter(t, Registration{Store: &Store{}, Subnet: block}, &logs)
	p := rand.Text()
	for _, tc := range []struct {
		body   string
		code   int
		reason string
	}{
		{`{}`, 422, "required"},
		{`{"email":"person@example.org"}`, 422, "required"},
		{fmt.Sprintf(`{"password":%q}`, p), 422, "required"},
		{fmt.Sprintf(`{"email":"a@localhost","password":%q}`, p), 422, "invalid_format"},
		{fmt.Sprintf(`{"email":"Someone <bad@example.org>","password":%q}`, p), 422, "invalid_format"},
		{fmt.Sprintf(`{"email":"a@example.org,b@example.org","password":%q}`, p), 422, "invalid_format"},
		{fmt.Sprintf(`{"email":"%s@example.org","password":%q}`, strings.Repeat("a", 310), p), 422, "max_length_320"},
		{fmt.Sprintf(`{"email":"%s@example.org","password":%q}`, strings.Repeat("ﬃ", 110), p), 422, "invalid_format"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q}`, p[:9]), 422, "min_length_10"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q}`, strings.Repeat("🌱", 129)), 422, "max_length_128"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q,"preferred_locale":"fr"}`, p), 422, "invalid_choice"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q,"preferred_locale":""}`, p), 422, "invalid_choice"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q,"email_verified":true}`, p), 400, "MALFORMED_JSON"},
		{fmt.Sprintf(`{"email":"person@example.org","password":%q,"role":"admin"}`, p), 400, "MALFORMED_JSON"},
		{`{"email":"person@example.org","password":null}`, 400, "MALFORMED_JSON"},
		{`{"email":"person@example.org","password":1234567890}`, 400, "MALFORMED_JSON"},
		{`{"email":"a@example.org","email":"b@example.org"}`, 400, "MALFORMED_JSON"},
		{`{} {}`, 400, "MALFORMED_JSON"},
	} {
		rec := registrationRequest(h, tc.body)
		if rec.Code != tc.code || !strings.Contains(rec.Body.String(), tc.reason) {
			t.Errorf("expected %d %s, got %d", tc.code, tc.reason, rec.Code)
		}
		for _, secret := range []string{p[:9], "@example.org", "Someone"} {
			if strings.Contains(logs.String()+rec.Body.String(), secret) {
				t.Fatal("validation disclosed input")
			}
		}
	}
}

func TestRegisterQuotaOrderAndCapacity(t *testing.T) {
	var logs bytes.Buffer
	var steps []string
	deny := ""
	p := rand.Text()
	limit := func(name string) registerLimit {
		return func(s string) (redis.RateDecision, error) {
			steps = append(steps, name)
			if name == "subnet" && s != "192.0.2.1" || name != "subnet" && s != "alice@example.org" {
				t.Fatal("incorrect quota subject")
			}
			if name == deny {
				return redis.RateDecision{RetryAfter: 1500 * time.Millisecond}, nil
			}
			if deny == "outage" && name == "cooldown" {
				return redis.RateDecision{}, redis.ErrRateLimitUnavailable
			}
			return redis.RateDecision{Allowed: true}, nil
		}
	}
	reg := Registration{Store: &Store{}, Subnet: limit("subnet"), Cooldown: limit("cooldown"), Daily: limit("daily")}
	m, h := registrationRouter(t, reg, &logs)
	var borrowed []byte
	m.hash = func(_ context.Context, b []byte) (password.Digest, error) {
		steps = append(steps, "hash")
		if string(b) != p {
			t.Fatal("password changed")
		}
		borrowed = b
		return password.Digest{}, password.ErrBusy
	}
	body := fmt.Sprintf(`{"email":" Ａlice@Example.ORG ","password":%q,"preferred_locale":"hi"}`, p)
	for _, tc := range []struct {
		stop, want string
		status     int
	}{
		{"subnet", "subnet", 429}, {"cooldown", "subnet cooldown", 429}, {"daily", "subnet cooldown daily", 429},
		{"outage", "subnet cooldown", 503}, {"", "subnet cooldown daily hash", 503},
	} {
		deny = tc.stop
		steps = nil
		rec := registrationRequest(h, body)
		if rec.Code != tc.status || strings.Join(steps, " ") != tc.want {
			t.Fatalf("unexpected status %d or execution order %v", rec.Code, steps)
		}
		if rec.Code == 429 && rec.Header().Get("Retry-After") != "2" {
			t.Fatal("retry delay not rounded up")
		}
		if strings.Contains(rec.Body.String()+logs.String(), p) {
			t.Fatal("secret exposed")
		}
	}
	if len(borrowed) == 0 || !bytes.Equal(borrowed, make([]byte, len(borrowed))) {
		t.Fatal("password buffer retained")
	}
}

func TestRegisterMissingStore(t *testing.T) {
	_, h := registrationRouter(t, Registration{}, new(bytes.Buffer))
	rec := registrationRequest(h, fmt.Sprintf(`{"email":"person@example.org","password":%q}`, rand.Text()))
	if rec.Code != 503 {
		t.Fatal("missing dependency did not fail closed")
	}
}
