package main

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"

	"payplan/backend/internal/config"
)

type okChecker struct{}

func (okChecker) Ping(context.Context) error { return nil }

type migStub struct{ err error }

func (m migStub) VerifyReady(context.Context) error { return m.err }

func testHTTPConfig() config.Config {
	return config.Config{
		Env:      config.EnvDevelopment,
		Security: config.SecurityConfig{RateLimitFailClosed: true, APIRequestsPerMinute: 60},
		HTTPConfig: config.HTTPConfig{
			Addr:              ":9090",
			ShutdownTimeout:   10 * time.Second,
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       15 * time.Second,
			WriteTimeout:      30 * time.Second,
			IdleTimeout:       60 * time.Second,
			MaxBodyBytes:      1 << 20,
		},
	}
}

func TestBuildServerPreservesTimeoutsAndHealthz(t *testing.T) {
	cfg := testHTTPConfig()
	srv, err := buildServer(cfg, nil, nil, nil, nil)
	if err != nil {
		t.Fatal(err)
	}

	if srv.Addr != ":9090" {
		t.Fatalf("Addr = %q, want :9090", srv.Addr)
	}
	if srv.ReadHeaderTimeout != 5*time.Second ||
		srv.ReadTimeout != 15*time.Second ||
		srv.WriteTimeout != 30*time.Second ||
		srv.IdleTimeout != 60*time.Second {
		t.Fatalf("unexpected server timeouts: %+v", srv)
	}

	rec := httptest.NewRecorder()
	srv.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != `{"status":"ok"}` {
		t.Fatalf("GET /healthz = (%d, %q), want (200, {\"status\":\"ok\"})", rec.Code, rec.Body.String())
	}

	recReady := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recReady, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recReady.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET /readyz without DB = %d, want 503", recReady.Code)
	}

	srvMissingMig, err := buildServer(cfg, okChecker{}, migStub{err: errors.New("pending")}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	recMissingMig := httptest.NewRecorder()
	srvMissingMig.Handler.ServeHTTP(recMissingMig, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recMissingMig.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET /readyz with pending migrations = %d, want 503", recMissingMig.Code)
	}

	srvReady, err := buildServer(cfg, okChecker{}, migStub{}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	recReadyOK := httptest.NewRecorder()
	srvReady.Handler.ServeHTTP(recReadyOK, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recReadyOK.Code != http.StatusOK {
		t.Fatalf("GET /readyz with healthy DB and migrations = %d, want 200", recReadyOK.Code)
	}
}

func TestBuildServerRequiresRedisProbeInProduction(t *testing.T) {
	cfg := testHTTPConfig()
	cfg.Env = config.EnvProduction
	if _, err := buildServer(cfg, okChecker{}, migStub{}, nil, nil); err == nil {
		t.Fatal("production server accepted a missing Redis probe")
	}
}

func TestServerWithoutRedisAndTransportLogging(t *testing.T) {
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", "")
	var logs bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&logs, nil))
	cfg := testHTTPConfig()
	srv, err := buildServer(cfg, nil, nil, nil, log)
	if err != nil {
		t.Fatal(err)
	}
	srv.ErrorLog.Println("private-sentinel")
	rec := httptest.NewRecorder()
	srv.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/missing?token=private-sentinel", nil))
	if rec.Code != 503 || bytes.Contains(logs.Bytes(), []byte("private-sentinel")) || !bytes.Contains(logs.Bytes(), []byte("HTTP transport error")) {
		t.Fatal("unexpected failure policy or unsafe transport logging")
	}
	cfg.Security.RateLimitFailClosed = false
	srv, err = buildServer(cfg, nil, nil, nil, log)
	if err != nil {
		t.Fatal(err)
	}
	rec = httptest.NewRecorder()
	srv.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/missing", nil))
	if rec.Code != 404 {
		t.Fatal("explicit development fallback did not admit a request")
	}
}

func TestRunArgsAndMigrateValidation(t *testing.T) {
	var out bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&out, nil))

	if err := runArgs([]string{"bogus"}, log, nil, &out); err == nil {
		t.Fatal("expected error for unknown subcommand")
	}
	if err := runMigrate(context.Background(), nil, testHTTPConfig(), fstest.MapFS{}, &out); err == nil {
		t.Fatal("expected usage error for missing migrate subcommand")
	}
	if err := runMigrate(context.Background(), []string{"down"}, testHTTPConfig(), fstest.MapFS{}, &out); err == nil {
		t.Fatal("expected usage error for unsupported down subcommand")
	}
	if err := runMigrate(context.Background(), []string{"up"}, testHTTPConfig(), fstest.MapFS{}, &out); err == nil {
		t.Fatal("expected error when DATABASE_URL is empty")
	}
}
