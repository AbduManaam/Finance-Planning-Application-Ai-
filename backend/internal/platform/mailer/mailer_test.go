package mailer

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/config"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func fixture(t *testing.T) (*Service, *resend, string) {
	t.Helper()
	r := newResend("re_"+rand.Text(), "PayPlan <accounts@auth.payplan.test>", time.Second)
	// Tests never fall back to a live transport.
	r.client.Transport = transportFunc(func(*http.Request) (*http.Response, error) {
		t.Error("unexpected outbound request")
		return nil, ErrUnavailable
	})
	r.wait = func(context.Context, time.Duration) error { return nil }
	s, err := New(r, "https://payplan.test")
	if err != nil {
		t.Fatal(err)
	}
	var b [32]byte
	rand.Read(b[:])
	return s, r, base64.RawURLEncoding.EncodeToString(b[:])
}

func TestMailConfiguration(t *testing.T) {
	settings := map[string]string{
		"PAYPLAN_EMAIL_PROVIDER":          "resend",
		"PAYPLAN_RESEND_API_KEY":          "re_" + rand.Text(),
		"PAYPLAN_EMAIL_FROM_NAME":         "PayPlan",
		"PAYPLAN_EMAIL_FROM_ADDRESS":      "accounts@auth.payplan.in",
		"PAYPLAN_EMAIL_VERIFIED_DOMAIN":   "auth.payplan.in",
		"PAYPLAN_EMAIL_TRACKING_DISABLED": "true",
		"PAYPLAN_EMAIL_ACTION_ORIGIN":     "https://payplan.in",
		"PAYPLAN_EMAIL_TIMEOUT":           "2s",
	}
	get := func(k string) string { return settings[k] }
	service, err := load(config.EnvProduction, get)
	if err != nil || service.provider.(*resend).client.Timeout != 2*time.Second {
		t.Fatal("valid configuration rejected")
	}
	for key, bad := range map[string][]string{
		"PAYPLAN_EMAIL_PROVIDER":          {"", "mock", "smtp"},
		"PAYPLAN_RESEND_API_KEY":          {"", "placeholder", "re_" + strings.Repeat("a", 32), "re_" + rand.Text() + "\n"},
		"PAYPLAN_EMAIL_FROM_NAME":         {"", "PayPlan\r\nBcc: attacker@example.org"},
		"PAYPLAN_EMAIL_FROM_ADDRESS":      {"", "a@other.example", "a@evil-auth.payplan.in", "two@example.org,one@auth.payplan.in"},
		"PAYPLAN_EMAIL_VERIFIED_DOMAIN":   {"", "other.example"},
		"PAYPLAN_EMAIL_TRACKING_DISABLED": {"", "false", "yes"},
		"PAYPLAN_EMAIL_ACTION_ORIGIN":     {"", "http://payplan.in", "https://payplan.in.evil.test", "https://payplan.in@evil.test", "https://payplan.in/?data=1", "https://payplan.in#x", "https://staging.payplan.in", "https://payplan.in:444"},
		"PAYPLAN_EMAIL_TIMEOUT":           {"zero", "0s", "6s", "-1s"},
	} {
		orig := settings[key]
		for _, value := range bad {
			settings[key] = value
			if svc, err := load(config.EnvProduction, get); svc != nil || !errors.Is(err, ErrConfiguration) || err.Error() != ErrConfiguration.Error() {
				t.Fatalf("unsafe configuration for %s", key)
			}
		}
		settings[key] = orig
	}
	if svc, err := load(config.EnvDevelopment, func(string) string { return "" }); err != nil || svc != nil {
		t.Fatal("unconfigured development sender enabled")
	}
	if _, err := load(config.EnvTesting, get); !errors.Is(err, ErrConfiguration) {
		t.Fatal("production settings used for testing")
	}
}

func TestMailTemplates(t *testing.T) {
	s, r, raw := fixture(t)
	for kind, phrase := range map[Kind]string{Verification: "24 hours", ResetRequest: "20 minutes", ResetConfirmation: "was reset successfully"} {
		token := raw
		if kind == ResetConfirmation {
			token = ""
		}
		msg, err := s.render(kind, token)
		if err != nil || strings.Contains(msg.Subject, raw) {
			t.Fatal("unsafe template")
		}
		for _, body := range []string{msg.Text, msg.HTML} {
			if !strings.Contains(body, phrase) || !strings.Contains(body, "PayPlan") || strings.Contains(body, "<img") {
				t.Fatal("unexpected message copy")
			}
			if kind == ResetConfirmation {
				if strings.Contains(body, "#token") || strings.Contains(body, "https://") {
					t.Fatal("link in confirmation")
				}
			} else if !strings.Contains(body, "https://payplan.test/"+string(kind)+"#token="+raw) || strings.Contains(body, "?token=") {
				t.Fatal("incorrect action link")
			}
		}
		if !strings.Contains(msg.HTML, "viewport") || !strings.Contains(msg.HTML, "@media") {
			t.Fatal("missing mobile styles")
		}
	}
	var out bytes.Buffer
	if err := emailHTML.Execute(&out, content{Heading: "<script>", Button: "<img>", Link: "javascript:alert(1)", Note: "a & b"}); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(out.String(), "<script>") || strings.Contains(out.String(), "<img>") || strings.Contains(out.String(), `href="javascript:`) || !strings.Contains(out.String(), "a &amp; b") {
		t.Fatal("unsafe HTML escaping")
	}
	for _, bad := range []string{"", raw + "#x", raw[:42] + "B", raw[:42] + "<"} {
		if _, err := s.render(Verification, bad); !errors.Is(err, ErrMessage) {
			t.Fatal("unsafe token rendered")
		}
	}
	if _, err := s.render(ResetConfirmation, raw); !errors.Is(err, ErrMessage) {
		t.Fatal("token on confirmation")
	}
	if err := s.Send(t.Context(), uuid.New(), "recipient@example.org\r\nBcc:test@example.org", Verification, raw); !errors.Is(err, ErrMessage) {
		t.Fatal("recipient injection")
	}
	if !errors.Is(r.client.CheckRedirect(nil, nil), http.ErrUseLastResponse) {
		t.Fatal("redirects enabled")
	}
}

func reply(status int, body string) *http.Response {
	return &http.Response{StatusCode: status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}
}

func TestMailResendIdempotency(t *testing.T) {
	s, r, token := fixture(t)
	event := uuid.New()
	const to = "member@example.org"
	// Simulate provider acceptance followed by a lost response. Resend
	// deduplicates subsequent submissions by key and identical payload.
	accepted := map[string]string{}
	attempts := 0
	r.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
		attempts++
		defer func() { _ = req.Body.Close() }()
		if req.Method != "POST" || req.URL.String() != resendURL || req.Header.Get("Authorization") != "Bearer "+r.key || req.Header.Get("Content-Type") != "application/json" {
			t.Fatal("wrong provider request")
		}
		key := req.Header.Get("Idempotency-Key")
		if key != "payplan/verify-email/"+event.String() || strings.Contains(key, token) {
			t.Fatal("invalid idempotency key")
		}
		data, err := io.ReadAll(req.Body)
		if err != nil {
			t.Fatal("read simulated request")
		}
		var payload struct {
			From, Subject, HTML, Text string
			To                        []string
		}
		decoder := json.NewDecoder(bytes.NewReader(data))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&payload) != nil || payload.From != r.from || len(payload.To) != 1 || payload.To[0] != to || payload.Subject == "" || !strings.Contains(payload.Text, token) || !strings.Contains(payload.HTML, token) || bytes.Contains(data, []byte(r.key)) {
			t.Fatal("unexpected provider payload")
		}
		if previous, ok := accepted[key]; ok {
			if previous != string(data) {
				t.Fatal("changed retry payload")
			}
			return reply(200, `{"id":"`+event.String()+`"}`), nil
		}
		accepted[key] = string(data)
		return nil, errors.New(token + r.key)
	})
	for range 2 {
		if err := s.Send(t.Context(), event, to, Verification, token); err != nil {
			t.Fatal("retry failed")
		}
	}
	if attempts != 3 || len(accepted) != 1 {
		t.Fatal("duplicate delivery after lost response")
	}
}

func TestMailResendFailures(t *testing.T) {
	for _, tc := range []struct {
		status      int
		name, delay string
		want        error
		attempts    int
	}{
		{403, "validation_error", "", ErrRejected, 1},
		{302, "redirect", "", ErrRejected, 1},
		{409, "invalid_idempotent_request", "", ErrRejected, 1},
		{409, "concurrent_idempotent_requests", "", ErrUnavailable, 3},
		{429, "daily_quota_exceeded", "", ErrQuota, 1},
		{429, "monthly_quota_exceeded", "", ErrQuota, 1},
		{429, "rate_limit_exceeded", "1", ErrRateLimited, 3},
		{429, "rate_limit_exceeded", "120", ErrRateLimited, 1},
		{503, "server_error", "", ErrUnavailable, 3},
		{200, "malformed_success", "", ErrUnavailable, 3},
	} {
		t.Run(tc.name+tc.delay, func(t *testing.T) {
			s, r, raw := fixture(t)
			calls, waits := 0, 0
			r.wait = func(_ context.Context, d time.Duration) error {
				waits++
				if tc.delay == "1" && d != time.Second {
					t.Fatal("Retry-After ignored")
				}
				return nil
			}
			r.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
				_ = req.Body.Close()
				calls++
				res := reply(tc.status, `{"name":"`+tc.name+`","message":"`+r.key+raw+`"}`)
				if tc.delay != "" {
					res.Header.Set("Retry-After", tc.delay)
				}
				return res, nil
			})
			err := s.Send(t.Context(), uuid.New(), "member@example.org", ResetRequest, raw)
			if !errors.Is(err, tc.want) || err.Error() != tc.want.Error() || calls != tc.attempts || waits != calls-1 {
				t.Fatalf("unexpected result after %d attempts", calls)
			}
		})
	}
}

func TestMailTimeoutAndCancellation(t *testing.T) {
	s, r, token := fixture(t)
	r.client.Timeout = 15 * time.Millisecond
	attempts := 0
	r.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
		attempts++
		_ = req.Body.Close()
		<-req.Context().Done()
		return nil, req.Context().Err()
	})
	if err := s.Send(t.Context(), uuid.New(), "member@example.org", Verification, token); !errors.Is(err, ErrUnavailable) || attempts != 3 {
		t.Fatal("timeout retries not bounded")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := s.Send(ctx, uuid.New(), "member@example.org", Verification, token); !errors.Is(err, context.Canceled) || attempts != 3 {
		t.Fatal("cancelled request retried")
	}
	if err := sleepContext(ctx, time.Minute); !errors.Is(err, context.Canceled) {
		t.Fatal("retry wait ignored cancellation")
	}
}

func TestMailRedaction(t *testing.T) {
	s, r, token := fixture(t)
	m, err := s.render(Verification, token)
	if err != nil {
		t.Fatal(err)
	}
	m.To = "member@example.org"
	var out bytes.Buffer
	for _, v := range []any{m, r, s} {
		fmt.Fprintf(&out, "%+v %#v", v, v)
		slog.New(slog.NewJSONHandler(&out, nil)).Info("test", "value", v)
		if err := json.NewEncoder(&out).Encode(v); err != nil {
			t.Fatal(err)
		}
	}
	for _, secret := range []string{r.key, r.from, m.To, token} {
		if strings.Contains(out.String(), secret) {
			t.Fatal("secret in diagnostics")
		}
	}
}
