package redis

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"payplan/backend/internal/config"
)

func liveLimiter(t *testing.T, p RateLimitPolicy, secret []byte, closed bool, log *slog.Logger) *RateLimiter {
	t.Helper()
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	cfg := testConfig(raw)
	cfg.PoolSize = 8
	client, err := New(cfg, config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := client.Close(); err != nil {
			t.Error(err)
		}
	})
	env := config.EnvProduction
	if !closed {
		env = config.EnvTesting
	}
	l, err := NewRateLimiter(client, limitConfig(env, closed), p, secret, log)
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Ping(t.Context()); err != nil {
		t.Fatal(err)
	}
	return l
}

// Each run gets its own policy index even when a developer reuses test Redis.
func isolatedPolicy() RateLimitPolicy {
	p := limitPolicy()
	p.Name = "test_" + strings.ToLower(rand.Text())
	return p
}

func TestIntegrationRateLimitQuotaAndIsolation(t *testing.T) {
	p, secret := isolatedPolicy(), limitSecret()
	a := liveLimiter(t, p, secret, true, nil)
	ctx := t.Context()
	const id = "private-sentinel@example.org"
	for i := range p.Limit {
		d, err := a.Allow(ctx, id)
		if err != nil || !d.Allowed || d.Remaining != p.Limit-i-1 || d.RetryAfter != 0 || d.Local {
			t.Fatalf("unexpected decision %d: %+v, %v", i, d, err)
		}
	}
	key, err := a.key(id)
	if err != nil {
		t.Fatal(err)
	}
	before := a.client.pool.PTTL(ctx, key).Val()
	time.Sleep(40 * time.Millisecond)
	for range 5 {
		d, err := a.Allow(ctx, " PRIVATE-SENTINEL@example.org ")
		if err != nil || d.Allowed || d.Remaining != 0 || d.RetryAfter <= 0 || d.RetryAfter > p.Window {
			t.Fatalf("expected quota denial: %+v, %v", d, err)
		}
	}
	if after := a.client.pool.PTTL(ctx, key).Val(); after <= 0 || after >= before || before > p.Window {
		t.Fatal("rejections refreshed or removed expiration")
	}
	if d, err := a.Allow(ctx, "another@example.org"); err != nil || !d.Allowed || d.Remaining != p.Limit-1 {
		t.Fatal("independent subject quota lost")
	}
	b := liveLimiter(t, isolatedPolicy(), secret, true, nil)
	if d, err := b.Allow(ctx, id); err != nil || !d.Allowed || d.Remaining != p.Limit-1 {
		t.Fatal("independent policy quota lost")
	}
	members, err := a.client.pool.ZRange(ctx, a.prefix+"subjects", 0, -1).Result()
	if err != nil || len(members) != 2 {
		t.Fatal("expected two opaque index members")
	}
	for _, member := range members {
		digest, decodeErr := hex.DecodeString(member)
		if decodeErr != nil || len(digest) != 32 || strings.Contains(member, "example") {
			t.Fatal("unexpected identifier in Redis")
		}
	}
}

func TestIntegrationRateLimitAtomicity(t *testing.T) {
	p, secret := isolatedPolicy(), limitSecret()
	p.Limit = 12
	clients := []*RateLimiter{liveLimiter(t, p, secret, true, nil), liveLimiter(t, p, secret, true, nil)}
	const attempts = 48
	start := make(chan struct{})
	results := make(chan RateDecision, attempts)
	var wg sync.WaitGroup
	for i := range attempts {
		wg.Go(func() {
			<-start
			d, err := clients[i%2].Allow(t.Context(), "shared@example.org")
			if err != nil || d.Local {
				t.Errorf("distributed decision failed: %v", err)
			}
			results <- d
		})
	}
	close(start)
	wg.Wait()
	close(results)
	remaining := make(map[int]bool)
	for d := range results {
		if !d.Allowed {
			if d.RetryAfter <= 0 || d.Remaining != 0 {
				t.Fatal("denial missing retry information")
			}
			continue
		}
		if d.Remaining < 0 || d.Remaining >= p.Limit || remaining[d.Remaining] {
			t.Fatal("duplicate or invalid remaining allowance")
		}
		remaining[d.Remaining] = true
	}
	key, err := clients[0].key("shared@example.org")
	if err != nil {
		t.Fatal(err)
	}
	count, err := clients[1].client.pool.ZCard(t.Context(), key).Result()
	if err != nil || len(remaining) != p.Limit || count != int64(p.Limit) {
		t.Fatalf("expected exactly %d admissions, got %d and %d stored", p.Limit, len(remaining), count)
	}
}

func TestIntegrationRateLimitDriverRetry(t *testing.T) {
	p := isolatedPolicy()
	p.Limit = 1
	l := liveLimiter(t, p, limitSecret(), true, nil)
	key, err := l.key("retry@example.org")
	if err != nil {
		t.Fatal(err)
	}
	nonce := rand.Text()
	for range 2 {
		reply, err := takeRequest.Run(t.Context(), l.client.pool, []string{key, l.prefix + "subjects"},
			p.Limit, p.Window.Milliseconds(), p.Window.Milliseconds(), maxSubjects, nonce).Int64Slice()
		if err != nil || len(reply) != 3 || reply[0] != 1 || reply[1] != 0 {
			t.Fatal("retry changed the original admission")
		}
	}
	if n, err := l.client.pool.ZCard(t.Context(), key).Result(); err != nil || n != 1 {
		t.Fatal("driver retry consumed a second slot")
	}
}

func TestIntegrationLoginProgressiveCooldown(t *testing.T) {
	p, secret := isolatedPolicy(), limitSecret()
	p.Limit, p.Window, p.CooldownAfter = 8, 15*time.Minute, 3
	a, b := liveLimiter(t, p, secret, true, nil), liveLimiter(t, p, secret, true, nil)
	const email = "quota@example.org"
	ctx := t.Context()
	for range 3 {
		if d, err := a.Allow(ctx, email); err != nil || !d.Allowed {
			t.Fatal("initial admissions failed")
		}
	}
	if d, err := b.Allow(ctx, email); err != nil || d.Allowed || d.RetryAfter <= 0 || d.RetryAfter > time.Second {
		t.Fatal("missing initial cooldown")
	}
	time.Sleep(1100 * time.Millisecond)
	if d, err := b.Allow(ctx, email); err != nil || !d.Allowed || d.Remaining != 4 {
		t.Fatal("denial consumed a slot")
	}
	if d, err := a.Allow(ctx, email); err != nil || d.Allowed || d.RetryAfter <= time.Second || d.RetryAfter > 2*time.Second {
		t.Fatal("cooldown did not increase across instances")
	}
}

func TestIntegrationRateLimitSlidingExpiry(t *testing.T) {
	p := isolatedPolicy()
	p.Limit, p.Window, p.TTL = 2, time.Second, 1500*time.Millisecond
	l := liveLimiter(t, p, limitSecret(), true, nil)
	ctx := t.Context()
	const id = "window@example.org"
	allow := func() RateDecision {
		t.Helper()
		d, err := l.Allow(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	if !allow().Allowed {
		t.Fatal("first request denied")
	}
	time.Sleep(500 * time.Millisecond)
	if !allow().Allowed {
		t.Fatal("second request denied")
	}
	d := allow()
	if d.Allowed || d.RetryAfter <= 0 || d.RetryAfter > 600*time.Millisecond {
		t.Fatal("retry delay must follow the oldest live admission")
	}
	time.Sleep(d.RetryAfter + 30*time.Millisecond)
	if next := allow(); !next.Allowed || next.Remaining != 0 || allow().Allowed {
		t.Fatal("only the first admission should have expired")
	}
	key, err := l.key(id)
	if err != nil {
		t.Fatal(err)
	}
	ttl := l.client.pool.PTTL(ctx, key).Val()
	if ttl <= p.Window || ttl > p.TTL {
		t.Fatal("incorrect configured lifetime")
	}
	time.Sleep(ttl + 50*time.Millisecond)
	if count, err := l.client.pool.Exists(ctx, key, l.prefix+"subjects").Result(); err != nil || count != 0 {
		t.Fatal("bucket or index survived expiration")
	}
}

func TestIntegrationRateLimitSubjectCapacity(t *testing.T) {
	p, secret := isolatedPolicy(), limitSecret()
	p.MaxSubjects, p.Window = 1, 500*time.Millisecond
	a := liveLimiter(t, p, secret, true, nil)
	b := liveLimiter(t, p, secret, true, nil)
	ctx := t.Context()
	if d, err := a.Allow(ctx, "one@example.org"); err != nil || !d.Allowed {
		t.Fatal("initial admission failed")
	}
	if d, err := b.Allow(ctx, "two@example.org"); d.Allowed || !errors.Is(err, ErrRateLimitCapacity) {
		t.Fatal("new subject displaced live quota")
	}
	if d, err := b.Allow(ctx, "one@example.org"); err != nil || !d.Allowed || d.Remaining != 1 {
		t.Fatal("live subject lost allowance at capacity")
	}
	time.Sleep(p.Window + 50*time.Millisecond)
	if d, err := b.Allow(ctx, "two@example.org"); err != nil || !d.Allowed {
		t.Fatal("expired quota did not release capacity")
	}
}

func TestIntegrationRateLimitOutageAndRecovery(t *testing.T) {
	if os.Getenv("PAYPLAN_TEST_REDIS_EXCLUSIVE") != "1" {
		t.Skip("requires exclusive disposable Redis")
	}
	var logs bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&logs, nil))
	p, secret := isolatedPolicy(), limitSecret()
	p.Limit = 1
	strict := liveLimiter(t, p, secret, true, log)
	local := liveLimiter(t, p, secret, false, log)
	ctx := t.Context()
	const id = "private-sentinel@example.org"
	if d, err := strict.Allow(ctx, id); err != nil || !d.Allowed {
		t.Fatal("initial request failed")
	}
	if err := strict.client.pool.ClientPause(ctx, 2*time.Second).Err(); err != nil {
		t.Fatal("could not pause isolated Redis")
	}
	start := time.Now()
	if d, err := strict.Allow(ctx, id); d.Allowed || d.Local || !errors.Is(err, ErrRateLimitUnavailable) {
		t.Fatal("production must fail closed with a distinct dependency error")
	}
	if time.Since(start) > time.Second {
		t.Fatal("Redis decision exceeded deadline")
	}
	for i := range 2 {
		d, err := local.Allow(ctx, id)
		if err != nil || !d.Local || d.Allowed != (i == 0) || (i == 1 && d.RetryAfter <= 0) {
			t.Fatal("development fallback did not apply a bounded quota")
		}
	}
	if strings.Count(logs.String(), "redis rate limiter unavailable") != 2 || strings.Contains(logs.String(), "private-sentinel") ||
		strings.Contains(logs.String(), strict.prefix) || strings.Contains(logs.String(), "redis://") ||
		strings.Contains(logs.String(), strict.digest(id)) {
		t.Fatal("unsafe or missing outage log")
	}
	deadline := time.Now().Add(5 * time.Second)
	for strict.client.Ping(ctx) != nil {
		if time.Now().After(deadline) {
			t.Fatal("service did not recover")
		}
		time.Sleep(50 * time.Millisecond)
	}
	for _, l := range []*RateLimiter{strict, local} {
		if d, err := l.Allow(ctx, id); err != nil || d.Local || d.Allowed || d.RetryAfter <= 0 {
			t.Fatal("shared quota lost on recovery")
		}
		if d, err := l.Allow(ctx, rand.Text()); err != nil || d.Local || !d.Allowed {
			t.Fatal("fresh requests did not resume")
		}
	}
}
