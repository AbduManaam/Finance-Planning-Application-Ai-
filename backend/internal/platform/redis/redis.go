// Package redis manages the API's Redis connection pool and readiness probe.
package redis

import (
	"context"
	"errors"
	"time"

	goredis "github.com/redis/go-redis/v9"
	"github.com/redis/go-redis/v9/logging"

	"payplan/backend/internal/config"
)

// Client owns one shared pool for the lifetime of the server.
type Client struct {
	pool *goredis.Client
}

// New validates the endpoint without requiring a reachable server. A failed
// startup Ping must leave the pool available for subsequent readiness probes.
func New(cfg config.RedisConfig, env config.Environment) (*Client, error) {
	if err := cfg.ValidateURL(env); err != nil {
		return nil, err
	}
	if cfg.DialTimeout <= 0 || cfg.ReadTimeout <= 0 || cfg.WriteTimeout <= 0 ||
		cfg.PoolSize < 1 || cfg.PoolSize > 500 {
		return nil, errors.New("redis: invalid pool or timeout settings")
	}
	opts, err := goredis.ParseURL(cfg.URL)
	if err != nil {
		return nil, errors.New("redis: invalid REDIS_URL")
	}
	if env == config.EnvProduction && (opts.TLSConfig == nil ||
		opts.TLSConfig.InsecureSkipVerify || opts.TLSConfig.ServerName == "") {
		return nil, errors.New("redis: verified TLS required")
	}

	opts.DialTimeout = cfg.DialTimeout
	opts.ReadTimeout = cfg.ReadTimeout
	opts.WriteTimeout = cfg.WriteTimeout
	opts.ContextTimeoutEnabled = true
	opts.PoolSize = cfg.PoolSize
	opts.MaxActiveConns = cfg.PoolSize
	opts.PoolTimeout = 300 * time.Millisecond
	opts.MaxRetries = 1
	opts.DialerRetries = 1

	// The driver logger is process-wide and can include raw server replies.
	// Only report sanitised status through the API's own logger and probes.
	logging.Disable()
	return &Client{pool: goredis.NewClient(opts)}, nil
}

// Ping caps the entire probe, including pool waits, handshakes and retries.
func (c *Client) Ping(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	if pong, err := c.pool.Ping(ctx).Result(); err != nil || pong != "PONG" {
		return errors.New("redis: ping failed")
	}
	return nil
}

// Close releases the pool after the HTTP server drains its requests.
func (c *Client) Close() error {
	if err := c.pool.Close(); err != nil {
		return errors.New("redis: close failed")
	}
	return nil
}
