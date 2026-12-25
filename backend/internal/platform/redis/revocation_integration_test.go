package redis

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestIntegrationRecoveryCutoff(t *testing.T) {
	c := liveCache(t, time.Minute, nil).client
	id, now := uuid.New(), time.Now()
	key := "auth:revoked_before:" + id.String()
	for _, at := range []time.Time{now, now.Add(time.Minute), now} {
		if err := c.MarkRevokedBefore(t.Context(), id, at); err != nil {
			t.Fatal(err)
		}
	}
	cutoff, err := c.pool.Get(t.Context(), key).Int64()
	if err != nil || cutoff != now.Add(time.Minute).Unix() {
		t.Fatal("cutoff regressed")
	}
	ttl, err := c.pool.PTTL(t.Context(), key).Result()
	if err != nil || ttl < 14*time.Minute || ttl > 15*time.Minute {
		t.Fatal("invalid cutoff expiry")
	}
}
