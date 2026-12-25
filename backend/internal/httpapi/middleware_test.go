package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"payplan/backend/internal/platform/redis"
)

type limitFunc func(context.Context, string) (redis.RateDecision, error)

func (f limitFunc) Allow(ctx context.Context, ip string) (redis.RateDecision, error) {
	return f(ctx, ip)
}

var allowAll = limitFunc(func(context.Context, string) (redis.RateDecision, error) {
	return redis.RateDecision{Allowed: true}, nil
})

type testRoutes func(chi.Router)

func (f testRoutes) MountRoutes(r chi.Router) { f(r) }

func serve(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func checkFailure(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var body struct {
		Error struct {
			Code string
			ID   string `json:"request_id"`
		}
	}
	if rec.Code != status || json.Unmarshal(rec.Body.Bytes(), &body) != nil || body.Error.Code != code ||
		body.Error.ID == "" || body.Error.ID != rec.Header().Get("X-Request-ID") ||
		rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatalf("invalid error or missing security headers, status %d, expected %d %s", rec.Code, status, code)
	}
}

func TestMiddlewareOrderAndLimits(t *testing.T) {
	const origin = "https://admin.example.org"
	var calls, handlers int
	var id string
	decision := redis.RateDecision{Allowed: true}
	var limitErr error
	h := NewRouter(Dependencies{
		MaxBodyBytes: 4, AllowedOrigins: []string{origin},
		TrustedProxies: []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24")},
		Limiter: limitFunc(func(ctx context.Context, ip string) (redis.RateDecision, error) {
			calls++
			id = middleware.GetReqID(ctx)
			if id == "" || ip != "198.51.100.7" || ClientIP(ctx).String() != ip {
				t.Fatal("limiter did not receive validated client and request ID")
			}
			return decision, limitErr
		}),
		Identity: testRoutes(func(v chi.Router) {
			v.Post("/data", func(w http.ResponseWriter, r *http.Request) {
				handlers++
				raw, err := io.ReadAll(r.Body)
				if err != nil || string(raw) != "1234" || w.Header().Get("X-Request-ID") != id ||
					r.Header.Get("X-Forwarded-For") != "" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
					t.Fatal("invalid request or middleware order")
				}
				w.WriteHeader(http.StatusNoContent)
			})
		}),
	})
	post := func(body string, chunked bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/v1/data", strings.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-Forwarded-For", "198.51.100.7")
		if chunked {
			req.ContentLength = -1
			req.TransferEncoding = []string{"chunked"}
		}
		return serve(h, req)
	}
	for _, chunked := range []bool{false, true} {
		if post("1234", chunked).Code != 204 {
			t.Fatal("exact limit was rejected")
		}
		checkFailure(t, post("12345", chunked), 413, "PAYLOAD_TOO_LARGE")
	}
	decision = redis.RateDecision{RetryAfter: time.Second + time.Millisecond}
	rec := post("oversized", true)
	checkFailure(t, rec, 429, "RATE_LIMITED")
	if rec.Header().Get("Retry-After") != "2" || rec.Header().Get("Access-Control-Allow-Origin") != origin {
		t.Fatal("missing rounded retry or CORS response")
	}
	decision.RetryAfter = time.Millisecond
	if rec := post("", false); rec.Header().Get("Retry-After") != "1" {
		t.Fatal("subsecond delay must round up")
	}
	limitErr = redis.ErrRateLimitCapacity
	checkFailure(t, post("", false), 503, "SERVICE_UNAVAILABLE")
	if handlers != 2 || calls != 7 {
		t.Fatalf("unexpected handlers=%d limiter=%d", handlers, calls)
	}
}

func TestForwardedAddressTrust(t *testing.T) {
	trusted := []netip.Prefix{netip.MustParsePrefix("10.1.0.0/16"), netip.MustParsePrefix("2001:db8:1::/48")}
	for _, tc := range []struct{ peer, chain, want string }{
		{"192.0.2.10:80", "203.0.113.42", "192.0.2.10"},
		{"[::ffff:192.0.2.10]:80", "203.0.113.42", "192.0.2.10"},
		{"10.1.0.8:80", "203.0.113.42, 192.0.2.10, 10.1.0.4", "192.0.2.10"},
		{"[2001:db8:1::1]:80", "2001:db8:2::1", "2001:db8:2::1"},
		{"10.1.0.8:80", "", "10.1.0.8"},
		{"10.1.0.8:80", "203.0.113.42, unknown", ""},
		{"10.1.0.8:80", "fe80::1%eth0", ""},
		{"10.1.0.8:80", strings.Repeat("10.1.0.4,", 16) + "10.1.0.3", ""},
		{"malformed", "203.0.113.42", ""},
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = tc.peer
		if tc.chain != "" {
			r.Header.Set("X-Forwarded-For", tc.chain)
		}
		r.Header.Set("Forwarded", "for=203.0.113.254")
		r.Header.Set("X-Real-IP", "203.0.113.254")
		ip, ok := resolveIP(r, trusted)
		if ok != (tc.want != "") || (ok && ip.String() != tc.want) {
			t.Fatal("incorrect proxy trust boundary")
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/v1/ping", nil)
	r.RemoteAddr = "10.1.0.8:80"
	r.Header.Add("X-Forwarded-For", "192.0.2.1")
	r.Header.Add("X-Forwarded-For", "192.0.2.2")
	h := NewRouter(Dependencies{TrustedProxies: trusted, Identity: stubRegistrar{}, Limiter: allowAll})
	checkFailure(t, serve(h, r), 400, "INVALID_CLIENT_ADDRESS")
}

func TestCORSAndProbeExemptions(t *testing.T) {
	const origin = "https://admin.example.org"
	h := NewRouter(Dependencies{Identity: stubRegistrar{}, Database: stubReady{}, AllowedOrigins: []string{origin}})
	for _, path := range []string{"/healthz", "/readyz"} {
		r := httptest.NewRequest(http.MethodGet, path, nil)
		r.Header.Set("Origin", "https://unapproved.example.org")
		if rec := serve(h, r); rec.Code != 200 || rec.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("probe changed or exposed through CORS")
		}
	}
	for _, tc := range []struct {
		origin, method, headers string
		status                  int
	}{
		{origin, "POST", "content-type, Authorization", 204},
		{origin, "TRACE", "", 403},
		{origin, "POST", "X-Forwarded-For", 403},
		{origin + ".evil", "POST", "Content-Type", 403},
		{"null", "POST", "", 403},
	} {
		r := httptest.NewRequest(http.MethodOptions, "/v1/ping", nil)
		r.Header.Set("Origin", tc.origin)
		r.Header.Set("Access-Control-Request-Method", tc.method)
		if tc.headers != "" {
			r.Header.Set("Access-Control-Request-Headers", tc.headers)
		}
		rec := serve(h, r)
		if rec.Code != tc.status || (rec.Header().Get("Access-Control-Allow-Origin") == origin) != (tc.status == 204) ||
			rec.Header().Get("Access-Control-Allow-Credentials") != "" {
			t.Fatal("incorrect preflight decision")
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/v1/ping", nil)
	r.Header.Set("Origin", origin+".evil")
	checkFailure(t, serve(h, r), 403, "ORIGIN_DENIED")
	r.Header.Del("Origin")
	checkFailure(t, serve(h, r), 503, "SERVICE_UNAVAILABLE")
}

func TestPartialResponsePanic(t *testing.T) {
	var logs bytes.Buffer
	h := NewRouter(Dependencies{
		Logger: slog.New(slog.NewJSONHandler(&logs, nil)), Limiter: allowAll,
		Identity: testRoutes(func(v chi.Router) {
			v.Get("/partial", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusOK)
				panic("private-sentinel")
			})
		}),
	})
	rec := httptest.NewRecorder()
	defer func() {
		abort, _ := recover().(error)
		if !errors.Is(abort, http.ErrAbortHandler) || rec.Body.Len() != 0 ||
			strings.Contains(logs.String(), "private-sentinel") || !strings.Contains(logs.String(), `"panic":true`) {
			t.Fatal("partial response was not safely aborted")
		}
	}()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/partial", nil))
}

func TestPrivateRequestLoggingAndRecovery(t *testing.T) {
	var logs bytes.Buffer
	const private = "private-sentinel"
	h := NewRouter(Dependencies{
		Logger: slog.New(slog.NewJSONHandler(&logs, nil)), Limiter: allowAll,
		Identity: testRoutes(func(v chi.Router) {
			v.Post("/test/{id}", func(http.ResponseWriter, *http.Request) {
				panic(errors.New(private))
			})
		}),
	})
	var previous string
	for range 2 {
		r := httptest.NewRequest(http.MethodPost, "/v1/test/"+private+"?token="+private, strings.NewReader(private))
		for _, name := range []string{"Authorization", "Cookie", "X-Request-ID", "User-Agent", "Referer"} {
			r.Header.Set(name, private)
		}
		rec := serve(h, r)
		checkFailure(t, rec, 500, "INTERNAL_ERROR")
		id := rec.Header().Get("X-Request-ID")
		var line struct {
			ID     string `json:"request_id"`
			Status int
			Route  string
			Panic  bool
		}
		if strings.Contains(logs.String()+rec.Body.String()+id, private) || strings.Contains(logs.String(), "192.0.2.1") ||
			json.Unmarshal(logs.Bytes(), &line) != nil || line.Status != 500 || line.ID != id || line.Route != "/v1/test/{id}" ||
			!line.Panic || id == previous {
			t.Fatal("request ID, recovery or log privacy failure")
		}
		previous = id
		logs.Reset()
	}
}
