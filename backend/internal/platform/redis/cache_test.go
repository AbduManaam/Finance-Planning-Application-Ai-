package redis

import (
	"context"
	"errors"
	"testing"
	"time"
)

type publicRecord struct {
	Revision int
}

func (r publicRecord) ValidForCache() bool { return r.Revision > 0 }

func TestCacheConfiguration(t *testing.T) {
	for _, ns := range []string{"", "raw@example.org", "127.0.0.1", "a:b", "*", " leading"} {
		if _, err := NewCache[publicRecord](nil, ns, time.Minute, nil); err == nil {
			t.Error("expected invalid namespace to be rejected")
		}
	}
	for _, ttl := range []time.Duration{0, -time.Second, time.Microsecond} {
		if _, err := NewCache[publicRecord](nil, "demo", ttl, nil); err == nil {
			t.Error("expected invalid TTL to be rejected")
		}
	}
}

func TestCacheOptionalAndCancelled(t *testing.T) {
	c, err := NewCache[publicRecord](nil, "demo", time.Minute, nil)
	if err != nil {
		t.Fatal(err)
	}
	id := [32]byte{1}
	ctx := t.Context()
	if _, err := c.Get(ctx, id); !errors.Is(err, ErrCacheUnavailable) {
		t.Fatal("missing Redis must be distinct from a cache miss")
	}
	if err := c.Delete(ctx, id); !errors.Is(err, ErrCacheUnavailable) {
		t.Fatal("must not claim invalidation without Redis")
	}
	calls := 0
	load := func(context.Context) (publicRecord, error) {
		calls++
		return publicRecord{1}, nil
	}
	if v, err := c.GetOrLoad(ctx, id, load); err != nil || v.Revision != 1 || calls != 1 {
		t.Fatal("expected direct source read")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := c.GetOrLoad(cancelled, id, load); !errors.Is(err, context.Canceled) || calls != 1 {
		t.Fatal("cancelled request reached the loader")
	}
}

type brokenRecord struct{}

func (brokenRecord) ValidForCache() bool          { return true }
func (brokenRecord) MarshalJSON() ([]byte, error) { return nil, errors.New("private diagnostic") }

func TestCacheEncodingFailureIsSanitised(t *testing.T) {
	if _, err := encodeValue(brokenRecord{}); !errors.Is(err, ErrInvalidCacheValue) || err.Error() != ErrInvalidCacheValue.Error() {
		t.Fatal("unexpected encoding error")
	}
}
