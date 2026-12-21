package redis

import (
	"context"
	"encoding/hex"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

// GoogleNonceTTL is shared by the Redis reservation and the challenge response.
const GoogleNonceTTL = 5 * time.Minute

// The nonce is security state. It must never fall back to an in-process cache.
func googleNonceKey(handle [32]byte) string {
	return "payplan:oidc:google:nonce:v1:" + hex.EncodeToString(handle[:])
}

// ReserveGoogleNonce stores only digests for a five-minute challenge.
func (c *Client) ReserveGoogleNonce(ctx context.Context, handle, digest [32]byte) error {
	if c == nil || c.pool == nil {
		return ErrCacheUnavailable
	}
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	ok, err := c.pool.SetNX(op, googleNonceKey(handle), digest[:], GoogleNonceTTL).Result()
	if err != nil || !ok {
		return ErrCacheUnavailable
	}
	return nil
}

// A mismatched nonce must never consume a legitimate challenge.
var consumeGoogleNonce = goredis.NewScript(`
if redis.call("GET",KEYS[1]) == ARGV[1] then
 return redis.call("DEL",KEYS[1])
end
return 0`)

// ConsumeGoogleNonce compares and deletes in one Redis operation across API replicas.
func (c *Client) ConsumeGoogleNonce(ctx context.Context, handle, digest [32]byte) (bool, error) {
	if c == nil || c.pool == nil {
		return false, ErrCacheUnavailable
	}
	op, cancel := context.WithTimeout(ctx, cacheTimeout)
	defer cancel()
	n, err := consumeGoogleNonce.Run(op, c.pool, []string{googleNonceKey(handle)}, digest[:]).Int64()
	if err != nil {
		return false, ErrCacheUnavailable
	}
	return n == 1, nil
}
