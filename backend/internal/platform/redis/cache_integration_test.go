package redis

import (
	"bytes"
	"context"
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

func liveCache(t *testing.T, ttl time.Duration, logger *slog.Logger) *Cache[publicRecord] {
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
	c, err := NewCache[publicRecord](client, "demo", ttl, logger)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func randomID() [32]byte {
	var id [32]byte
	rand.Read(id[:])
	return id
}

func TestIntegrationCacheLifecycle(t *testing.T) {
	c := liveCache(t, 500*time.Millisecond, nil)
	ctx, id := t.Context(), randomID()
	if c.key(id) != "payplan:cache:v1:demo:"+hex.EncodeToString(id[:]) {
		t.Fatal("unexpected key format")
	}
	if _, err := c.Get(ctx, id); !errors.Is(err, ErrCacheMiss) {
		t.Fatal("new key was not a miss")
	}
	if err := c.Set(ctx, id, publicRecord{1}); err != nil {
		t.Fatal(err)
	}
	if err := c.Set(ctx, id, publicRecord{}); !errors.Is(err, ErrInvalidCacheValue) {
		t.Fatal("accepted invalid value")
	}
	if v, err := c.Get(ctx, id); err != nil || v.Revision != 1 {
		t.Fatal("value did not round trip")
	}
	other, err := NewCache[publicRecord](c.client, "other", time.Minute, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := other.Get(ctx, id); !errors.Is(err, ErrCacheMiss) {
		t.Fatal("namespace collision")
	}
	ttl, err := c.client.pool.PTTL(ctx, c.key(id)).Result()
	if err != nil || ttl <= 0 || ttl > c.ttl {
		t.Fatal("unexpected expiration")
	}
	time.Sleep(ttl + 50*time.Millisecond)
	if _, err := c.Get(ctx, id); !errors.Is(err, ErrCacheMiss) {
		t.Fatal("entry did not expire")
	}
}

func TestIntegrationCacheAsideAndInvalidation(t *testing.T) {
	c := liveCache(t, time.Minute, nil)
	ctx, id := t.Context(), randomID()
	calls := 0
	load := func(context.Context) (publicRecord, error) {
		calls++
		return publicRecord{calls}, nil
	}
	for range 2 {
		v, err := c.GetOrLoad(ctx, id, load)
		if err != nil || v.Revision != 1 || calls != 1 {
			t.Fatal("expected one source read followed by a hit")
		}
	}
	for range 2 {
		if err := c.Delete(ctx, id); err != nil {
			t.Fatal(err)
		}
	}
	if v, err := c.GetOrLoad(ctx, id, load); err != nil || v.Revision != 2 {
		t.Fatal("delete did not force a fresh read")
	}
	sourceErr := errors.New("source unavailable")
	failed := randomID()
	_, err := c.GetOrLoad(ctx, failed, func(context.Context) (publicRecord, error) {
		return publicRecord{3}, sourceErr
	})
	if !errors.Is(err, sourceErr) {
		t.Fatal("lost source error")
	}
	if _, err := c.Get(ctx, failed); !errors.Is(err, ErrCacheMiss) {
		t.Fatal("failed source read was cached")
	}
	if _, err := c.GetOrLoad(ctx, failed, load); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Get(ctx, failed); err != nil {
		t.Fatal("a failed load prevented immediate refill")
	}
}

func TestIntegrationCacheCorruption(t *testing.T) {
	var logs bytes.Buffer
	c := liveCache(t, time.Minute, slog.New(slog.NewJSONHandler(&logs, nil)))
	ctx, id := t.Context(), randomID()
	for _, raw := range []string{`{"Revision":"private-sentinel"}`, "{", "null", `{"Revision":-1}`} {
		if err := c.client.pool.Set(ctx, c.key(id), raw, c.ttl).Err(); err != nil {
			t.Fatal("could not inject corrupt entry")
		}
		if _, err := c.Get(ctx, id); !errors.Is(err, ErrInvalidCacheValue) {
			t.Fatal("invalid entry was accepted")
		}
		v, err := c.GetOrLoad(ctx, id, func(context.Context) (publicRecord, error) {
			return publicRecord{4}, nil
		})
		if err != nil || v.Revision != 4 {
			t.Fatal("fallback failed")
		}
		if got, err := c.Get(ctx, id); err != nil || got != v {
			t.Fatal("invalid entry was not repaired")
		}
	}
	if logs.Len() == 0 || strings.Contains(logs.String(), "private-sentinel") ||
		strings.Contains(logs.String(), hex.EncodeToString(id[:])) {
		t.Fatal("missing or unsafe cache diagnostics")
	}
}

func TestIntegrationCacheConcurrentInvalidation(t *testing.T) {
	a := liveCache(t, time.Minute, nil)
	b := liveCache(t, time.Minute, nil)
	ctx := t.Context()
	for _, replace := range []bool{false, true} {
		id := randomID()
		// Interleave a committed change on a second instance before the first publishes.
		_, err := a.GetOrLoad(ctx, id, func(context.Context) (publicRecord, error) {
			if replace {
				return publicRecord{1}, b.Set(ctx, id, publicRecord{2})
			}
			return publicRecord{1}, b.Delete(ctx, id)
		})
		if err != nil {
			t.Fatal(err)
		}
		got, err := a.Get(ctx, id)
		if replace && (err != nil || got.Revision != 2) || !replace && !errors.Is(err, ErrCacheMiss) {
			t.Fatal("late fill undid invalidation or replacement")
		}
	}

	var wg sync.WaitGroup
	for n := range 16 {
		wg.Go(func() {
			id, want := randomID(), publicRecord{n + 1}
			if err := a.Set(ctx, id, want); err != nil {
				t.Error(err)
				return
			}
			if got, err := b.Get(ctx, id); err != nil || got != want {
				t.Error("concurrent read mismatch")
			}
			if err := b.Delete(ctx, id); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
}

func TestIntegrationCacheFillFailurePreservesSource(t *testing.T) {
	c := liveCache(t, time.Minute, nil)
	ctx, id := t.Context(), randomID()
	// Drop the connection after the miss and before publishing the result.
	// Use a separate pool so the normal cleanup still owns the original.
	client, err := New(testConfig(os.Getenv("PAYPLAN_TEST_REDIS_URL")), config.EnvTesting)
	if err != nil {
		t.Fatal(err)
	}
	writer, err := NewCache[publicRecord](client, "demo", time.Minute, nil)
	if err != nil {
		_ = client.Close()
		t.Fatal(err)
	}
	got, err := writer.GetOrLoad(ctx, id, func(context.Context) (publicRecord, error) {
		return publicRecord{9}, client.Close()
	})
	if err != nil || got.Revision != 9 {
		t.Fatal("cache write failure replaced the source result")
	}
	if _, err := c.Get(ctx, id); !errors.Is(err, ErrCacheMiss) {
		t.Fatal("pending marker exposed as a cache entry")
	}
}

func TestIntegrationCacheOutageRecovery(t *testing.T) {
	// CLIENT PAUSE affects every client. Only opt in on a disposable, exclusive
	// instance, with go test -p 1 to serialise packages using that instance.
	if os.Getenv("PAYPLAN_TEST_REDIS_EXCLUSIVE") != "1" {
		t.Skip("requires exclusive disposable Redis")
	}
	var logs bytes.Buffer
	c := liveCache(t, time.Minute, slog.New(slog.NewJSONHandler(&logs, nil)))
	ctx, id := t.Context(), randomID()
	if err := c.client.pool.ClientPause(ctx, 1500*time.Millisecond).Err(); err != nil {
		t.Fatal("could not pause isolated Redis")
	}
	start := time.Now()
	load := func(ctx context.Context) (publicRecord, error) {
		return publicRecord{7}, ctx.Err()
	}
	if v, err := c.GetOrLoad(ctx, id, load); err != nil || v.Revision != 7 || time.Since(start) > time.Second {
		t.Fatal("expected bounded fallback to healthy source")
	}
	if err := c.Delete(ctx, id); !errors.Is(err, ErrCacheUnavailable) {
		t.Fatal("outage was reported as successful invalidation")
	}
	if logs.Len() == 0 || strings.Contains(logs.String(), "redis://") || strings.Contains(logs.String(), c.key(id)) {
		t.Fatal("missing or unsafe outage log")
	}
	deadline := time.Now().Add(5 * time.Second)
	for c.client.Ping(ctx) != nil {
		if time.Now().After(deadline) {
			t.Fatal("Redis failed to recover")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if _, err := c.GetOrLoad(ctx, id, load); err != nil {
		t.Fatal(err)
	}
	if v, err := c.Get(ctx, id); err != nil || v.Revision != 7 {
		t.Fatal("same client did not resume caching")
	}
}
