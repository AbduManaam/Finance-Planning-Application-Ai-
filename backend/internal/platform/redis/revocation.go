package redis

import (
	"context"
	"time"

	"github.com/google/uuid"
)

// MarkSessionRevoked publishes a denial only after PostgreSQL commits.
// PublicValue intentionally excludes session state. Never cache a grant.
func (c *Client) MarkSessionRevoked(ctx context.Context, session uuid.UUID, ttl time.Duration) error {
	if c == nil || c.pool == nil || session == uuid.Nil {
		return ErrCacheUnavailable
	}
	if ttl < time.Millisecond {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	if err := c.pool.Set(ctx, "auth:session_revoked:"+session.String(), "1", min(ttl, 15*time.Minute)).Err(); err != nil {
		return ErrCacheUnavailable
	}
	return nil
}
