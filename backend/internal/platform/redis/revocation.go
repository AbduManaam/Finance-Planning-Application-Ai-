package redis

import (
	"context"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
)

// Out-of-order post-commit notifications must never move the cutoff backwards.
var advanceCutoff = goredis.NewScript(`
local old = tonumber(redis.call("GET", KEYS[1]))
if not old or old < tonumber(ARGV[1]) then
 return redis.call("SET", KEYS[1], ARGV[1], "EX", 900)
end
return 0`)

// MarkRevokedBefore publishes a denial hint. PostgreSQL alone decides eligibility.
func (c *Client) MarkRevokedBefore(ctx context.Context, user uuid.UUID, at time.Time) error {
	if c == nil || c.pool == nil || user == uuid.Nil || at.IsZero() {
		return ErrCacheUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	if err := advanceCutoff.Run(ctx, c.pool, []string{"auth:revoked_before:" + user.String()}, at.Unix()).Err(); err != nil {
		return ErrCacheUnavailable
	}
	return nil
}

// MarkSessionRevoked publishes a denial only after PostgreSQL commits.
// PublicValue intentionally excludes session state. Never cache a grant.
func (c *Client) MarkSessionRevoked(ctx context.Context, session uuid.UUID, ttl time.Duration) error {
	return c.markDenied(ctx, "auth:session_revoked:", session, ttl)
}

// MarkTokenRevoked bans only the access token presented for its own session.
func (c *Client) MarkTokenRevoked(ctx context.Context, jti uuid.UUID, ttl time.Duration) error {
	return c.markDenied(ctx, "auth:jti_ban:", jti, ttl)
}

func (c *Client) markDenied(ctx context.Context, prefix string, id uuid.UUID, ttl time.Duration) error {
	if c == nil || c.pool == nil || id == uuid.Nil {
		return ErrCacheUnavailable
	}
	if ttl < time.Millisecond {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	if err := c.pool.Set(ctx, prefix+id.String(), "1", min(ttl, 15*time.Minute)).Err(); err != nil {
		return ErrCacheUnavailable
	}
	return nil
}
