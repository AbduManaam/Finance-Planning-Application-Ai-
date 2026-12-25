package redis

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/netip"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	goredis "github.com/redis/go-redis/v9"

	"payplan/backend/internal/config"
)

// RateLimitScope determines how identifiers are normalised before hashing.
type RateLimitScope string

const (
	// LimitEmail trims and lowercases an email address.
	LimitEmail RateLimitScope = "email"
	// LimitSubnet groups IPv4 /24 and IPv6 /56 networks.
	LimitSubnet RateLimitScope = "subnet"
	// LimitID uses a canonical opaque ID supplied by a trusted caller.
	LimitID RateLimitScope = "id"

	limitTimeout = 250 * time.Millisecond
	maxSubjects  = 10_000
)

var (
	// ErrRateLimitUnavailable means no reliable quota decision could be made.
	ErrRateLimitUnavailable = errors.New("rate limiter unavailable")
	// ErrRateLimitCapacity denies new subjects without evicting existing quotas.
	ErrRateLimitCapacity = errors.New("rate limiter subject capacity reached")
	policyName           = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)
)

// RateLimitPolicy defines one static operation and scope shared across replicas.
// TTL defaults to Window. MaxSubjects defaults to 10,000 per policy and scope.
type RateLimitPolicy struct {
	Name        string
	Scope       RateLimitScope
	Limit       int
	Window      time.Duration
	TTL         time.Duration
	MaxSubjects int
	// CooldownAfter enables a Redis-only delay after this many admissions
	// in the window. It doubles from one second up to one minute.
	CooldownAfter int
}

// RateDecision describes one attempt. RetryAfter is positive for quota denials.
// Local signals a degraded, per-process decision in development or testing.
type RateDecision struct {
	Allowed    bool
	Remaining  int
	RetryAfter time.Duration
	Local      bool
}

// RateLimiter is shared by all requests for one policy. It borrows the B04.1 pool.
type RateLimiter struct {
	client      *Client
	policy      RateLimitPolicy
	prefix      string
	digest      func(string) string
	log         *slog.Logger
	unavailable atomic.Bool
	mu          sync.Mutex
	local       map[string][]time.Time
}

// NewRateLimiter requires a dedicated random 32-byte secret, identical on every
// replica within a deployment. Never derive a policy name from request data.
func NewRateLimiter(client *Client, cfg config.Config, p RateLimitPolicy, secret []byte, log *slog.Logger) (*RateLimiter, error) {
	if p.TTL == 0 {
		p.TTL = p.Window
	}
	if p.MaxSubjects == 0 {
		p.MaxSubjects = maxSubjects
	}
	if p.CooldownAfter < 0 || p.CooldownAfter >= p.Limit || (p.CooldownAfter > 0 && !cfg.Security.RateLimitFailClosed) ||
		!policyName.MatchString(p.Name) || (p.Scope != LimitEmail && p.Scope != LimitSubnet && p.Scope != LimitID) ||
		p.Limit < 1 || p.Limit > 1000 || p.MaxSubjects < 1 || p.MaxSubjects > maxSubjects ||
		p.Window < time.Millisecond || p.Window > 24*time.Hour || p.Window%time.Millisecond != 0 ||
		p.TTL < p.Window || p.TTL > 2*p.Window || p.TTL%time.Millisecond != 0 {
		return nil, errors.New("invalid rate limit policy")
	}
	if len(secret) != 32 || bytes.Equal(secret, make([]byte, 32)) {
		return nil, errors.New("invalid rate limit secret")
	}
	if log == nil {
		log = slog.Default()
	}
	// The hash tag puts the subject and its bounded index in the same Redis slot.
	prefix := "payplan:ratelimit:v1:{" + p.Name + ":" + string(p.Scope) + "}:"
	key := bytes.Clone(secret)
	l := &RateLimiter{client: client, policy: p, prefix: prefix, log: log}
	l.digest = func(id string) string {
		mac := hmac.New(sha256.New, key)
		mac.Write([]byte(prefix))
		mac.Write([]byte(id))
		return hex.EncodeToString(mac.Sum(nil))
	}
	if !cfg.Security.RateLimitFailClosed {
		if cfg.Env != config.EnvDevelopment && cfg.Env != config.EnvTesting {
			return nil, errors.New("local rate limiting requires development or testing")
		}
		l.local = make(map[string][]time.Time)
	}
	return l, nil
}

func (l *RateLimiter) key(subject string) (string, error) {
	// A canonical 320-code-point email can exceed the generic byte cap.
	if len(subject) > 1024 && (l.policy.Scope != LimitEmail || len(subject) > 320*utf8.UTFMax ||
		!utf8.ValidString(subject) || utf8.RuneCountInString(subject) > 320) {
		return "", errors.New("invalid rate limit identifier")
	}
	if strings.TrimSpace(subject) == "" {
		return "", errors.New("invalid rate limit identifier")
	}
	subject = strings.TrimSpace(subject)
	switch l.policy.Scope {
	case LimitEmail:
		subject = strings.ToLower(subject)
	case LimitSubnet:
		addr, err := netip.ParseAddr(subject)
		if err != nil || addr.Zone() != "" {
			return "", errors.New("invalid rate limit address")
		}
		addr = addr.Unmap()
		bits := 56
		if addr.Is4() {
			bits = 24
		}
		subject = netip.PrefixFrom(addr, bits).Masked().String()
	}
	return l.prefix + l.digest(subject), nil
}

// Redis 7 executes the complete sliding-window decision atomically. Use the
// server clock and one random member per call, reused on driver retries.
// Only admitted requests advance expiry. The index bounds subject cardinality.
var takeRequest = goredis.NewScript(`
local bucket, subjects = KEYS[1], KEYS[2]
local digest = string.sub(bucket, -64)
local limit, window, ttl, cap = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
redis.call('ZREMRANGEBYSCORE', bucket, '-inf', now - window)
local used = redis.call('ZCARD', bucket)
if redis.call('ZSCORE', bucket, ARGV[5]) then
    return {1, math.max(0, limit - used), 0}
end
if used >= limit then
    local first = redis.call('ZRANGE', bucket, used - limit, used - limit, 'WITHSCORES')
    return {0, 0, tonumber(first[2]) + window - now}
end
local after = tonumber(ARGV[6]) or 0
if after > 0 and used >= after then
    local last = redis.call('ZRANGE', bucket, -1, -1, 'WITHSCORES')
    local delay = math.min(60, 2 ^ math.min(6, used - after)) * 1000
    local retry = tonumber(last[2]) + math.min(window, delay) - now
    if retry > 0 then return {0, 0, retry} end
end
redis.call('ZREMRANGEBYSCORE', subjects, '-inf', now)
if redis.call('ZCARD', subjects) >= cap and not redis.call('ZSCORE', subjects, digest) then
    return {-1, 0, 0}
end
redis.call('ZADD', subjects, now + ttl, digest)
redis.call('PEXPIRE', subjects, ttl)
redis.call('ZADD', bucket, now, ARGV[5])
redis.call('PEXPIRE', bucket, ttl)
return {1, limit - used - 1, 0}
`)

// Allow consumes one request if permitted. A non-nil error always denies the
// request. A quota denial is a normal result and carries a retry duration.
func (l *RateLimiter) Allow(ctx context.Context, subject string) (RateDecision, error) {
	if err := ctx.Err(); err != nil {
		return RateDecision{}, err
	}
	key, err := l.key(subject)
	if err != nil {
		return RateDecision{}, err
	}
	if l.client != nil {
		op, cancel := context.WithTimeout(ctx, limitTimeout)
		p := l.policy
		reply, err := takeRequest.Run(op, l.client.pool, []string{key, l.prefix + "subjects"},
			p.Limit, p.Window.Milliseconds(), p.TTL.Milliseconds(), p.MaxSubjects, rand.Text(), p.CooldownAfter).Int64Slice()
		cancel()
		if ctx.Err() != nil {
			return RateDecision{}, ctx.Err()
		}
		if err == nil && len(reply) == 3 {
			l.unavailable.Store(false)
			switch reply[0] {
			case 1:
				return RateDecision{Allowed: true, Remaining: int(reply[1])}, nil
			case 0:
				return RateDecision{RetryAfter: time.Duration(reply[2]) * time.Millisecond}, nil
			case -1:
				return RateDecision{}, ErrRateLimitCapacity
			}
		}
	}

	// Never log driver errors, scripts, caller identifiers, digests or keys.
	if !l.unavailable.Swap(true) {
		l.log.WarnContext(ctx, "redis rate limiter unavailable", "local_fallback", l.local != nil)
	}
	if l.local == nil {
		return RateDecision{}, ErrRateLimitUnavailable
	}
	return l.allowLocal(ctx, key)
}

// The opt-in development fallback has no workers and never evicts live quotas.
func (l *RateLimiter) allowLocal(ctx context.Context, key string) (RateDecision, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return RateDecision{}, err
	}
	now := time.Now()
	cutoff := now.Add(-l.policy.Window)
	hits := l.local[key]
	if len(hits) == 0 && len(l.local) >= min(l.policy.MaxSubjects, 1024) {
		for id, times := range l.local {
			if !times[len(times)-1].After(cutoff) {
				delete(l.local, id)
				break
			}
		}
		if len(l.local) >= min(l.policy.MaxSubjects, 1024) {
			return RateDecision{}, ErrRateLimitCapacity
		}
	}
	for len(hits) > 0 && !hits[0].After(cutoff) {
		hits = hits[1:]
	}
	if len(hits) >= l.policy.Limit {
		return RateDecision{Local: true, RetryAfter: hits[0].Sub(cutoff)}, nil
	}
	l.local[key] = append(hits, now)
	return RateDecision{Local: true, Allowed: true, Remaining: l.policy.Limit - len(hits) - 1}, nil
}
