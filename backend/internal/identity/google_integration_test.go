package identity

import (
	"errors"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/redis"
)

func googleRedis(t *testing.T) *redis.Client {
	t.Helper()
	raw := os.Getenv("PAYPLAN_TEST_REDIS_URL")
	if raw == "" {
		t.Skip("PAYPLAN_TEST_REDIS_URL not set")
	}
	client, err := redis.New(config.RedisConfig{URL: raw, PoolSize: 16, DialTimeout: time.Second, ReadTimeout: 250 * time.Millisecond, WriteTimeout: 250 * time.Millisecond}, config.EnvTesting)
	if err != nil {
		t.Fatal("Redis setup failed")
	}
	t.Cleanup(func() { _ = client.Close() })
	return client
}

func TestIntegrationGoogleNonce(t *testing.T) {
	client := googleRedis(t)
	v, clk, key := googleFixture(t, client)
	ctx := t.Context()
	c, err := v.IssueNonce(ctx, testGoogleDevice)
	if err != nil || !validChallengePart(c.Handle) || !validChallengePart(c.Nonce) || c.Handle == c.Nonce {
		t.Fatal("invalid challenge")
	}
	other, err := v.IssueNonce(ctx, testGoogleDevice)
	if err != nil || c.Handle == other.Handle || c.Nonce == other.Nonce {
		t.Fatal("challenge repeated")
	}
	valid := googleClaims(clk, c.Nonce)
	otherClient := *v
	otherClient.audience = testAndroid
	if otherClient.loginBinding(testGoogleDevice) == v.loginBinding(testGoogleDevice) {
		t.Fatal("challenge missing client binding")
	}
	raw := signGoogle(t, key, "first", valid)
	deny := func(token, handle string, want error) {
		t.Helper()
		got, err := v.Verify(ctx, token, handle, testGoogleDevice)
		if !errors.Is(err, want) || got != (GoogleIdentity{}) {
			t.Fatal("unexpected nonce decision")
		}
	}
	deny(raw, "", ErrGoogleToken)
	deny(raw, other.Handle, ErrGoogleToken)
	deny(signGoogle(t, key, "first", googleClaims(clk, other.Nonce)), c.Handle, ErrGoogleToken)
	delete(valid, "nonce")
	deny(signGoogle(t, key, "first", valid), c.Handle, ErrGoogleToken)
	valid["nonce"] = c.Nonce
	valid["email_verified"] = false
	deny(signGoogle(t, key, "first", valid), c.Handle, ErrGoogleToken)
	deny(signGoogle(t, testGoogleKey(t), "first", googleClaims(clk, c.Nonce)), c.Handle, ErrGoogleToken)
	id, err := v.Verify(ctx, raw, c.Handle, testGoogleDevice)
	if err != nil || id.Subject != testSubject || !id.AuthoritativeEmail {
		t.Fatal("valid signed nonce rejected")
	}
	deny(raw, c.Handle, ErrGoogleToken)
	if err := client.Close(); err != nil {
		t.Fatal("failed to close Redis")
	}
	deny(signGoogle(t, key, "first", googleClaims(clk, other.Nonce)), other.Handle, ErrGoogleUnavailable)
	if challenge, err := v.IssueNonce(ctx, testGoogleDevice); !errors.Is(err, ErrGoogleUnavailable) || challenge != (GoogleChallenge{}) {
		t.Fatal("nonce issued without Redis")
	}
}

func TestIntegrationGoogleNonceConcurrent(t *testing.T) {
	v, clk, key := googleFixture(t, googleRedis(t))
	second, err := NewGoogleVerifier(googleRedis(t), clk)
	if err != nil {
		t.Fatal(err)
	}
	second.keys.client.Transport = v.keys.client.Transport
	c, err := v.IssueNonce(t.Context(), testGoogleDevice)
	if err != nil {
		t.Fatal(err)
	}
	raw := signGoogle(t, key, "first", googleClaims(clk, c.Nonce))
	var successes atomic.Int32
	var wg sync.WaitGroup
	for i := range 20 {
		verifier := []*GoogleVerifier{v, second}[i%2]
		wg.Go(func() {
			id, err := verifier.Verify(t.Context(), raw, c.Handle, testGoogleDevice)
			if err == nil && id.Subject == testSubject {
				successes.Add(1)
				return
			}
			if !errors.Is(err, ErrGoogleToken) || id != (GoogleIdentity{}) {
				t.Error("unexpected concurrent decision")
			}
		})
	}
	wg.Wait()
	if successes.Load() != 1 {
		t.Fatal("challenge was not single use")
	}
}
