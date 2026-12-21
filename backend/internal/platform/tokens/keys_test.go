package tokens

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/config"
)

const (
	issuerVar  = "PAYPLAN_JWT_ISSUER"
	kidVar     = "PAYPLAN_JWT_ACTIVE_KID"
	privateVar = "PAYPLAN_JWT_PRIVATE_KEY"
	ringVar    = "PAYPLAN_JWT_VERIFY_KEYS"
)

type fixedClock struct{ instant time.Time }

func (c *fixedClock) Now() time.Time { return c.instant }
func testClock() *fixedClock         { return &fixedClock{time.Unix(1800000000, 500000000).UTC()} }

type settings map[string]string

func (e settings) lookup(name string) (string, bool) { v, ok := e[name]; return v, ok }

func newKey(t *testing.T) ed25519.PrivateKey {
	t.Helper()
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return priv
}

func environment(t *testing.T, active string, keys map[string]ed25519.PrivateKey) settings {
	t.Helper()
	ring := map[string]string{}
	for kid, key := range keys {
		ring[kid] = base64.StdEncoding.EncodeToString(key.Public().(ed25519.PublicKey))
	}
	encoded, err := json.Marshal(ring)
	if err != nil {
		t.Fatal(err)
	}
	return settings{issuerVar: "https://api.example.org", kidVar: active, privateVar: base64.StdEncoding.EncodeToString(keys[active]), ringVar: string(encoded)}
}

func service(t *testing.T, clk *fixedClock, e settings) *Service {
	t.Helper()
	s, err := load(config.EnvProduction, clk, e.lookup)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestRotation(t *testing.T) {
	clk := testClock()
	a, b := newKey(t), newKey(t)
	both := map[string]ed25519.PrivateKey{"first": a, "next": b}
	first := service(t, clk, environment(t, "first", map[string]ed25519.PrivateKey{"first": a}))
	published := service(t, clk, environment(t, "first", both))
	switched := service(t, clk, environment(t, "next", both))
	retired := service(t, clk, environment(t, "next", map[string]ed25519.PrivateKey{"next": b}))
	oldToken, newToken := issue(t, first), issue(t, switched)
	for _, s := range []*Service{published, switched} {
		for _, tok := range []AccessToken{oldToken, newToken} {
			if _, err := s.Verify(tok.Raw()); err != nil {
				t.Fatal("rotation overlap rejected a valid token")
			}
		}
	}
	if _, err := first.Verify(newToken.Raw()); !errors.Is(err, ErrInvalid) {
		t.Fatal("unpublished key accepted")
	}
	if _, err := retired.Verify(oldToken.Raw()); !errors.Is(err, ErrInvalid) {
		t.Fatal("retired key accepted")
	}
	if _, err := retired.Verify(newToken.Raw()); err != nil {
		t.Fatal(err)
	}
}

func TestKeyConfiguration(t *testing.T) {
	clk := testClock()
	key := newKey(t)
	e := environment(t, "current", map[string]ed25519.PrivateKey{"current": key})
	reject := func(t *testing.T, env config.Environment, v settings) {
		t.Helper()
		if s, err := load(env, clk, v.lookup); s != nil || !errors.Is(err, ErrConfiguration) {
			t.Fatal("invalid key configuration did not fail closed")
		}
	}
	reject(t, config.EnvProduction, nil)
	reject(t, config.Environment("unknown"), nil)
	if s, err := load(config.EnvProduction, nil, e.lookup); s != nil || !errors.Is(err, ErrConfiguration) {
		t.Fatal("missing clock accepted")
	}
	for name, value := range e {
		t.Setenv(name, value)
		partial := maps.Clone(e)
		delete(partial, name)
		reject(t, config.EnvProduction, partial)
		reject(t, config.EnvDevelopment, partial)
		partial[name] = ""
		reject(t, config.EnvProduction, partial)
		reject(t, config.EnvTesting, partial)
	}
	if _, err := Load(config.EnvProduction, clk); err != nil {
		t.Fatal(err)
	}
	for _, env := range []config.Environment{config.EnvDevelopment, config.EnvTesting} {
		a, err := load(env, clk, settings(nil).lookup)
		if err != nil {
			t.Fatal(err)
		}
		b, err := load(env, clk, settings(nil).lookup)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := a.Verify(issue(t, b).Raw()); !errors.Is(err, ErrInvalid) {
			t.Fatal("local key reused")
		}
	}
	broken := bytes.Clone(key)
	broken[len(broken)-1] ^= 1
	public := base64.StdEncoding.EncodeToString(key.Public().(ed25519.PublicKey))
	extra := func(value string) string { return fmt.Sprintf(`{"current":%q,"other":%q}`, public, value) }
	for name, values := range map[string][]string{
		issuerVar:  {"http://api.example.org", "https://user@example.org", "https://example.org/", "https://example.org?x", "https://*.example.org", "https://example.org:99999", "https://"},
		kidVar:     {"missing", "../key", "bad id", strings.Repeat("a", 65)},
		privateVar: {"malformed", public, base64.StdEncoding.EncodeToString(broken), base64.StdEncoding.EncodeToString(newKey(t)), e[privateVar] + "\n"},
		ringVar: {"{}", "null", "[]", "{", strings.Repeat(" ", 8193), extra(public), extra("invalid"), extra(e[privateVar]), extra(base64.StdEncoding.EncodeToString(make([]byte, 32))), extra(base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{255}, 32))),
			fmt.Sprintf(`{"current":%q,"current":%q}`, public, public), fmt.Sprintf(`{"current":%q,"../key":%q}`, public, public)},
	} {
		t.Run(name, func(t *testing.T) {
			for _, value := range values {
				bad := maps.Clone(e)
				bad[name] = value
				reject(t, config.EnvProduction, bad)
			}
		})
	}
	reject(t, config.EnvProduction, environment(t, "current", map[string]ed25519.PrivateKey{"current": ed25519.NewKeyFromSeed(make([]byte, 32))}))
	many := map[string]ed25519.PrivateKey{"current": key}
	for range 16 {
		many[uuid.NewString()] = newKey(t)
	}
	reject(t, config.EnvProduction, environment(t, "current", many))
}

func TestRedaction(t *testing.T) {
	key := newKey(t)
	e := environment(t, "current", map[string]ed25519.PrivateKey{"current": key})
	s := service(t, testClock(), e)
	tok := issue(t, s)
	verified, err := s.Verify(tok.Raw())
	if err != nil {
		t.Fatal(err)
	}
	_, bad := s.Verify(tok.Raw() + "!")
	var buf bytes.Buffer
	slog.New(slog.NewJSONHandler(&buf, nil)).Info("test", "service", s, "token", tok, "claims", verified, "error", bad)
	for _, value := range []any{s, tok, verified, bad} {
		fmt.Fprintf(&buf, "%v %+v %#v", value, value, value)
		if err := json.NewEncoder(&buf).Encode(value); err != nil {
			t.Fatal(err)
		}
	}
	for _, secret := range []string{tok.Raw(), e[privateVar], fmt.Sprintf("%v", []byte(key)), fmt.Sprintf("%x", []byte(key)), verified.UserID, verified.SessionID, verified.DeviceID, verified.TokenID} {
		if strings.Contains(buf.String(), secret) {
			t.Fatal("sensitive material in diagnostics")
		}
	}
}
