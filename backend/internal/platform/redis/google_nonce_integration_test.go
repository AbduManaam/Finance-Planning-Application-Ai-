package redis

import (
	"bytes"
	"errors"
	"testing"
	"time"
)

func TestIntegrationGoogleNonceExpiry(t *testing.T) {
	client := liveCache(t, time.Minute, nil).client
	ctx := t.Context()
	handle, digest := randomID(), randomID()
	if err := client.ReserveGoogleNonce(ctx, handle, digest); err != nil {
		t.Fatal(err)
	}
	if err := client.ReserveGoogleNonce(ctx, handle, randomID()); !errors.Is(err, ErrCacheUnavailable) {
		t.Fatal("challenge overwritten")
	}
	key := googleNonceKey(handle)
	ttl, err := client.pool.PTTL(ctx, key).Result()
	if err != nil || ttl > 5*time.Minute || ttl < 4*time.Minute {
		t.Fatal("unexpected nonce TTL")
	}
	value, err := client.pool.Get(ctx, key).Bytes()
	if err != nil || !bytes.Equal(value, digest[:]) {
		t.Fatal("unexpected Redis contents")
	}
	if err := client.pool.PExpire(ctx, key, time.Millisecond).Err(); err != nil {
		t.Fatal("could not shorten fixture lifetime")
	}
	time.Sleep(15 * time.Millisecond)
	if ok, err := client.ConsumeGoogleNonce(ctx, handle, digest); err != nil || ok {
		t.Fatal("expired nonce accepted")
	}
}
