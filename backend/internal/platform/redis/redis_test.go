package redis

import (
	"context"
	"crypto/tls"
	"net"
	"net/url"
	"os"
	"testing"
	"time"

	"payplan/backend/internal/config"
)

func testConfig(raw string) config.RedisConfig {
	return config.RedisConfig{
		URL: raw, DialTimeout: time.Second, ReadTimeout: 250 * time.Millisecond,
		WriteTimeout: 250 * time.Millisecond, PoolSize: 1,
	}
}

func TestProductionOptions(t *testing.T) {
	for _, raw := range []string{
		"redis://:sentinel-test-only@cache/0",
		"rediss://:sentinel-test-only@cache/0?skip_verify=true",
		"rediss://cache/0",
	} {
		if _, err := New(testConfig(raw), config.EnvProduction); err == nil {
			t.Fatal("accepted unsafe production endpoint")
		}
	}
	cfg := testConfig("rediss://:sentinel-test-only@cache.example:6380/2")
	c, err := New(cfg, config.EnvProduction)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = c.Close() }()
	opts := c.pool.Options()
	if s := opts.TLSConfig; s == nil || s.InsecureSkipVerify || s.ServerName != "cache.example" || s.MinVersion < tls.VersionTLS12 {
		t.Fatal("expected verified TLS for the configured host")
	}
	if opts.DB != 2 || opts.PoolSize != cfg.PoolSize || opts.MaxActiveConns != cfg.PoolSize ||
		opts.DialTimeout != cfg.DialTimeout || opts.ReadTimeout != cfg.ReadTimeout ||
		opts.WriteTimeout != cfg.WriteTimeout || !opts.ContextTimeoutEnabled ||
		opts.PoolTimeout != 300*time.Millisecond || opts.MaxRetries != 1 || opts.DialerRetries != 1 {
		t.Fatal("driver options do not match bounded pool settings")
	}
}

func TestPingHonoursShorterDeadline(t *testing.T) {
	// Accept TCP handshakes without ever replying to the Redis handshake.
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := ln.Close(); err != nil {
			t.Error(err)
		}
	})
	cfg := testConfig("redis://:sentinel-test-only@" + ln.Addr().String())
	cfg.ReadTimeout = 5 * time.Second
	c, err := New(cfg, config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = c.Close() }()
	ctx, cancel := context.WithTimeout(t.Context(), 100*time.Millisecond)
	defer cancel()
	start := time.Now()
	if err := c.Ping(ctx); err == nil || err.Error() != "redis: ping failed" {
		t.Fatal("expected sanitised timeout")
	}
	if time.Since(start) > time.Second {
		t.Fatal("probe ignored request deadline")
	}
}

func TestIntegrationRedisPoolRecoveryAndShutdown(t *testing.T) {
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	c, err := New(testConfig(raw), config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	// Exhaust just this client's pool, without pausing other test clients.
	conn := c.pool.Conn()
	if err := conn.Ping(ctx).Err(); err != nil {
		_ = conn.Close()
		_ = c.Close()
		t.Fatal("could not reserve Redis connection")
	}
	blocked := c.Ping(ctx)
	if err := conn.Close(); err != nil || blocked == nil {
		_ = c.Close()
		t.Fatal("expected a bounded pool wait and successful release")
	}
	if err := c.Ping(ctx); err != nil {
		_ = c.Close()
		t.Fatal("pool failed to recover")
	}
	if err := c.Close(); err != nil || c.Ping(ctx) == nil {
		t.Fatal("expected shutdown to prevent further pings")
	}
}

func TestIntegrationRedisBadCredentials(t *testing.T) {
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal("invalid test URL")
	}
	u.User = url.UserPassword("invalid-test-user", "sentinel")
	c, err := New(testConfig(u.String()), config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = c.Close() }()
	if err := c.Ping(t.Context()); err == nil || err.Error() != "redis: ping failed" {
		t.Fatal("expected sanitised authentication failure")
	}
}
