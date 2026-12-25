package postgres

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"payplan/backend/internal/config"
)

func TestOpenRejectsEmptyURL(t *testing.T) {
	_, err := Open(context.Background(), config.PostgresConfig{}, false)
	if err == nil {
		t.Fatal("expected error for empty DATABASE_URL")
	}
}

func TestOpenRequiresVerifiedTLSInStrictMode(t *testing.T) {
	cases := []struct {
		name string
		url  string
	}{
		{"sslmode_disable", "postgres://payplan:secret-value-123@127.0.0.1:5432/payplan?sslmode=disable"},
		{"sslmode_require", "postgres://payplan:secret-value-123@127.0.0.1:5432/payplan?sslmode=require"},
		{"sslmode_verify_ca", "postgres://payplan:secret-value-123@127.0.0.1:5432/payplan?sslmode=verify-ca"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cfg := config.PostgresConfig{
				URL:            tc.url,
				MaxConns:       5,
				ConnectTimeout: time.Second,
			}
			_, err := Open(context.Background(), cfg, true)
			if err == nil {
				t.Fatalf("expected TLS verification error for %s", tc.name)
			}
			if strings.Contains(err.Error(), "secret-value-123") {
				t.Fatalf("secret leaked in error: %v", err)
			}
		})
	}
}

func TestOpenSanitizesCredentialsInErrors(t *testing.T) {
	secret := "super-secret-pg-password-999"
	rawURL := "postgres://payplan:" + secret + "@127.0.0.1:badport/payplan?sslmode=disable"
	_, err := Open(context.Background(), config.PostgresConfig{URL: rawURL}, false)
	if err == nil {
		t.Fatal("expected parse error")
	}
	if strings.Contains(err.Error(), secret) {
		t.Fatalf("password leaked in error: %v", err)
	}

	wrapped := sanitizeError("op", errors.New("failed connecting to "+rawURL+" with "+secret), rawURL)
	if strings.Contains(wrapped.Error(), secret) || strings.Contains(wrapped.Error(), rawURL) {
		t.Fatalf("secret leaked in sanitised error: %v", wrapped)
	}
}

func TestOpenZeroHealthCheckPeriodDoesNotPanic(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	_, err := Open(ctx, config.PostgresConfig{
		URL: "postgres://payplan:secret-value-123@127.0.0.1:1/payplan?sslmode=disable",
	}, false)
	if err == nil {
		t.Fatal("expected error connecting to port 1")
	}
}

func TestClosedPoolPingFailsCleanly(t *testing.T) {
	var nilPool *Pool
	if err := nilPool.Ping(context.Background()); err == nil {
		t.Fatal("expected error pinging nil pool")
	}
	if nilPool.Stats() != nil || nilPool.Pool() != nil {
		t.Fatal("expected nil Stats/Pool on nil wrapper")
	}
}
