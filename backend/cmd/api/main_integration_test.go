package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/migrations"
)

func testIntegrationDB(t *testing.T) string {
	t.Helper()
	dsn := strings.TrimSpace(os.Getenv("PAYPLAN_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("PAYPLAN_TEST_DATABASE_URL not set; skipping live PostgreSQL HTTP/CLI test")
	}
	return dsn
}

func openCmdIsolatedSchema(t *testing.T) (string, *postgres.Pool) {
	t.Helper()
	baseDSN := testIntegrationDB(t)
	adminPool, err := postgres.Open(context.Background(), config.PostgresConfig{
		URL:            baseDSN,
		MaxConns:       2,
		ConnectTimeout: 5 * time.Second,
	}, false)
	if err != nil {
		t.Fatalf("open admin pool: %v", err)
	}

	schemaName := fmt.Sprintf("cmd_mig_test_%d", time.Now().UnixNano())
	if _, err := adminPool.Pool().Exec(context.Background(), `CREATE SCHEMA `+schemaName); err != nil {
		adminPool.Close()
		t.Fatal(err)
	}

	u, err := url.Parse(baseDSN)
	if err != nil {
		adminPool.Close()
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schemaName)
	u.RawQuery = q.Encode()
	schemaDSN := u.String()

	pool, err := postgres.Open(context.Background(), config.PostgresConfig{
		URL:               schemaDSN,
		MaxConns:          4,
		MinConns:          1,
		ConnMaxLifetime:   5 * time.Minute,
		ConnMaxIdleTime:   time.Minute,
		HealthCheckPeriod: 15 * time.Second,
		ConnectTimeout:    5 * time.Second,
	}, false)
	if err != nil {
		_, _ = adminPool.Pool().Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		adminPool.Close()
		t.Fatal(err)
	}

	t.Cleanup(func() {
		pool.Close()
		_, _ = adminPool.Pool().Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		adminPool.Close()
	})
	return schemaDSN, pool
}

func TestIntegrationReadinessWithRedisAndPostgres(t *testing.T) {
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	_, pool := openCmdIsolatedSchema(t)
	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := mig.Up(t.Context()); err != nil {
		t.Fatal(err)
	}
	cfg := testHTTPConfig()
	cfg.Env = config.EnvTesting
	cfg.Redis = config.RedisConfig{URL: raw, PoolSize: 2, DialTimeout: time.Second,
		ReadTimeout: 250 * time.Millisecond, WriteTimeout: 250 * time.Millisecond}
	client, err := redis.New(cfg.Redis, cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	srv, err := buildServer(cfg, pool, mig, client, nil)
	if err != nil {
		_ = client.Close()
		t.Fatal(err)
	}
	check := func(path string, code int, body string) {
		t.Helper()
		rec := httptest.NewRecorder()
		srv.Handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != code || rec.Body.String() != body {
			t.Errorf("unexpected %s response (HTTP %d)", path, rec.Code)
		}
	}
	check("/readyz", 200, `{"status":"ready","checks":{"postgres":"ok","migrations":"ok","redis":"ok"}}`)
	if err := client.Close(); err != nil {
		t.Fatal(err)
	}
	check("/readyz", 503, `{"status":"degraded","checks":{"postgres":"ok","migrations":"ok","redis":"fail"}}`)
	check("/healthz", 200, `{"status":"ok"}`)
}

func TestIntegrationServerLivenessAndReadinessWithLivePostgres(t *testing.T) {
	dsn, pool := openCmdIsolatedSchema(t)

	cfg := testHTTPConfig()
	cfg.Env = config.EnvTesting
	cfg.Postgres = config.PostgresConfig{
		URL:               dsn,
		MaxConns:          4,
		MinConns:          1,
		ConnMaxLifetime:   10 * time.Minute,
		ConnMaxIdleTime:   2 * time.Minute,
		HealthCheckPeriod: 15 * time.Second,
		ConnectTimeout:    5 * time.Second,
	}

	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}

	srv, err := buildServer(cfg, pool, mig, nil, nil)
	if err != nil {
		t.Fatal(err)
	}

	recHealth := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recHealth, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if recHealth.Code != http.StatusOK {
		pool.Close()
		t.Fatalf("GET /healthz = %d, want 200", recHealth.Code)
	}

	recReadyBefore := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recReadyBefore, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recReadyBefore.Code != http.StatusServiceUnavailable || recReadyBefore.Body.String() != `{"status":"degraded","checks":{"postgres":"ok","migrations":"fail"}}` {
		pool.Close()
		t.Fatalf("GET /readyz before migrate = (%d, %q), want (503, migrations fail)", recReadyBefore.Code, recReadyBefore.Body.String())
	}

	if _, err := mig.Up(context.Background()); err != nil {
		pool.Close()
		t.Fatalf("mig.Up failed: %v", err)
	}

	recReady := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recReady, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recReady.Code != http.StatusOK || recReady.Body.String() != `{"status":"ready","checks":{"postgres":"ok","migrations":"ok"}}` {
		pool.Close()
		t.Fatalf("GET /readyz = (%d, %q), want (200, ready)", recReady.Code, recReady.Body.String())
	}

	pool.Close()

	recHealthAfter := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recHealthAfter, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if recHealthAfter.Code != http.StatusOK {
		t.Fatalf("GET /healthz after pool.Close() = %d, want 200", recHealthAfter.Code)
	}

	recDegraded := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recDegraded, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recDegraded.Code != http.StatusServiceUnavailable || recDegraded.Body.String() != `{"status":"degraded","checks":{"postgres":"fail"}}` {
		t.Fatalf("GET /readyz after pool.Close() = (%d, %q), want (503, degraded)", recDegraded.Code, recDegraded.Body.String())
	}
}

func TestIntegrationCLIMigrateAndReadinessGateWithRequiredMigrations(t *testing.T) {
	dsn, pool := openCmdIsolatedSchema(t)

	cfg := testHTTPConfig()
	cfg.Env = config.EnvTesting
	cfg.Postgres = config.PostgresConfig{
		URL:               dsn,
		MaxConns:          4,
		MinConns:          1,
		ConnMaxLifetime:   5 * time.Minute,
		ConnMaxIdleTime:   time.Minute,
		HealthCheckPeriod: 15 * time.Second,
		ConnectTimeout:    5 * time.Second,
	}

	fsys := fstest.MapFS{
		"0001_synthetic_table.sql": {Data: []byte(`CREATE TABLE cli_synth (id INT PRIMARY KEY);`)},
	}
	mig, err := postgres.NewMigrator(pool, fsys)
	if err != nil {
		t.Fatal(err)
	}
	srv, err := buildServer(cfg, pool, mig, nil, nil)
	if err != nil {
		t.Fatal(err)
	}

	recBlocked := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recBlocked, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recBlocked.Code != http.StatusServiceUnavailable || recBlocked.Body.String() != `{"status":"degraded","checks":{"postgres":"ok","migrations":"fail"}}` {
		t.Fatalf("GET /readyz before migrate up = (%d, %q), want 503 migrations fail", recBlocked.Code, recBlocked.Body.String())
	}

	var upOut bytes.Buffer
	if err := runMigrate(context.Background(), []string{"up"}, cfg, fsys, &upOut); err != nil {
		t.Fatalf("runMigrate up failed: %v", err)
	}
	var upRes postgres.UpResult
	if err := json.Unmarshal(upOut.Bytes(), &upRes); err != nil || len(upRes.Applied) != 1 {
		t.Fatalf("unexpected migrate up output %q: err=%v", upOut.String(), err)
	}

	var stOut bytes.Buffer
	if err := runMigrate(context.Background(), []string{"status"}, cfg, fsys, &stOut); err != nil {
		t.Fatalf("runMigrate status failed: %v", err)
	}
	var stRes postgres.StatusReport
	if err := json.Unmarshal(stOut.Bytes(), &stRes); err != nil || !stRes.Ready || len(stRes.Applied) != 1 || len(stRes.Pending) != 0 {
		t.Fatalf("unexpected migrate status output %q: err=%v", stOut.String(), err)
	}

	recReady := httptest.NewRecorder()
	srv.Handler.ServeHTTP(recReady, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if recReady.Code != http.StatusOK || recReady.Body.String() != `{"status":"ready","checks":{"postgres":"ok","migrations":"ok"}}` {
		t.Fatalf("GET /readyz after migrate up = (%d, %q), want 200 ready", recReady.Code, recReady.Body.String())
	}
}
