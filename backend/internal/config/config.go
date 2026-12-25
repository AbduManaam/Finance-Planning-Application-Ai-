// Package config loads and validates backend settings from environment variables.
package config

import (
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Environment names the runtime deployment mode.
type Environment string

const (
	// EnvDevelopment is the default mode for local workstations.
	EnvDevelopment Environment = "development"
	// EnvTesting is used for automated test suites.
	EnvTesting Environment = "testing"
	// EnvProduction enforces strict TLS, credential, and security settings.
	EnvProduction Environment = "production"
)

const (
	defaultPort              = ":8080"
	defaultShutdownTimeout   = 10 * time.Second
	defaultReadHeaderTimeout = 5 * time.Second
	defaultReadTimeout       = 15 * time.Second
	defaultWriteTimeout      = 30 * time.Second
	defaultIdleTimeout       = 60 * time.Second
	defaultMaxBodyBytes      = int64(1 << 20) // 1 MiB

	defaultDBMaxConns        = int32(20)
	defaultDBMinConns        = int32(2)
	defaultDBConnMaxLifetime = 30 * time.Minute
	defaultDBConnMaxIdleTime = 5 * time.Minute
	defaultDBHealthCheck     = 30 * time.Second
	defaultDBConnectTimeout  = 5 * time.Second

	defaultRedisDialTimeout  = time.Second
	defaultRedisReadTimeout  = 250 * time.Millisecond
	defaultRedisWriteTimeout = 250 * time.Millisecond
	defaultRedisPoolSize     = 20
)

// Config holds the typed API server configuration.
type Config struct {
	Env Environment
	HTTPConfig
	Postgres PostgresConfig
	Redis    RedisConfig
	Security SecurityConfig
}

// HTTPConfig holds HTTP listener, timeout, and request-size bounds.
type HTTPConfig struct {
	// Addr is the listen address, e.g. ":8080".
	Addr string
	// ShutdownTimeout bounds graceful shutdown.
	ShutdownTimeout   time.Duration
	ReadHeaderTimeout time.Duration
	ReadTimeout       time.Duration
	WriteTimeout      time.Duration
	IdleTimeout       time.Duration
	MaxBodyBytes      int64
}

// PostgresConfig holds PostgreSQL connection and pool settings.
type PostgresConfig struct {
	URL               string
	MaxConns          int32
	MinConns          int32
	ConnMaxLifetime   time.Duration
	ConnMaxIdleTime   time.Duration
	HealthCheckPeriod time.Duration
	ConnectTimeout    time.Duration
}

// String returns a redacted representation safe for diagnostic output.
func (p PostgresConfig) String() string {
	return fmt.Sprintf("PostgresConfig{URL:%q, MaxConns:%d, MinConns:%d, ConnMaxLifetime:%s, ConnMaxIdleTime:%s, HealthCheckPeriod:%s, ConnectTimeout:%s}",
		redactURLPassword(p.URL), p.MaxConns, p.MinConns, p.ConnMaxLifetime, p.ConnMaxIdleTime, p.HealthCheckPeriod, p.ConnectTimeout)
}

// LogValue ensures structured logs never emit database passwords.
func (p PostgresConfig) LogValue() slog.Value {
	return slog.GroupValue(
		slog.String("url", redactURLPassword(p.URL)),
		slog.Int("max_conns", int(p.MaxConns)),
		slog.Int("min_conns", int(p.MinConns)),
		slog.Duration("conn_max_lifetime", p.ConnMaxLifetime),
		slog.Duration("conn_max_idle_time", p.ConnMaxIdleTime),
		slog.Duration("health_check_period", p.HealthCheckPeriod),
		slog.Duration("connect_timeout", p.ConnectTimeout),
	)
}

// RedisConfig holds Redis connection, timeout, and pool settings.
type RedisConfig struct {
	URL          string
	DialTimeout  time.Duration
	ReadTimeout  time.Duration
	WriteTimeout time.Duration
	PoolSize     int
}

// String returns a redacted representation safe for diagnostic output.
func (r RedisConfig) String() string {
	return fmt.Sprintf("RedisConfig{Configured:%t, DialTimeout:%s, ReadTimeout:%s, WriteTimeout:%s, PoolSize:%d}",
		r.URL != "", r.DialTimeout, r.ReadTimeout, r.WriteTimeout, r.PoolSize)
}

// LogValue ensures structured logs never emit Redis passwords.
func (r RedisConfig) LogValue() slog.Value {
	return slog.GroupValue(
		slog.Bool("configured", r.URL != ""),
		slog.Duration("dial_timeout", r.DialTimeout),
		slog.Duration("read_timeout", r.ReadTimeout),
		slog.Duration("write_timeout", r.WriteTimeout),
		slog.Int("pool_size", r.PoolSize),
	)
}

// SecurityConfig holds runtime logging and transport/protection flags.
type SecurityConfig struct {
	LogLevel             slog.Level
	TrustProxyHeaders    bool
	TrustedProxies       []netip.Prefix
	AllowedOrigins       []string
	APIRequestsPerMinute int
	RateLimitFailClosed  bool
}

// Load reads configuration from process environment variables and validates invariants.
func Load() (Config, error) {
	return load(os.Getenv)
}

func load(getenv func(string) string) (Config, error) {
	env, err := parseEnvironment(getenv("PAYPLAN_ENV"))
	if err != nil {
		return Config{}, err
	}

	httpCfg, err := loadHTTPConfig(getenv)
	if err != nil {
		return Config{}, err
	}

	pgCfg, err := loadPostgresConfig(getenv, env)
	if err != nil {
		return Config{}, err
	}

	redisCfg, err := loadRedisConfig(getenv, env)
	if err != nil {
		return Config{}, err
	}

	secCfg, err := loadSecurityConfig(getenv, env)
	if err != nil {
		return Config{}, err
	}

	return Config{
		Env:        env,
		HTTPConfig: httpCfg,
		Postgres:   pgCfg,
		Redis:      redisCfg,
		Security:   secCfg,
	}, nil
}

func parseEnvironment(raw string) (Environment, error) {
	if raw == "" {
		return EnvDevelopment, nil
	}
	switch Environment(strings.ToLower(strings.TrimSpace(raw))) {
	case EnvDevelopment, EnvTesting, EnvProduction:
		return Environment(strings.ToLower(strings.TrimSpace(raw))), nil
	default:
		return "", fmt.Errorf("PAYPLAN_ENV must be development, testing, or production, got %q", raw)
	}
}

func loadHTTPConfig(getenv func(string) string) (HTTPConfig, error) {
	cfg := HTTPConfig{
		Addr:              defaultPort,
		ShutdownTimeout:   defaultShutdownTimeout,
		ReadHeaderTimeout: defaultReadHeaderTimeout,
		ReadTimeout:       defaultReadTimeout,
		WriteTimeout:      defaultWriteTimeout,
		IdleTimeout:       defaultIdleTimeout,
		MaxBodyBytes:      defaultMaxBodyBytes,
	}

	if port := strings.TrimSpace(getenv("PAYPLAN_PORT")); port != "" {
		n, err := strconv.Atoi(port)
		if err != nil || n < 1 || n > 65535 {
			return HTTPConfig{}, fmt.Errorf("PAYPLAN_PORT must be 1-65535, got %q", port)
		}
		cfg.Addr = ":" + port
	}

	durations := []struct {
		key    string
		target *time.Duration
	}{
		{"PAYPLAN_SHUTDOWN_TIMEOUT", &cfg.ShutdownTimeout},
		{"PAYPLAN_HTTP_READ_HEADER_TIMEOUT", &cfg.ReadHeaderTimeout},
		{"PAYPLAN_HTTP_READ_TIMEOUT", &cfg.ReadTimeout},
		{"PAYPLAN_HTTP_WRITE_TIMEOUT", &cfg.WriteTimeout},
		{"PAYPLAN_HTTP_IDLE_TIMEOUT", &cfg.IdleTimeout},
	}
	for _, d := range durations {
		if err := parsePositiveDuration(getenv, d.key, d.target); err != nil {
			return HTTPConfig{}, err
		}
	}

	if raw := strings.TrimSpace(getenv("PAYPLAN_HTTP_MAX_BODY_BYTES")); raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 1024 || n > 10<<20 {
			return HTTPConfig{}, fmt.Errorf("PAYPLAN_HTTP_MAX_BODY_BYTES must be 1024-10485760, got %q", raw)
		}
		cfg.MaxBodyBytes = n
	}

	return cfg, nil
}

func loadPostgresConfig(getenv func(string) string, env Environment) (PostgresConfig, error) {
	cfg := PostgresConfig{
		URL:               strings.TrimSpace(getenv("DATABASE_URL")),
		MaxConns:          defaultDBMaxConns,
		MinConns:          defaultDBMinConns,
		ConnMaxLifetime:   defaultDBConnMaxLifetime,
		ConnMaxIdleTime:   defaultDBConnMaxIdleTime,
		HealthCheckPeriod: defaultDBHealthCheck,
		ConnectTimeout:    defaultDBConnectTimeout,
	}

	if env == EnvProduction && cfg.URL == "" {
		return PostgresConfig{}, fmt.Errorf("DATABASE_URL is required in %s", env)
	}
	if cfg.URL != "" {
		if err := validatePostgresURL(cfg.URL, env); err != nil {
			return PostgresConfig{}, err
		}
	}

	if err := parseInt32Range(getenv, "PAYPLAN_DB_MAX_CONNS", 1, 200, &cfg.MaxConns); err != nil {
		return PostgresConfig{}, err
	}
	if err := parseInt32Range(getenv, "PAYPLAN_DB_MIN_CONNS", 0, cfg.MaxConns, &cfg.MinConns); err != nil {
		return PostgresConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_DB_CONN_MAX_LIFETIME", &cfg.ConnMaxLifetime); err != nil {
		return PostgresConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_DB_CONN_MAX_IDLE_TIME", &cfg.ConnMaxIdleTime); err != nil {
		return PostgresConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_DB_HEALTH_CHECK_PERIOD", &cfg.HealthCheckPeriod); err != nil {
		return PostgresConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_DB_CONNECT_TIMEOUT", &cfg.ConnectTimeout); err != nil {
		return PostgresConfig{}, err
	}

	return cfg, nil
}

func loadRedisConfig(getenv func(string) string, env Environment) (RedisConfig, error) {
	cfg := RedisConfig{
		URL:          strings.TrimSpace(getenv("REDIS_URL")),
		DialTimeout:  defaultRedisDialTimeout,
		ReadTimeout:  defaultRedisReadTimeout,
		WriteTimeout: defaultRedisWriteTimeout,
		PoolSize:     defaultRedisPoolSize,
	}

	if env == EnvProduction && cfg.URL == "" {
		return RedisConfig{}, fmt.Errorf("REDIS_URL is required in %s", env)
	}
	if cfg.URL != "" {
		if err := cfg.ValidateURL(env); err != nil {
			return RedisConfig{}, err
		}
	}

	if err := parsePositiveDuration(getenv, "PAYPLAN_REDIS_DIAL_TIMEOUT", &cfg.DialTimeout); err != nil {
		return RedisConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_REDIS_READ_TIMEOUT", &cfg.ReadTimeout); err != nil {
		return RedisConfig{}, err
	}
	if err := parsePositiveDuration(getenv, "PAYPLAN_REDIS_WRITE_TIMEOUT", &cfg.WriteTimeout); err != nil {
		return RedisConfig{}, err
	}
	if raw := strings.TrimSpace(getenv("PAYPLAN_REDIS_POOL_SIZE")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 500 {
			return RedisConfig{}, fmt.Errorf("PAYPLAN_REDIS_POOL_SIZE must be 1-500, got %q", raw)
		}
		cfg.PoolSize = n
	}

	return cfg, nil
}

func loadSecurityConfig(getenv func(string) string, env Environment) (SecurityConfig, error) {
	cfg := SecurityConfig{
		LogLevel:             slog.LevelInfo,
		TrustProxyHeaders:    false,
		RateLimitFailClosed:  true,
		APIRequestsPerMinute: 60,
	}

	if raw := strings.TrimSpace(getenv("PAYPLAN_LOG_LEVEL")); raw != "" {
		switch strings.ToLower(raw) {
		case "debug":
			if env == EnvProduction {
				return SecurityConfig{}, fmt.Errorf("PAYPLAN_LOG_LEVEL=debug is forbidden in production")
			}
			cfg.LogLevel = slog.LevelDebug
		case "info":
			cfg.LogLevel = slog.LevelInfo
		case "warn":
			cfg.LogLevel = slog.LevelWarn
		case "error":
			cfg.LogLevel = slog.LevelError
		default:
			return SecurityConfig{}, fmt.Errorf("PAYPLAN_LOG_LEVEL must be debug, info, warn, or error, got %q", raw)
		}
	}

	if err := parseBool(getenv, "PAYPLAN_TRUST_PROXY_HEADERS", &cfg.TrustProxyHeaders); err != nil {
		return SecurityConfig{}, err
	}
	if err := parseBool(getenv, "PAYPLAN_RATE_LIMIT_FAIL_CLOSED", &cfg.RateLimitFailClosed); err != nil {
		return SecurityConfig{}, err
	}
	if env == EnvProduction && !cfg.RateLimitFailClosed {
		return SecurityConfig{}, fmt.Errorf("PAYPLAN_RATE_LIMIT_FAIL_CLOSED must be true in production")
	}
	if err := cfg.loadHTTPPolicy(getenv, env); err != nil {
		return SecurityConfig{}, err
	}

	return cfg, nil
}

func validatePostgresURL(raw string, env Environment) error {
	u, err := parseHostURL(raw, "DATABASE_URL", "postgres", "postgresql")
	if err != nil {
		return err
	}
	if strings.Trim(u.Path, "/") == "" {
		return fmt.Errorf("DATABASE_URL must include a database name")
	}
	q := u.Query()
	if q.Has("password") || q.Has("sslpassword") {
		return fmt.Errorf("DATABASE_URL must not pass secrets in query parameters")
	}
	if env == EnvProduction {
		pw, hasPW := u.User.Password()
		if !hasPW || isPlaceholderSecret(pw) {
			return fmt.Errorf("DATABASE_URL must set a non-placeholder password in production")
		}
		sslmode := strings.ToLower(q.Get("sslmode"))
		if sslmode != "verify-full" {
			return fmt.Errorf("DATABASE_URL sslmode must be verify-full in production, got %q", sslmode)
		}
	}
	return nil
}

// ValidateURL checks a configured Redis endpoint before passing it to the driver.
func (r RedisConfig) ValidateURL(env Environment) error {
	u, err := parseHostURL(r.URL, "REDIS_URL", "redis", "rediss")
	if err != nil {
		// net/url errors may include the entire input, including credentials.
		return fmt.Errorf("REDIS_URL must be a valid redis:// or rediss:// endpoint")
	}
	// go-redis accepts driver overrides such as skip_verify in the query.
	if u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return fmt.Errorf("REDIS_URL must not contain query options or fragments")
	}
	if db := strings.TrimPrefix(u.Path, "/"); db != "" {
		if _, err := strconv.ParseUint(db, 10, 31); err != nil {
			return fmt.Errorf("REDIS_URL database must be a non-negative integer")
		}
	}
	if env == EnvProduction {
		if !strings.EqualFold(u.Scheme, "rediss") {
			return fmt.Errorf("REDIS_URL must use rediss:// (TLS) in production")
		}
		pw, hasPW := u.User.Password()
		if !hasPW || isPlaceholderSecret(pw) {
			return fmt.Errorf("REDIS_URL must set a non-placeholder password in production")
		}
	}
	return nil
}

func parseHostURL(raw, envKey string, schemes ...string) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("%s is not a valid URL: %w", envKey, err)
	}
	schemeOK := false
	for _, s := range schemes {
		if strings.EqualFold(u.Scheme, s) {
			schemeOK = true
			break
		}
	}
	if !schemeOK {
		return nil, fmt.Errorf("%s scheme must be one of %v, got %q", envKey, schemes, u.Scheme)
	}
	if u.Hostname() == "" {
		return nil, fmt.Errorf("%s must include a hostname", envKey)
	}
	if port := u.Port(); port != "" {
		n, convErr := strconv.Atoi(port)
		if convErr != nil || n < 1 || n > 65535 {
			return nil, fmt.Errorf("%s port must be 1-65535, got %q", envKey, port)
		}
		_ = net.JoinHostPort(u.Hostname(), port)
	}
	return u, nil
}

func isPlaceholderSecret(pw string) bool {
	trimmed := strings.TrimSpace(strings.ToLower(pw))
	switch trimmed {
	case "", "change-me-local-only", "changeme", "password", "payplan", "postgres", "redis", "secret":
		return true
	default:
		return len(trimmed) < 12
	}
}

func redactURLPassword(raw string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil {
		return "[REDACTED]"
	}
	return u.Redacted()
}

func parsePositiveDuration(getenv func(string) string, key string, target *time.Duration) error {
	raw := strings.TrimSpace(getenv(key))
	if raw == "" {
		return nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		return fmt.Errorf("%s must be a positive duration, got %q", key, raw)
	}
	*target = d
	return nil
}

func parseInt32Range(getenv func(string) string, key string, minVal, maxVal int32, target *int32) error {
	raw := strings.TrimSpace(getenv(key))
	if raw == "" {
		return nil
	}
	n, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || int32(n) < minVal || int32(n) > maxVal {
		return fmt.Errorf("%s must be %d-%d, got %q", key, minVal, maxVal, raw)
	}
	*target = int32(n)
	return nil
}

func parseBool(getenv func(string) string, key string, target *bool) error {
	raw := strings.TrimSpace(getenv(key))
	if raw == "" {
		return nil
	}
	b, err := strconv.ParseBool(raw)
	if err != nil {
		return fmt.Errorf("%s must be a boolean, got %q", key, raw)
	}
	*target = b
	return nil
}
