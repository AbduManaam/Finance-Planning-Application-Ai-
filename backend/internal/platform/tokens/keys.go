// Package tokens issues and verifies PayPlan access JWTs. It does not
// authorise accounts, devices or sessions.
package tokens

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"log/slog"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"

	"filippo.io/edwards25519"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/clock"
)

var (
	// ErrConfiguration deliberately omits all environment and key values.
	ErrConfiguration = errors.New("tokens: invalid JWT issuer or Ed25519 key configuration")
	keyID            = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)
)

// Service is an immutable keyring. Roll out a fresh instance for each rotation
// stage. Only the current signing key is private.
type Service struct {
	clock   clock.Clock
	issuer  string
	active  string
	private ed25519.PrivateKey
	verify  map[string]ed25519.PublicKey
}

func (Service) String() string { return "tokens.Service[redacted]" }

// GoString redacts key material in Go-syntax diagnostics.
func (s Service) GoString() string { return s.String() }

// LogValue hides the keyring in structured logs.
func (s Service) LogValue() slog.Value { return slog.StringValue(s.String()) }

// Load reads serve-only settings without placing private keys on config.Config.
func Load(env config.Environment, clk clock.Clock) (*Service, error) {
	return load(env, clk, os.LookupEnv)
}

func load(env config.Environment, clk clock.Clock, lookup func(string) (string, bool)) (*Service, error) {
	if clk == nil || (env != config.EnvDevelopment && env != config.EnvTesting && env != config.EnvProduction) {
		return nil, ErrConfiguration
	}
	issuer, hasIssuer := lookup("PAYPLAN_JWT_ISSUER")
	active, hasID := lookup("PAYPLAN_JWT_ACTIVE_KID")
	private, hasKey := lookup("PAYPLAN_JWT_PRIVATE_KEY")
	ring, hasRing := lookup("PAYPLAN_JWT_VERIFY_KEYS")
	if env != config.EnvProduction && !hasIssuer && !hasID && !hasKey && !hasRing {
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			return nil, ErrConfiguration
		}
		return &Service{clock: clk, issuer: "https://localhost", active: "local", private: priv,
			verify: map[string]ed25519.PublicKey{"local": pub}}, nil
	}
	if !validIssuer(issuer) || !keyID.MatchString(active) || len(ring) > 8192 {
		return nil, ErrConfiguration
	}
	var encoded map[string]string
	if err := json.Unmarshal([]byte(ring), &encoded); err != nil || len(encoded) < 1 || len(encoded) > 16 {
		return nil, ErrConfiguration
	}
	keys := make(map[string]ed25519.PublicKey, len(encoded))
	for id, value := range encoded {
		pub := decodeKey(value, ed25519.PublicKeySize)
		if !keyID.MatchString(id) || !validPublic(pub) {
			return nil, ErrConfiguration
		}
		for _, other := range keys {
			if bytes.Equal(pub, other) {
				return nil, ErrConfiguration
			}
		}
		keys[id] = pub
	}
	raw := decodeKey(private, ed25519.PrivateKeySize)
	if raw == nil {
		return nil, ErrConfiguration
	}
	defer clear(raw)
	seed := raw[:ed25519.SeedSize]
	// Reject repeated-byte placeholder seeds, including all-zero test keys.
	if bytes.Count(seed, seed[:1]) == len(seed) {
		return nil, ErrConfiguration
	}
	priv := ed25519.NewKeyFromSeed(seed)
	if !priv.Equal(ed25519.PrivateKey(raw)) || !bytes.Equal(priv.Public().(ed25519.PublicKey), keys[active]) {
		clear(priv)
		return nil, ErrConfiguration
	}
	return &Service{clock: clk, issuer: issuer, active: active, private: priv, verify: keys}, nil
}

func validIssuer(raw string) bool {
	if len(raw) > 256 || strings.ContainsAny(raw, "*%") || strings.HasSuffix(raw, ":") {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || raw != "https://"+u.Host {
		return false
	}
	if u.Port() != "" {
		port, err := strconv.Atoi(u.Port())
		if err != nil || port < 1 || port > 65535 {
			return false
		}
	}
	return true
}

func decodeKey(raw string, n int) []byte {
	if len(raw) != base64.StdEncoding.EncodedLen(n) {
		return nil
	}
	key, err := base64.StdEncoding.Strict().DecodeString(raw)
	if err != nil || len(key) != n || base64.StdEncoding.EncodeToString(key) != raw {
		return nil
	}
	return key
}

func validPublic(key []byte) bool {
	// Validate verification-only keys too. Length alone cannot establish
	// a canonical point or exclude small-order keys.
	point, err := new(edwards25519.Point).SetBytes(key)
	return err == nil && bytes.Equal(point.Bytes(), key) &&
		new(edwards25519.Point).MultByCofactor(point).Equal(edwards25519.NewIdentityPoint()) == 0
}
