package postgres

import (
	"context"
	"net"
	"os"
	"strings"
	"testing"
	"time"

	"payplan/backend/internal/config"
)

func testDatabaseURL(t *testing.T) string {
	t.Helper()
	dsn := strings.TrimSpace(os.Getenv("PAYPLAN_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("PAYPLAN_TEST_DATABASE_URL not set; skipping live PostgreSQL connectivity tests")
	}
	return dsn
}

func TestIntegrationConnectPingStatsAndShutdown(t *testing.T) {
	dsn := testDatabaseURL(t)
	cfg := config.PostgresConfig{
		URL:               dsn,
		MaxConns:          6,
		MinConns:          1,
		ConnMaxLifetime:   10 * time.Minute,
		ConnMaxIdleTime:   2 * time.Minute,
		HealthCheckPeriod: 15 * time.Second,
		ConnectTimeout:    5 * time.Second,
	}

	pool, err := Open(context.Background(), cfg, false)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}

	var one int
	if err := pool.Pool().QueryRow(context.Background(), "SELECT 1").Scan(&one); err != nil || one != 1 {
		pool.Close()
		t.Fatalf("SELECT 1 failed: one=%d err=%v", one, err)
	}

	stats := pool.Stats()
	if stats == nil || stats.MaxConns() != 6 || stats.TotalConns() < 1 {
		pool.Close()
		t.Fatalf("unexpected pool stats: %+v", stats)
	}

	// Simulate connection termination on the server and verify pool recovery.
	if _, err := pool.Pool().Exec(context.Background(), "SELECT pg_terminate_backend(pg_backend_pid())"); err == nil {
		t.Log("pg_terminate_backend returned unexpectedly without error")
	}
	if err := pool.Ping(context.Background()); err != nil {
		pool.Close()
		t.Fatalf("pool failed to recover after terminated backend: %v", err)
	}

	pool.Close()
	if err := pool.Ping(context.Background()); err == nil {
		t.Fatal("expected Ping after Close to fail")
	}
}

func TestIntegrationConnectionFailureDoesNotLeakSecret(t *testing.T) {
	_ = testDatabaseURL(t)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	unusedAddr := ln.Addr().String()
	_ = ln.Close()

	secret := "unreachable-secret-999"
	cfg := config.PostgresConfig{
		URL:            "postgres://payplan:" + secret + "@" + unusedAddr + "/payplan?sslmode=disable",
		MaxConns:       2,
		ConnectTimeout: time.Second,
	}
	_, err = Open(context.Background(), cfg, false)
	if err == nil {
		t.Fatal("expected connection error against closed port")
	}
	if strings.Contains(err.Error(), secret) {
		t.Fatalf("secret leaked in failure error: %v", err)
	}
}
