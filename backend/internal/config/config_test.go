package config

import (
	"log/slog"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func validProdEnv() map[string]string {
	return map[string]string{
		"PAYPLAN_ENV":  "production",
		"DATABASE_URL": "postgres://payplan_api:strong-prod-db-secret-987@db.internal:5432/payplan?sslmode=verify-full",
		"REDIS_URL":    "rediss://default:strong-prod-redis-secret-987@cache.internal:6379/0",
	}
}

func TestLoadDefaults(t *testing.T) {
	cfg, err := load(env(nil))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Env != EnvDevelopment {
		t.Fatalf("Env = %q, want development", cfg.Env)
	}
	if cfg.Addr != ":8080" || cfg.ShutdownTimeout != 10*time.Second {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
	if cfg.ReadHeaderTimeout != 5*time.Second ||
		cfg.ReadTimeout != 15*time.Second ||
		cfg.WriteTimeout != 30*time.Second ||
		cfg.IdleTimeout != 60*time.Second ||
		cfg.MaxBodyBytes != 1<<20 {
		t.Fatalf("unexpected HTTP defaults: %+v", cfg.HTTPConfig)
	}
	if cfg.Postgres.MaxConns != 20 || cfg.Postgres.MinConns != 2 ||
		cfg.Postgres.ConnMaxIdleTime != 5*time.Minute ||
		cfg.Postgres.HealthCheckPeriod != 30*time.Second ||
		cfg.Postgres.ConnectTimeout != 5*time.Second {
		t.Fatalf("unexpected Postgres defaults: %s", cfg.Postgres)
	}
	if cfg.Redis.DialTimeout != time.Second || cfg.Redis.ReadTimeout != 250*time.Millisecond || cfg.Redis.PoolSize != 20 {
		t.Fatalf("unexpected Redis defaults: %s", cfg.Redis)
	}
	if cfg.Security.LogLevel != slog.LevelInfo || cfg.Security.TrustProxyHeaders || !cfg.Security.RateLimitFailClosed {
		t.Fatalf("unexpected Security defaults: %+v", cfg.Security)
	}
}

func TestLoadOverrides(t *testing.T) {
	cfg, err := load(env(map[string]string{
		"PAYPLAN_ENV":                      "testing",
		"PAYPLAN_PORT":                     "9090",
		"PAYPLAN_SHUTDOWN_TIMEOUT":         "3s",
		"PAYPLAN_HTTP_READ_HEADER_TIMEOUT": "2s",
		"PAYPLAN_HTTP_READ_TIMEOUT":        "8s",
		"PAYPLAN_HTTP_WRITE_TIMEOUT":       "20s",
		"PAYPLAN_HTTP_IDLE_TIMEOUT":        "45s",
		"PAYPLAN_HTTP_MAX_BODY_BYTES":      "2048",
		"DATABASE_URL":                     "postgres://payplan:localpass@127.0.0.1:5432/payplan?sslmode=disable",
		"PAYPLAN_DB_MAX_CONNS":             "10",
		"PAYPLAN_DB_MIN_CONNS":             "1",
		"PAYPLAN_DB_CONN_MAX_LIFETIME":     "15m",
		"PAYPLAN_DB_CONN_MAX_IDLE_TIME":    "3m",
		"PAYPLAN_DB_HEALTH_CHECK_PERIOD":   "45s",
		"PAYPLAN_DB_CONNECT_TIMEOUT":       "2s",
		"REDIS_URL":                        "redis://:localpass@127.0.0.1:6379/0",
		"PAYPLAN_REDIS_DIAL_TIMEOUT":       "2s",
		"PAYPLAN_REDIS_READ_TIMEOUT":       "500ms",
		"PAYPLAN_REDIS_WRITE_TIMEOUT":      "500ms",
		"PAYPLAN_REDIS_POOL_SIZE":          "12",
		"PAYPLAN_LOG_LEVEL":                "debug",
		"PAYPLAN_TRUST_PROXY_HEADERS":      "true",
		"PAYPLAN_TRUSTED_PROXY_CIDRS":      "192.0.2.0/24",
		"PAYPLAN_RATE_LIMIT_FAIL_CLOSED":   "false",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Env != EnvTesting || cfg.Addr != ":9090" || cfg.ShutdownTimeout != 3*time.Second || cfg.MaxBodyBytes != 2048 {
		t.Fatalf("unexpected overrides: %+v", cfg)
	}
	if cfg.Postgres.MaxConns != 10 || cfg.Postgres.MinConns != 1 ||
		cfg.Postgres.ConnMaxIdleTime != 3*time.Minute ||
		cfg.Postgres.HealthCheckPeriod != 45*time.Second ||
		cfg.Redis.PoolSize != 12 {
		t.Fatalf("unexpected pool overrides: db=%s redis=%s", cfg.Postgres, cfg.Redis)
	}
	if cfg.Security.LogLevel != slog.LevelDebug || !cfg.Security.TrustProxyHeaders || cfg.Security.RateLimitFailClosed {
		t.Fatalf("unexpected security overrides: %+v", cfg.Security)
	}
}

func TestLoadProductionValid(t *testing.T) {
	cfg, err := load(env(validProdEnv()))
	if err != nil {
		t.Fatalf("valid production config failed: %v", err)
	}
	if cfg.Env != EnvProduction {
		t.Fatalf("Env = %q, want production", cfg.Env)
	}
}

func TestLoadProductionRejectsMissingRequiredAndInsecureDefaults(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(map[string]string)
	}{
		{"missing_database_url", func(m map[string]string) { delete(m, "DATABASE_URL") }},
		{"missing_redis_url", func(m map[string]string) { delete(m, "REDIS_URL") }},
		{"db_sslmode_disable", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan:strong-prod-db-secret-987@db.internal:5432/payplan?sslmode=disable"
		}},
		{"db_sslmode_require", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan:strong-prod-db-secret-987@db.internal:5432/payplan?sslmode=require"
		}},
		{"db_sslmode_verify_ca", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan:strong-prod-db-secret-987@db.internal:5432/payplan?sslmode=verify-ca"
		}},
		{"db_sslmode_missing", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan:strong-prod-db-secret-987@db.internal:5432/payplan"
		}},
		{"db_password_in_query", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan@db.internal:5432/payplan?sslmode=verify-full&password=strong-prod-db-secret-987"
		}},
		{"db_placeholder_password", func(m map[string]string) {
			m["DATABASE_URL"] = "postgres://payplan:change-me-local-only@db.internal:5432/payplan?sslmode=require"
		}},
		{"redis_plaintext_scheme", func(m map[string]string) {
			m["REDIS_URL"] = "redis://default:strong-prod-redis-secret-987@cache.internal:6379/0"
		}},
		{"redis_missing_password", func(m map[string]string) {
			m["REDIS_URL"] = "rediss://cache.internal:6379/0"
		}},
		{"redis_placeholder_password", func(m map[string]string) {
			m["REDIS_URL"] = "rediss://:change-me-local-only@cache.internal:6379/0"
		}},
		{"debug_logging_in_prod", func(m map[string]string) { m["PAYPLAN_LOG_LEVEL"] = "debug" }},
		{"disable_rate_limit_fail_closed_in_prod", func(m map[string]string) { m["PAYPLAN_RATE_LIMIT_FAIL_CLOSED"] = "false" }},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			m := validProdEnv()
			tc.mutate(m)
			if _, err := load(env(m)); err == nil {
				t.Fatalf("expected error for %s", tc.name)
			}
		})
	}
}

func TestLoadRejectsBadValues(t *testing.T) {
	bad := []map[string]string{
		{"PAYPLAN_ENV": "staging"},
		{"PAYPLAN_PORT": "abc"},
		{"PAYPLAN_PORT": "70000"},
		{"PAYPLAN_SHUTDOWN_TIMEOUT": "-1s"},
		{"PAYPLAN_SHUTDOWN_TIMEOUT": "soon"},
		{"PAYPLAN_HTTP_READ_TIMEOUT": "0s"},
		{"PAYPLAN_HTTP_MAX_BODY_BYTES": "100"},
		{"DATABASE_URL": "mysql://user:pass@localhost/db"},
		{"DATABASE_URL": "postgres://user:pass@:5432/db"},
		{"DATABASE_URL": "postgres://user:pass@localhost:5432/"},
		{"DATABASE_URL": "postgres://user:pass@localhost:99999/db"},
		{"DATABASE_URL": "postgres://user@localhost:5432/db?password=secret"},
		{"PAYPLAN_DB_MAX_CONNS": "0"},
		{"PAYPLAN_DB_MAX_CONNS": "5", "PAYPLAN_DB_MIN_CONNS": "10"},
		{"PAYPLAN_DB_CONN_MAX_IDLE_TIME": "0s"},
		{"PAYPLAN_DB_HEALTH_CHECK_PERIOD": "-1s"},
		{"REDIS_URL": "http://localhost:6379"},
		{"REDIS_URL": "redis://:pass@:6379"},
		{"PAYPLAN_REDIS_READ_TIMEOUT": "-5ms"},
		{"PAYPLAN_REDIS_POOL_SIZE": "999"},
		{"PAYPLAN_LOG_LEVEL": "verbose"},
		{"PAYPLAN_TRUST_PROXY_HEADERS": "maybe"},
	}
	for _, m := range bad {
		if _, err := load(env(m)); err == nil {
			t.Errorf("load(%v) succeeded, want error", m)
		}
	}
}

func TestRedisURLRejectsOverridesAndRedactsErrors(t *testing.T) {
	for _, raw := range []string{
		"rediss://:sentinel-test-only@cache:bad/0",
		"rediss://:sentinel-test-only@cache/0?skip_verify=true",
		"rediss://:sentinel-test-only@cache/0?read_timeout=-1",
		"rediss://:sentinel-test-only@cache/0#sentinel",
		"rediss://:sentinel-test-only@cache/-1",
		"rediss://:sentinel-test-only@cache/sentinel",
	} {
		m := validProdEnv()
		m["REDIS_URL"] = raw
		_, err := load(env(m))
		if err == nil || strings.Contains(err.Error(), "sentinel") {
			t.Fatal("expected a sanitised REDIS_URL validation error")
		}
	}
}

func TestSecretRedaction(t *testing.T) {
	m := validProdEnv()
	cfg, err := load(env(m))
	if err != nil {
		t.Fatal(err)
	}
	for _, rendered := range []string{
		cfg.Postgres.String(),
		cfg.Postgres.LogValue().String(),
		cfg.Redis.String(),
		cfg.Redis.LogValue().String(),
	} {
		if strings.Contains(rendered, "strong-prod-db-secret-987") ||
			strings.Contains(rendered, "strong-prod-redis-secret-987") {
			t.Fatalf("secret leaked in redacted output: %s", rendered)
		}
	}
}
