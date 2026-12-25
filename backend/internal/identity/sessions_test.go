package identity

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"strings"
	"testing"
	"testing/iotest"

	"github.com/google/uuid"

	"payplan/backend/internal/config"
)

func TestSessionRefreshEncoding(t *testing.T) {
	raw, err := newOpaqueToken(rand.Reader)
	if err != nil || len(raw) != 43 {
		t.Fatal("invalid token length")
	}
	got, err := refreshHash(raw)
	if err != nil || got != sha256.Sum256([]byte(raw)) {
		t.Fatal("unexpected digest")
	}
	for _, bad := range []string{"", raw + "=", raw[:42], raw[:42] + "!", raw[:42] + "B", raw[:42] + "\n", strings.Repeat("x", 4096)} {
		if _, err := refreshHash(bad); !errors.Is(err, ErrInvalidRefresh) {
			t.Fatal("malformed refresh token accepted")
		}
	}
	for _, src := range []io.Reader{bytes.NewReader(make([]byte, 31)), iotest.ErrReader(io.ErrUnexpectedEOF)} {
		if v, err := newOpaqueToken(src); v != "" || !errors.Is(err, ErrStore) {
			t.Fatal("randomness failure ignored")
		}
	}
}

func TestSessionDeviceKey(t *testing.T) {
	key := make([]byte, 32)
	rand.Read(key)
	encoded := base64.StdEncoding.EncodeToString(key)
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", encoded)
	for _, bad := range []string{"", "bad", encoded, base64.StdEncoding.EncodeToString(make([]byte, 32))} {
		t.Setenv("PAYPLAN_DEVICE_HMAC_KEY", bad)
		if v, err := deviceSecret(config.EnvProduction); v != nil || !errors.Is(err, ErrDeviceKey) {
			t.Fatal("unsafe device key accepted")
		}
	}
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", "")
	v, err := deviceSecret(config.EnvProduction)
	if err == nil || v != nil {
		t.Fatal("zero key accepted")
	}
	t.Setenv("PAYPLAN_DEVICE_HMAC_KEY", encoded)
	v, err = deviceSecret(config.EnvProduction)
	if err != nil || !bytes.Equal(v, key) {
		t.Fatal("valid device key rejected")
	}
	s := SessionService{deviceKey: v}
	id := uuid.NewString()
	if len(s.fingerprint(id)) != 32 || !bytes.Equal(s.fingerprint(id), s.fingerprint(id)) || bytes.Equal(s.fingerprint(id), s.fingerprint(uuid.NewString())) {
		t.Fatal("unstable installation binding")
	}
	for _, invalid := range []string{"", uuid.Nil.String(), "{" + id + "}", "invalid"} {
		if s.fingerprint(invalid) != nil {
			t.Fatal("invalid device accepted")
		}
	}
}
