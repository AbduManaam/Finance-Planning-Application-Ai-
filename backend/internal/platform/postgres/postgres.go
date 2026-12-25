// Package postgres configures and manages PostgreSQL pgx connection pools.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"payplan/backend/internal/config"
)

// Pool wraps pgxpool.Pool with bounded timeouts and redacted diagnostics.
type Pool struct {
	pool           *pgxpool.Pool
	connectTimeout time.Duration
}

// Open parses cfg, enforces TLS requirements when requireVerifiedTLS is true,
// creates a pgxpool.Pool, and verifies connectivity via Ping before returning.
func Open(ctx context.Context, cfg config.PostgresConfig, requireVerifiedTLS bool) (*Pool, error) {
	if strings.TrimSpace(cfg.URL) == "" {
		return nil, errors.New("postgres: DATABASE_URL is empty")
	}

	poolCfg, err := pgxpool.ParseConfig(cfg.URL)
	if err != nil {
		return nil, sanitizeError("postgres: parse config", err, cfg.URL)
	}

	if cfg.MaxConns > 0 {
		poolCfg.MaxConns = cfg.MaxConns
	}
	if cfg.MinConns >= 0 && cfg.MinConns <= poolCfg.MaxConns {
		poolCfg.MinConns = cfg.MinConns
	}
	if cfg.ConnMaxLifetime > 0 {
		poolCfg.MaxConnLifetime = cfg.ConnMaxLifetime
	}
	if cfg.ConnMaxIdleTime > 0 {
		poolCfg.MaxConnIdleTime = cfg.ConnMaxIdleTime
	}
	if cfg.HealthCheckPeriod > 0 {
		poolCfg.HealthCheckPeriod = cfg.HealthCheckPeriod
	}
	if cfg.ConnectTimeout > 0 {
		poolCfg.ConnConfig.ConnectTimeout = cfg.ConnectTimeout
	}

	if requireVerifiedTLS {
		tlsCfg := poolCfg.ConnConfig.TLSConfig
		if tlsCfg == nil || tlsCfg.InsecureSkipVerify || tlsCfg.ServerName == "" {
			return nil, errors.New("postgres: verified TLS with hostname verification is required")
		}
	}

	connectTimeout := cfg.ConnectTimeout
	if connectTimeout <= 0 {
		connectTimeout = 5 * time.Second
	}

	openCtx, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()

	rawPool, err := pgxpool.NewWithConfig(openCtx, poolCfg)
	if err != nil {
		return nil, sanitizeError("postgres: create pool", err, cfg.URL)
	}

	p := &Pool{
		pool:           rawPool,
		connectTimeout: connectTimeout,
	}
	if err := p.Ping(openCtx); err != nil {
		rawPool.Close()
		return nil, err
	}
	return p, nil
}

// Ping verifies PostgreSQL reachability within the configured timeout.
func (p *Pool) Ping(ctx context.Context) error {
	if p == nil || p.pool == nil {
		return errors.New("postgres: pool is closed")
	}
	pingCtx := ctx
	var cancel context.CancelFunc
	if _, hasDeadline := ctx.Deadline(); !hasDeadline && p.connectTimeout > 0 {
		pingCtx, cancel = context.WithTimeout(ctx, p.connectTimeout)
		defer cancel()
	}
	if err := p.pool.Ping(pingCtx); err != nil {
		return sanitizeError("postgres: ping failed", err, "")
	}
	return nil
}

// Stats returns a snapshot of connection pool statistics.
func (p *Pool) Stats() *pgxpool.Stat {
	if p == nil || p.pool == nil {
		return nil
	}
	return p.pool.Stat()
}

// Pool exposes the underlying pgxpool.Pool for repository stores.
func (p *Pool) Pool() *pgxpool.Pool {
	if p == nil {
		return nil
	}
	return p.pool
}

// Close terminates all connections in the pool gracefully.
func (p *Pool) Close() {
	if p != nil && p.pool != nil {
		p.pool.Close()
	}
}

var dsnPattern = regexp.MustCompile(`(?i)\bpostgres(?:ql)?://([^\s:@/]+):([^\s@]+)@[^\s"']*`)

func sanitizeError(prefix string, err error, rawURL string) error {
	msg := redactSecrets(err.Error(), rawURL)
	return fmt.Errorf("%s: %s", prefix, msg)
}

func redactSecrets(msg, rawURL string) string {
	for _, m := range dsnPattern.FindAllStringSubmatch(rawURL+" "+msg, -1) {
		if len(m) >= 3 && m[2] != "" {
			msg = strings.ReplaceAll(msg, m[2], "[REDACTED]")
		}
	}
	if rawURL != "" {
		if u, parseErr := url.Parse(rawURL); parseErr == nil {
			if pw, hasPW := u.User.Password(); hasPW && pw != "" {
				msg = strings.ReplaceAll(msg, pw, "[REDACTED]")
				msg = strings.ReplaceAll(msg, url.QueryEscape(pw), "[REDACTED]")
			}
		}
		msg = strings.ReplaceAll(msg, rawURL, "[REDACTED_URL]")
	}
	return dsnPattern.ReplaceAllString(msg, "[REDACTED_URL]")
}
