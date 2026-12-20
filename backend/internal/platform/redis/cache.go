package redis

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"regexp"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

var (
	// ErrCacheMiss indicates an absent, expired or still-loading entry.
	ErrCacheMiss = errors.New("redis: cache miss")
	// ErrCacheUnavailable includes disabled Redis, timeouts and driver errors.
	ErrCacheUnavailable = errors.New("redis: cache unavailable")
	// ErrInvalidCacheValue never exposes a payload or codec diagnostic.
	ErrInvalidCacheValue = errors.New("redis: invalid cache value")

	cacheNamespace = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)
)

const (
	cacheTimeout = 250 * time.Millisecond
	fillPrefix   = "!loading:"
)

// PublicValue is an explicit opt-in for reviewed, public JSON objects only.
// Validate the schema and contents on both reads and writes. Never implement
// this for credentials, identity/session state, secrets or financial data.
type PublicValue interface {
	ValidForCache() bool
}

// Cache is a typed, best-effort cache. IDs are opaque 32-byte digests.
// Never use a cache hit to grant access or enforce a security decision.
type Cache[T PublicValue] struct {
	client *Client
	prefix string
	ttl    time.Duration
	log    *slog.Logger
}

// NewCache binds one static namespace and TTL to a value type. A nil client
// disables caching. GetOrLoad still calls the source in that case.
func NewCache[T PublicValue](client *Client, namespace string, ttl time.Duration, log *slog.Logger) (*Cache[T], error) {
	if !cacheNamespace.MatchString(namespace) || ttl < time.Millisecond {
		return nil, errors.New("redis: invalid cache namespace or TTL")
	}
	return &Cache[T]{client: client, prefix: "payplan:cache:v1:" + namespace + ":", ttl: ttl, log: log}, nil
}

func (c *Cache[T]) key(id [32]byte) string {
	return c.prefix + hex.EncodeToString(id[:])
}

func encodeValue[T PublicValue](v T) ([]byte, error) {
	raw, err := json.Marshal(v)
	if err != nil || len(raw) == 0 || raw[0] != '{' || !v.ValidForCache() {
		return nil, ErrInvalidCacheValue
	}
	return raw, nil
}

func decodeValue[T PublicValue](raw []byte) (T, error) {
	var zero, v T
	if bytes.HasPrefix(raw, []byte(fillPrefix)) {
		return zero, ErrCacheMiss
	}
	if len(raw) == 0 || raw[0] != '{' || json.Unmarshal(raw, &v) != nil || !v.ValidForCache() {
		return zero, ErrInvalidCacheValue
	}
	return v, nil
}

func (c *Cache[T]) result(ctx context.Context, op string, err error) error {
	if err == nil {
		return nil
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if c.log != nil {
		c.log.WarnContext(ctx, "redis cache operation failed", "operation", op)
	}
	return ErrCacheUnavailable
}

// Get distinguishes a miss from invalid data and transport failure.
func (c *Cache[T]) Get(ctx context.Context, id [32]byte) (T, error) {
	var zero T
	if c.client == nil {
		return zero, ErrCacheUnavailable
	}
	probe, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	raw, err := c.client.pool.Get(probe, c.key(id)).Bytes()
	if errors.Is(err, goredis.Nil) {
		return zero, ErrCacheMiss
	}
	if err != nil {
		return zero, c.result(ctx, "get", err)
	}
	return decodeValue[T](raw)
}

// Set replaces an entry and its expiration in one command.
func (c *Cache[T]) Set(ctx context.Context, id [32]byte, value T) error {
	if c.client == nil {
		return ErrCacheUnavailable
	}
	raw, err := encodeValue(value)
	if err != nil {
		return err
	}
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	return c.result(ctx, "set", c.client.pool.Set(op, c.key(id), raw, c.ttl).Err())
}

// Delete invalidates a value or pending fill. An absent key is a success.
// Call after committing the authoritative change and handle any failure.
func (c *Cache[T]) Delete(ctx context.Context, id [32]byte) error {
	if c.client == nil {
		return ErrCacheUnavailable
	}
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	return c.result(ctx, "delete", c.client.pool.Del(op, c.key(id)).Err())
}

// Only replace our own pending fill or the exact corrupt value we observed.
// A concurrent DEL, expiry or newer SET wins, including across API instances.
const publishIfUnchanged = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
    if ARGV[2] == '' then
        return redis.call('DEL', KEYS[1])
    end
    return redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
end
return 0`

// A failed load or rejected value releases the marker for an immediate retry.
// Cache errors cannot replace the source result. Orphan markers expire on their own.
func (c *Cache[T]) finishFill(ctx context.Context, key string, previous, value []byte) {
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	err := c.client.pool.Eval(op, publishIfUnchanged, []string{key}, previous, value, c.ttl.Milliseconds()).Err()
	_ = c.result(ctx, "fill", err)
}

// GetOrLoad returns the authoritative loader's result on miss or cache failure.
// Concurrent callers may load independently. Only the fill owner publishes.
// The loader runs under the caller's context, outside the Redis time budget.
func (c *Cache[T]) GetOrLoad(ctx context.Context, id [32]byte, load func(context.Context) (T, error)) (T, error) {
	var zero T
	if err := ctx.Err(); err != nil {
		return zero, err
	}
	if c.client == nil {
		return load(ctx)
	}

	key := c.key(id)
	marker := fillPrefix + rand.Text()
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	raw, err := c.client.pool.SetArgs(op, key, marker, goredis.SetArgs{
		Mode: "NX", Get: true, TTL: min(c.ttl, 5*time.Second),
	}).Bytes()
	cancel()
	if ctx.Err() != nil {
		return zero, ctx.Err()
	}

	switch {
	case errors.Is(err, goredis.Nil):
		// Redis 7 SET NX GET installed our short-lived marker on a miss.
		raw = []byte(marker)
	case err != nil:
		_ = c.result(ctx, "lookup", err)
		return load(ctx)
	default:
		v, decodeErr := decodeValue[T](raw)
		if decodeErr == nil {
			return v, nil
		}
		if errors.Is(decodeErr, ErrCacheMiss) {
			return load(ctx) // Another caller owns the fill.
		}
		if c.log != nil {
			c.log.WarnContext(ctx, "invalid redis cache entry")
		}
	}

	v, loadErr := load(ctx)
	if ctx.Err() != nil {
		return zero, ctx.Err()
	}
	if loadErr != nil {
		c.finishFill(ctx, key, raw, nil)
		return zero, loadErr
	}
	encoded, err := encodeValue(v)
	if err != nil {
		if c.log != nil {
			c.log.WarnContext(ctx, "skipped invalid redis cache value")
		}
		encoded = nil
	}
	c.finishFill(ctx, key, raw, encoded)
	return v, nil
}
