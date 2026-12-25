package mailer

import (
	"bytes"
	"context"
	"crypto/rand"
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

const (
	acceptedZoho  = `{"data":[{"code":"EM_104","message":"OK"}],"message":"OK","request_id":"synthetic"}`
	duplicateZoho = `{"code":"TM_7001","details":[{"code":"SM_158"}],"message":"Request Denied"}`
)

func zohoSettings(t *testing.T) {
	t.Helper()
	for k, v := range map[string]string{
		"PAYPLAN_EMAIL_PROVIDER":                  "zoho",
		"PAYPLAN_RESEND_API_KEY":                  "",
		"PAYPLAN_ZOHO_API_KEY":                    rand.Text(),
		"PAYPLAN_ZOHO_DC":                         "IN",
		"PAYPLAN_ZOHO_API_URL":                    "",
		"PAYPLAN_ZOHO_CONTENT_RETENTION_DISABLED": "true",
		"PAYPLAN_EMAIL_FROM_NAME":                 "PayPlan",
		"PAYPLAN_EMAIL_FROM_ADDRESS":              "accounts@auth-staging.payplan.in",
		"PAYPLAN_EMAIL_VERIFIED_DOMAIN":           "auth-staging.payplan.in",
		"PAYPLAN_EMAIL_TRACKING_DISABLED":         "true",
		"PAYPLAN_EMAIL_ACTION_ORIGIN":             "https://staging.payplan.in",
		"PAYPLAN_EMAIL_TIMEOUT":                   "1s",
	} {
		t.Setenv(k, v)
	}
}

func zohoFixture(t *testing.T) (*Service, *zoho, string) {
	t.Helper()
	zohoSettings(t)
	s, err := Load(config.EnvTesting)
	if err != nil || s == nil {
		t.Fatal("Zoho not selected")
	}
	z, ok := s.provider.(*zoho)
	if !ok || z.client.Timeout != time.Second {
		t.Fatal("wrong transport configuration")
	}
	if _, ok := z.client.Transport.(offlineZoho); !ok {
		t.Fatal("network transport enabled")
	}
	z.wait = func(context.Context, time.Duration) error { return nil }
	_, _, raw := fixture(t)
	return s, z, raw
}

func TestZohoOfflineOnly(t *testing.T) {
	s, z, raw := zohoFixture(t)
	if err := s.Send(t.Context(), uuid.New(), "recipient@example.org", Verification, raw); err != nil {
		t.Fatal(err)
	}
	if err := z.Send(t.Context(), Message{}); !errors.Is(err, ErrMessage) {
		t.Fatal("accepted empty message")
	}
	z.client.Transport = nil
	if err := s.Send(t.Context(), uuid.New(), "recipient@example.org", Verification, raw); !errors.Is(err, ErrConfiguration) {
		t.Fatal("default transport allowed")
	}
	for k, values := range map[string][]string{
		"PAYPLAN_ZOHO_API_KEY":                    {"", "short", "re_" + rand.Text(), "placeholder" + rand.Text(), strings.Repeat("x", 64), rand.Text() + "\r\n", "Zoho-enczapikey " + rand.Text()},
		"PAYPLAN_ZOHO_DC":                         {"", "US", "in"},
		"PAYPLAN_ZOHO_API_URL":                    {"https://cpaas.zoho.com/v1.1/email", "http://cpaas.zoho.in/v1.1/email", zohoURL + "?foo", "https://cpaas.zoho.in@other.test/v1.1/email"},
		"PAYPLAN_RESEND_API_KEY":                  {"re_" + rand.Text()},
		"PAYPLAN_EMAIL_FROM_ADDRESS":              {"mail@payplan.in"},
		"PAYPLAN_EMAIL_VERIFIED_DOMAIN":           {"auth.payplan.in"},
		"PAYPLAN_EMAIL_TRACKING_DISABLED":         {"false", ""},
		"PAYPLAN_ZOHO_CONTENT_RETENTION_DISABLED": {"false", ""},
		"PAYPLAN_EMAIL_ACTION_ORIGIN":             {"https://payplan.in", "http://staging.payplan.in"},
		"PAYPLAN_EMAIL_TIMEOUT":                   {"249ms", "5001ms"},
	} {
		t.Run(k, func(t *testing.T) {
			for _, v := range values {
				t.Setenv(k, v)
				if got, err := Load(config.EnvDevelopment); got != nil || !errors.Is(err, ErrConfiguration) {
					t.Fatal("unsafe configuration accepted")
				}
			}
		})
	}
	t.Setenv("PAYPLAN_ZOHO_API_URL", zohoURL)
	if got, err := Load(config.EnvDevelopment); got == nil || err != nil {
		t.Fatal("IN configuration rejected")
	}
	t.Setenv("PAYPLAN_EMAIL_FROM_ADDRESS", "accounts@auth.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_VERIFIED_DOMAIN", "auth.payplan.in")
	t.Setenv("PAYPLAN_EMAIL_ACTION_ORIGIN", "https://payplan.in")
	if got, err := Load(config.EnvProduction); got != nil || !errors.Is(err, ErrConfiguration) {
		t.Fatal("Zoho production hold bypassed")
	}
}

func TestZohoSubmission(t *testing.T) {
	s, z, raw := zohoFixture(t)
	event := uuid.New()
	const to = "member@example.org"
	var previous []byte
	seen := map[string]bool{}
	for _, kind := range []Kind{Verification, ResetRequest, ResetConfirmation} {
		token := raw
		if kind == ResetConfirmation {
			token = ""
		}
		m, err := s.render(kind, token)
		if err != nil {
			t.Fatal(err)
		}
		calls := 0
		z.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
			calls++
			if req.Method != "POST" || req.URL.String() != "https://cpaas.zoho.in/v1.1/email" || req.GetBody != nil ||
				req.Header.Get("Authorization") != "Zoho-enczapikey "+z.key || req.Header.Get("Content-Type") != "application/json" ||
				req.Header.Get("Accept") != "application/json" || req.Header.Get("Idempotency-Key") != "" {
				t.Fatal("incorrect India request")
			}
			body, err := io.ReadAll(req.Body)
			_ = req.Body.Close()
			var msg struct {
				From                        zohoAddress
				To                          []zohoRecipient
				Subject, HTMLBody, TextBody string
				Opens                       *bool  `json:"track_opens"`
				Clicks                      *bool  `json:"track_clicks"`
				Key                         string `json:"idempotency_key"`
			}
			dec := json.NewDecoder(bytes.NewReader(body))
			dec.DisallowUnknownFields()
			if err != nil || dec.Decode(&msg) != nil || msg.From.Address != "accounts@auth-staging.payplan.in" || msg.From.Name != "PayPlan" ||
				len(msg.To) != 1 || msg.To[0].Email.Address != to || msg.Subject != m.Subject || msg.HTMLBody != m.HTML || msg.TextBody != m.Text ||
				msg.Opens == nil || *msg.Opens || msg.Clicks == nil || *msg.Clicks || len(msg.Key) != 64 || bytes.Contains(body, []byte(z.key)) {
				t.Fatal("invalid request body or tracking flags")
			}
			if calls == 1 {
				if seen[msg.Key] {
					t.Fatal("key shared across different kinds")
				}
				seen[msg.Key] = true
				previous = body
				return nil, context.DeadlineExceeded
			}
			if !bytes.Equal(previous, body) {
				t.Fatal("delivery changed on retry or replica")
			}
			if calls == 2 {
				return reply(201, acceptedZoho), nil
			}
			return reply(400, duplicateZoho), nil
		})
		if err = s.Send(t.Context(), event, to, kind, token); err != nil || calls != 2 {
			t.Fatal("retry did not succeed")
		}
		other, err := Load(config.EnvTesting)
		if err != nil {
			t.Fatal(err)
		}
		other.provider.(*zoho).client.Transport = z.client.Transport
		if err = other.Send(t.Context(), event, to, kind, token); !errors.Is(err, ErrUnavailable) || calls != 3 {
			t.Fatal("duplicate treated as accepted or retried")
		}
	}
}

func TestZohoOutcomes(t *testing.T) {
	for _, tc := range []struct {
		name        string
		status      int
		body, after string
		want        error
		attempts    int
	}{
		{"rate", 429, "", "1", ErrRateLimited, 3},
		{"long wait", 429, "", "3", ErrRateLimited, 1},
		{"invalid wait", 429, "", "invalid", ErrRateLimited, 1},
		{"expired credits", 400, `{"error":{"code":"TM_3501","details":[{"code":"LE_101"}]}}`, "", ErrQuota, 1},
		{"exhausted", 500, `{"data":{"error_code":"TM_5001"}}`, "", ErrQuota, 1},
		{"trial", 429, `{"code":"TM_3601","details":[{"code":"SM_133"}]}`, "", ErrQuota, 1},
		{"daily", 429, `{"details":[{"code":"SMI_115"}]}`, "", ErrQuota, 1},
		{"domain", 400, `{"data":{"error_code":"TM_4001"}}`, "", ErrRejected, 1},
		{"authentication", 401, "", "", ErrRejected, 1},
		{"redirect", 307, "", "", ErrRejected, 1},
		{"redirect GET", 302, "", "", ErrRejected, 1},
		{"outage", 503, "", "", ErrUnavailable, 3},
		{"408", 408, "", "", ErrUnavailable, 3},
		{"ambiguous status", 200, acceptedZoho, "", ErrUnavailable, 1},
		{"missing receipt", 201, `{"message":"OK"}`, "", ErrUnavailable, 1},
		{"wrong code", 201, strings.Replace(acceptedZoho, "EM_104", "other", 1), "", ErrUnavailable, 1},
		{"truncated", 201, "{", "", ErrUnavailable, 1},
		{"oversize", 201, strings.Repeat("x", maxReply+1), "", ErrUnavailable, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, z, raw := zohoFixture(t)
			calls := 0
			z.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
				calls++
				if req.URL.String() != zohoURL {
					t.Fatal("followed redirect or used fallback")
				}
				r := reply(tc.status, tc.body)
				r.Header.Set("Retry-After", tc.after)
				r.Header.Set("Location", "https://other.test/")
				return r, nil
			})
			z.wait = func(_ context.Context, d time.Duration) error {
				if d <= 0 || d > maxWait || (tc.after == "1" && d != time.Second) {
					t.Fatal("incorrect retry delay")
				}
				return nil
			}
			if err := s.Send(t.Context(), uuid.New(), "member@example.org", ResetRequest, raw); !errors.Is(err, tc.want) || calls != tc.attempts {
				t.Fatalf("unexpected outcome %v after %d attempts", err, calls)
			}
		})
	}
}

func TestZohoTimeoutAndExpiry(t *testing.T) {
	s, z, raw := zohoFixture(t)
	send := func(ctx context.Context) error {
		return s.Send(ctx, uuid.New(), "member@example.org", Verification, raw)
	}
	calls := 0
	z.client.Timeout = 10 * time.Millisecond
	z.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
		calls++
		<-req.Context().Done()
		return nil, req.Context().Err()
	})
	if err := send(t.Context()); !errors.Is(err, ErrUnavailable) || calls != 3 {
		t.Fatal("unbounded request timeout")
	}
	ctx, cancel := context.WithTimeout(t.Context(), -time.Second)
	defer cancel()
	if err := send(ctx); !errors.Is(err, context.DeadlineExceeded) || calls != 3 {
		t.Fatal("expired action attempted")
	}
	ctx, stop := context.WithTimeout(t.Context(), time.Second)
	defer stop()
	z.client.Transport = transportFunc(func(*http.Request) (*http.Response, error) {
		calls++
		r := reply(429, "")
		r.Header.Set("Retry-After", "2")
		return r, nil
	})
	z.wait = func(context.Context, time.Duration) error { t.Fatal("backoff beyond expiry"); return nil }
	if err := send(ctx); !errors.Is(err, context.DeadlineExceeded) || calls != 4 {
		t.Fatal("retried expiring action")
	}
}

func TestZohoRedactionAndAmbiguity(t *testing.T) {
	s, z, raw := zohoFixture(t)
	const to = "private@example.org"
	secret := z.key + to + raw
	calls := 0
	z.client.Transport = transportFunc(func(*http.Request) (*http.Response, error) {
		calls++
		if calls == 1 {
			return nil, errors.New(secret)
		}
		return reply(400, secret), nil
	})
	err := s.Send(t.Context(), uuid.New(), to, Verification, raw)
	if !errors.Is(err, ErrUnavailable) || calls != 2 {
		t.Fatal("ambiguous submission treated as definite")
	}
	var logs bytes.Buffer
	slog.New(slog.NewJSONHandler(&logs, nil)).Error("simulated failure", "provider", z, "error", err)
	for _, value := range []string{z.key, raw, to} {
		if strings.Contains(logs.String()+fmt.Sprintf("%v %#v %+v", err, z, z), value) {
			t.Fatal("sensitive diagnostics")
		}
	}
}
