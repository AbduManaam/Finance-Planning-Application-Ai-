package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strconv"
	"sync"
	"testing"
	"time"

	goredis "github.com/redis/go-redis/v9"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/internal/platform/tokens"
)

func TestProductionServerRejectsInvalidSigningKey(t *testing.T) {
	sharedTestKey(t)
	t.Setenv("PAYPLAN_JWT_PRIVATE_KEY", "")
	cfg := testHTTPConfig()
	cfg.Env = config.EnvProduction
	srv, err := buildServer(cfg, okChecker{}, migStub{}, &redis.Client{}, slog.New(slog.DiscardHandler))
	if srv != nil || !errors.Is(err, tokens.ErrConfiguration) {
		t.Fatal("production startup did not reject a missing signing key")
	}
}

func middlewareServer(t *testing.T, trusted bool) (http.Handler, *redis.Client) {
	t.Helper()
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	cfg := testHTTPConfig()
	cfg.Env = config.EnvTesting
	cfg.Security.APIRequestsPerMinute = 6
	cfg.Security.TrustProxyHeaders = trusted
	cfg.Security.TrustedProxies = []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24")}
	cfg.Redis = config.RedisConfig{URL: raw, PoolSize: 8, DialTimeout: time.Second,
		ReadTimeout: 250 * time.Millisecond, WriteTimeout: 250 * time.Millisecond}
	client, err := redis.New(cfg.Redis, cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := client.Close(); err != nil {
			t.Error(err)
		}
	})
	// Exercise production middleware policy with an isolated test transport.
	// The live Redis service uses loopback TCP, not production TLS.
	cfg.Env = config.EnvProduction
	srv, err := buildServer(cfg, okChecker{}, migStub{}, client, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	return srv.Handler, client
}

func sharedTestKey(t *testing.T) {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("PAYPLAN_JWT_ISSUER", "https://api.example.org")
	t.Setenv("PAYPLAN_JWT_ACTIVE_KID", "test")
	t.Setenv("PAYPLAN_JWT_PRIVATE_KEY", base64.StdEncoding.EncodeToString(priv))
	t.Setenv("PAYPLAN_JWT_VERIFY_KEYS", fmt.Sprintf(`{"test":%q}`, base64.StdEncoding.EncodeToString(pub)))
	key := make([]byte, 32)
	rand.Read(key)
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", base64.StdEncoding.EncodeToString(key))
	rand.Read(key)
	t.Setenv("PAYPLAN_DEVICE_HMAC_KEY", base64.StdEncoding.EncodeToString(key))
}

func hitAPI(h http.Handler, path, forwarded string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.RemoteAddr = "192.0.2.9:9000"
	req.Header.Set("X-Forwarded-For", forwarded)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func checkAPIEnvelope(t *testing.T, rec *httptest.ResponseRecorder, code string) {
	t.Helper()
	var envelope struct {
		Error map[string]string `json:"error"`
	}
	if json.Unmarshal(rec.Body.Bytes(), &envelope) != nil || len(envelope.Error) != 3 ||
		envelope.Error["code"] != code || envelope.Error["message"] == "" ||
		envelope.Error["request_id"] == "" || envelope.Error["request_id"] != rec.Header().Get("X-Request-ID") {
		t.Fatalf("invalid %s envelope", code)
	}
}

func TestIntegrationHTTPDistributedQuota(t *testing.T) {
	sharedTestKey(t)
	a, _ := middlewareServer(t, false)
	b, _ := middlewareServer(t, false)
	handlers := []http.Handler{a, b}
	const attempts = 24
	start := make(chan struct{})
	results := make(chan *httptest.ResponseRecorder, attempts)
	var wg sync.WaitGroup
	for i := range attempts {
		wg.Go(func() {
			<-start
			// An untrusted peer cannot rotate apparent subnets to evade the quota.
			results <- hitAPI(handlers[i%2], "/v1/missing", fmt.Sprintf("10.0.%d.1", i))
		})
	}
	close(start)
	wg.Wait()
	close(results)
	admitted := 0
	for r := range results {
		switch r.Code {
		case http.StatusNotFound: // Admitted to Chi. No production test route is needed.
			checkAPIEnvelope(t, r, "NOT_FOUND")
			admitted++
		case http.StatusTooManyRequests:
			checkAPIEnvelope(t, r, "RATE_LIMITED")
			seconds, err := strconv.Atoi(r.Header().Get("Retry-After"))
			if err != nil || seconds < 1 || seconds > 60 {
				t.Fatal("invalid Retry-After")
			}
		default:
			t.Fatalf("unexpected status %d", r.Code)
		}
	}
	if admitted != 6 {
		t.Fatalf("admitted %d of %d, want 6", admitted, attempts)
	}
	proxied, _ := middlewareServer(t, true)
	if r := hitAPI(proxied, "/v1/missing", "198.51.100.8"); r.Code != 404 {
		t.Fatal("trusted proxy did not reach an independent quota")
	}
	for _, path := range []string{"/healthz", "/readyz"} {
		if r := hitAPI(a, path, ""); r.Code != http.StatusOK {
			t.Fatal("rate limiter blocked a probe")
		}
	}
}

func TestIntegrationHTTPRedisUnavailable(t *testing.T) {
	if os.Getenv("PAYPLAN_TEST_REDIS_EXCLUSIVE") != "1" {
		t.Skip("requires exclusive disposable Redis")
	}
	sharedTestKey(t)
	h, client := middlewareServer(t, false)
	if err := client.Ping(t.Context()); err != nil {
		t.Fatal(err)
	}
	opts, err := goredis.ParseURL(os.Getenv("PAYPLAN_TEST_REDIS_URL"))
	if err != nil {
		t.Fatal("invalid test URL")
	}
	control := goredis.NewClient(opts)
	defer func() { _ = control.Close() }()
	if err := control.ClientPause(t.Context(), 1500*time.Millisecond).Err(); err != nil {
		t.Fatal("could not pause disposable Redis")
	}
	start := time.Now()
	rec := hitAPI(h, "/v1/missing", "")
	if rec.Code != 503 || rec.Header().Get("Retry-After") != "" || time.Since(start) > time.Second {
		t.Fatal("expected bounded fail-closed response")
	}
	checkAPIEnvelope(t, rec, "SERVICE_UNAVAILABLE")
	if hitAPI(h, "/healthz", "").Code != 200 {
		t.Fatal("liveness changed during outage")
	}
	deadline := time.Now().Add(5 * time.Second)
	for client.Ping(t.Context()) != nil {
		if time.Now().After(deadline) {
			t.Fatal("Redis did not recover")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if hitAPI(h, "/v1/missing", "").Code != 404 {
		t.Fatal("API did not recover")
	}
}
