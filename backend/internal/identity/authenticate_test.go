package identity

import (
	"bytes"
	"crypto/rand"
	"errors"
	"net/netip"
	"strings"
	"testing"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
)

func TestAuthenticateValidation(t *testing.T) {
	// No dependencies are installed. Invalid requests must stop before Redis.
	a := &PasswordAuthenticator{}
	ctx := t.Context()
	ip := netip.MustParseAddr("192.0.2.7")
	valid := []byte(rand.Text())
	defer clear(valid)
	for _, bad := range []string{"", "bad", "a@localhost", "x <a@example.org>", "a@b.org,c@b.org", strings.Repeat("a", 320) + "@a.org", "\xff@a.org"} {
		if id, err := a.Authenticate(ctx, ip, bad, valid); !errors.Is(err, ErrInvalidEmail) || id.UserID != "" {
			t.Fatal("invalid email")
		}
	}
	for _, bad := range [][]byte{nil, {0xff}, bytes.Repeat([]byte("🌱"), 129), bytes.Repeat(valid, 20)} {
		if id, err := a.Authenticate(ctx, ip, "a@example.org", bad); !errors.Is(err, password.ErrInvalidPassword) || id.UserID != "" {
			t.Fatal("invalid password")
		}
	}
	if _, err := a.Authenticate(ctx, netip.Addr{}, "a@example.org", valid); !errors.Is(err, redis.ErrRateLimitUnavailable) {
		t.Fatal("missing client address")
	}
	if _, err := NewPasswordAuthenticator(nil, nil, config.Config{}, nil, nil); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatal("missing database")
	}
}
