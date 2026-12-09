package auth

import (
	"context"
	"crypto/rand"
	"fmt"
	"math/big"
	"time"

	"github.com/redis/go-redis/v9"
)

// All keys are namespaced and contain keyed hashes, never phone numbers or IP addresses.
type ephemeral struct {
	redis *redis.Client
	key   []byte
}

func (e ephemeral) hash(domain, value string) string { return keyedHash(e.key, domain, value) }

var limitScript = redis.NewScript(`
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
if n > tonumber(ARGV[1]) then return redis.call('TTL', KEYS[1]) end
return 0`)

func (e ephemeral) limit(ctx context.Context, key string, maxCount int, window time.Duration) (int, error) {
	return limitScript.Run(ctx, e.redis, []string{"payplan:auth:rate:" + key}, maxCount, int(window.Seconds())).Int()
}

// Sending a replacement never clears attempts or an active lock.
var saveOTPScript = redis.NewScript(`
if redis.call('EXISTS', KEYS[2]) == 1 then return redis.call('TTL', KEYS[2]) end
redis.call('SET', KEYS[1], ARGV[1], 'EX', 300)
return 0`)

func (e ephemeral) saveOTP(ctx context.Context, phone, device, code string) (int, error) {
	return saveOTPScript.Run(ctx, e.redis, []string{"payplan:auth:otp:" + phone, "payplan:auth:lock:" + phone}, e.hash("otp", phone+":"+device+":"+code)).Int()
}

// Atomic compare, consume, attempt count and lock. Invalid/expired attempts also count.
var verifyOTPScript = redis.NewScript(`
local lock = redis.call('TTL', KEYS[3])
if lock > 0 then return {2, lock} end
local stored = redis.call('GET', KEYS[1])
if stored and stored == ARGV[1] then
  redis.call('DEL', KEYS[1], KEYS[2])
  return {1, 0}
end
local failures = redis.call('INCR', KEYS[2])
if failures == 1 then redis.call('EXPIRE', KEYS[2], 900) end
if failures >= 5 then
  redis.call('SET', KEYS[3], '1', 'EX', 900)
  redis.call('DEL', KEYS[1], KEYS[2])
  return {2, 900}
end
return {0, 5-failures}`)

func (e ephemeral) verifyOTP(ctx context.Context, phone, device, code string) (int, int, error) {
	r, err := verifyOTPScript.Run(ctx, e.redis, []string{"payplan:auth:otp:" + phone, "payplan:auth:tries:" + phone, "payplan:auth:lock:" + phone}, e.hash("otp", phone+":"+device+":"+code)).Int64Slice()
	if err != nil {
		return 0, 0, err
	}
	return int(r[0]), int(r[1]), nil
}

func otpCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

var consumeNonceScript = redis.NewScript(`
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1])
return 1`)

func (e ephemeral) nonce(ctx context.Context, device string) (string, error) {
	nonce, err := randomToken()
	if err != nil {
		return "", err
	}
	err = e.redis.Set(ctx, "payplan:auth:nonce:"+digest(nonce), device, 5*time.Minute).Err()
	return nonce, err
}

func (e ephemeral) consumeNonce(ctx context.Context, nonce, device string) (bool, error) {
	n, err := consumeNonceScript.Run(ctx, e.redis, []string{"payplan:auth:nonce:" + digest(nonce)}, device).Int()
	return n == 1, err
}
