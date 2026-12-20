package redis

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"payplan/backend/internal/config"
)

func limitConfig(env config.Environment, closed bool) config.Config {
	return config.Config{Env: env, Security: config.SecurityConfig{RateLimitFailClosed: closed}}
}

func limitPolicy() RateLimitPolicy {
	return RateLimitPolicy{Name: "login", Scope: LimitEmail, Limit: 3, Window: time.Minute}
}

func limitSecret() []byte {
	key := make([]byte, 32)
	rand.Read(key)
	return key
}

func TestRateLimitConfiguration(t *testing.T) {
	cfg := limitConfig(config.EnvProduction, true)
	key := limitSecret()
	for _, change := range []func(*RateLimitPolicy){
		func(p *RateLimitPolicy) { p.Name = "raw@example.org" },
		func(p *RateLimitPolicy) { p.Name = "{slot}" },
		func(p *RateLimitPolicy) { p.Scope = "unknown" },
		func(p *RateLimitPolicy) { p.Limit = 0 },
		func(p *RateLimitPolicy) { p.Limit = 1001 },
		func(p *RateLimitPolicy) { p.Window = 0 },
		func(p *RateLimitPolicy) { p.Window = time.Microsecond },
		func(p *RateLimitPolicy) { p.Window = 25 * time.Hour },
		func(p *RateLimitPolicy) { p.TTL = time.Second },
		func(p *RateLimitPolicy) { p.TTL = 3 * p.Window },
		func(p *RateLimitPolicy) { p.MaxSubjects = -1 },
		func(p *RateLimitPolicy) { p.MaxSubjects = 10001 },
		func(p *RateLimitPolicy) { p.CooldownAfter = -1 },
		func(p *RateLimitPolicy) { p.CooldownAfter = p.Limit },
	} {
		p := limitPolicy()
		change(&p)
		if _, err := NewRateLimiter(nil, cfg, p, key, nil); err == nil {
			t.Fatal("accepted invalid policy")
		}
	}
	for _, k := range [][]byte{nil, key[:31], make([]byte, 32)} {
		if _, err := NewRateLimiter(nil, cfg, limitPolicy(), k, nil); err == nil {
			t.Fatal("accepted missing or unusable secret")
		}
	}
	for _, env := range []config.Environment{config.EnvProduction, ""} {
		if _, err := NewRateLimiter(nil, limitConfig(env, false), limitPolicy(), key, nil); err == nil {
			t.Fatal("fallback must require an explicit non-production environment")
		}
	}
}

func TestRateLimitIdentifiers(t *testing.T) {
	secret := limitSecret()
	p := limitPolicy()
	makeKey := func(scope RateLimitScope, subject string) string {
		t.Helper()
		p.Scope = scope
		l, err := NewRateLimiter(nil, limitConfig(config.EnvTesting, true), p, secret, nil)
		if err != nil {
			t.Fatal(err)
		}
		key, err := l.key(subject)
		if err != nil {
			t.Fatal(err)
		}
		return key
	}
	email := makeKey(LimitEmail, " Example@Example.org ")
	if email != makeKey(LimitEmail, "example@example.org") || strings.Contains(email, "example") ||
		email == makeKey(LimitID, "example@example.org") {
		t.Fatal("unsafe email key or scope collision")
	}
	if makeKey(LimitSubnet, "192.0.2.1") != makeKey(LimitSubnet, "::ffff:192.0.2.254") ||
		makeKey(LimitSubnet, "192.0.2.1") == makeKey(LimitSubnet, "192.0.3.1") ||
		makeKey(LimitSubnet, "2001:db8:1:1200::1") != makeKey(LimitSubnet, "2001:db8:1:12ff::2") ||
		makeKey(LimitSubnet, "2001:db8:1:1200::1") == makeKey(LimitSubnet, "2001:db8:1:1300::1") {
		t.Fatal("incorrect subnet normalisation")
	}
	secret = limitSecret()
	if email == makeKey(LimitEmail, "example@example.org") {
		t.Fatal("key is independent of deployment secret")
	}
}

func TestRateLimitNilClientAndCancellation(t *testing.T) {
	for _, closed := range []bool{true, false} {
		cfg := limitConfig(config.EnvDevelopment, closed)
		l, err := NewRateLimiter(nil, cfg, limitPolicy(), limitSecret(), nil)
		if err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithCancel(t.Context())
		cancel()
		if d, err := l.Allow(ctx, "example@example.org"); d.Allowed || !errors.Is(err, context.Canceled) {
			t.Fatal("cancelled request must not consume fallback")
		}
		for _, raw := range []string{" ", strings.Repeat("x", 1025)} {
			if d, err := l.Allow(t.Context(), raw); d.Allowed || err == nil {
				t.Fatal("accepted invalid subject")
			}
		}
		d, err := l.Allow(t.Context(), "example@example.org")
		if closed && (d.Allowed || !errors.Is(err, ErrRateLimitUnavailable)) {
			t.Fatal("missing service must fail closed")
		}
		if !closed && (err != nil || !d.Local || !d.Allowed || d.Remaining != 2) {
			t.Fatal("expected bounded development fallback")
		}
	}
}

func TestRateLimitLocalFallbackBounds(t *testing.T) {
	p := limitPolicy()
	p.MaxSubjects = 1
	l, err := NewRateLimiter(nil, limitConfig(config.EnvTesting, false), p, limitSecret(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var accepted atomic.Int32
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			d, err := l.Allow(t.Context(), "example@example.org")
			if err != nil || !d.Local || (!d.Allowed && d.RetryAfter <= 0) {
				t.Error("unexpected local decision")
			}
			if d.Allowed {
				accepted.Add(1)
			}
		})
	}
	wg.Wait()
	if int(accepted.Load()) != p.Limit {
		t.Fatal("local fallback exceeded quota")
	}
	if d, err := l.Allow(t.Context(), "second@example.org"); d.Allowed || !errors.Is(err, ErrRateLimitCapacity) {
		t.Fatal("local capacity must deny new subjects")
	}
}
