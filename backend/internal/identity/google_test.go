package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/golang-jwt/jwt/v5"

	"payplan/backend/internal/platform/redis"
)

const (
	testGoogleDevice = "80119749-b28d-4518-a060-22c1ff303f57"
	testWeb          = "123456789012-web.apps.googleusercontent.com"
	testAndroid      = "123456789012-mobile.apps.googleusercontent.com"
	testSubject      = "10999888777666555444"
)

type googleClock struct{ seconds atomic.Int64 }

func (c *googleClock) Now() time.Time { return time.Unix(1800000000+c.seconds.Load(), 0).UTC() }

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func testGoogleKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return k
}
func testJWKS(t *testing.T, key *rsa.PrivateKey, id string) string {
	t.Helper()
	data, err := json.Marshal(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &key.PublicKey, KeyID: id, Algorithm: "RS256", Use: "sig"}}})
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func googleReply(status int, body string) *http.Response {
	return &http.Response{StatusCode: status, Header: http.Header{"Cache-Control": {"public, max-age=60"}, "Etag": {`"version"`}}, Body: io.NopCloser(strings.NewReader(body))}
}

func googleFixture(t *testing.T, client *redis.Client) (*GoogleVerifier, *googleClock, *rsa.PrivateKey) {
	t.Helper()
	t.Setenv("PAYPLAN_GOOGLE_WEB_CLIENT_ID", testWeb)
	t.Setenv("PAYPLAN_GOOGLE_CLIENT_ID", testWeb)
	t.Setenv("PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS", testAndroid)
	clk := &googleClock{}
	if client == nil {
		client = &redis.Client{}
	}
	v, err := NewGoogleVerifier(client, clk)
	if err != nil {
		t.Fatal(err)
	}
	key := testGoogleKey(t)
	doc := testJWKS(t, key, "first")
	v.keys.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != googleCerts || r.Method != "GET" || r.Body != nil || r.Header.Get("Authorization") != "" {
			t.Error("unexpected JWKS request")
		}
		return googleReply(200, doc), nil
	})
	return v, clk, key
}

func googleClaims(clk *googleClock, nonce string) jwt.MapClaims {
	now := clk.Now().Unix()
	return jwt.MapClaims{"iss": googleIssuer, "aud": testWeb, "azp": testAndroid, "sub": testSubject, "email": "Member@gmail.com", "email_verified": true, "iat": now, "exp": now + 3600, "nonce": nonce, "name": "Ignored"}
}

func signGoogle(t *testing.T, k *rsa.PrivateKey, kid string, claims jwt.MapClaims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = kid
	raw, err := token.SignedString(k)
	if err != nil {
		t.Fatal("test token generation failed")
	}
	return raw
}

func TestGoogleIdentity(t *testing.T) {
	v, clk, key := googleFixture(t, nil)
	for _, tc := range []struct {
		email, domain, issuer, party string
		authoritative                bool
	}{
		{"Member@gmail.com", "", googleIssuer, testAndroid, true},
		{"member@example.org", "example.org", "accounts.google.com", testWeb, true},
		{"member@example.org", "", googleIssuer, "", false},
		{"member@notgmail.com", "", googleIssuer, testAndroid, false},
	} {
		nonce := randomChallengePart()
		c := googleClaims(clk, nonce)
		c["email"], c["iss"] = tc.email, tc.issuer
		if tc.domain != "" {
			c["hd"] = tc.domain
		}
		if tc.party != "" {
			c["azp"] = tc.party
		} else {
			delete(c, "azp")
			c["aud"] = []string{testWeb}
		}
		id, n, err := v.verifyID(t.Context(), signGoogle(t, key, "first", c))
		if err != nil || id.Subject != testSubject || id.Email != strings.ToLower(tc.email) || id.AuthoritativeEmail != tc.authoritative || n != nonce {
			t.Fatal("incorrect verified identity")
		}
	}
}

func TestGoogleInvalidClaims(t *testing.T) {
	v, clk, key := googleFixture(t, nil)
	now := clk.Now().Unix()
	good := googleClaims(clk, randomChallengePart())
	reject := func(t *testing.T, raw string) {
		t.Helper()
		id, n, err := v.verifyID(t.Context(), raw)
		if !errors.Is(err, ErrGoogleToken) || id != (GoogleIdentity{}) || n != "" {
			t.Fatal("invalid provider evidence accepted or leaked")
		}
	}
	for _, name := range strings.Fields("iss aud sub iat exp email email_verified nonce") {
		c := maps.Clone(good)
		delete(c, name)
		reject(t, signGoogle(t, key, "first", c))
	}
	for name, values := range map[string][]any{
		"iss": {"https://accounts.google.com.evil.example", "http://accounts.google.com", ""},
		"aud": {testAndroid, "other", []string{testWeb, "other"}, []string{}, nil},
		"azp": {"", "123456789012-unregistered.apps.googleusercontent.com", nil, true},
		"sub": {"", "white space", "\n", strings.Repeat("a", 256), 12345},
		"iat": {0, now + 1, "wrong", float64(now) + 0.5}, "exp": {now - 1, now, 0, "wrong"}, "nbf": {now + 1},
		"email":          {"", "invalid", "user@localhost", "A <a@gmail.com>", "user@gmail.com ", "a@ｇmail.com"},
		"email_verified": {false, "true", 1, nil}, "hd": {"", "bad domain", "*.example.org", nil},
		"nonce": {"", "short", nil, 123},
	} {
		t.Run(name, func(t *testing.T) {
			for _, bad := range values {
				c := maps.Clone(good)
				c[name] = bad
				reject(t, signGoogle(t, key, "first", c))
			}
		})
	}
	raw := signGoogle(t, key, "first", good)
	// A 2048-bit signature has four unused bits in its last sextet.
	reject(t, raw[:len(raw)-1]+"B")
	parts := strings.Split(raw, ".")
	if parts[2][0] == 'A' {
		parts[2] = "B" + parts[2][1:]
	} else {
		parts[2] = "A" + parts[2][1:]
	}
	for _, bad := range []string{strings.Join(parts, "."), "", "..", raw + "=", strings.Repeat("x", 8193), signGoogle(t, testGoogleKey(t), "first", good), signGoogle(t, key, "other", good)} {
		reject(t, bad)
	}
	wrong := jwt.NewWithClaims(jwt.SigningMethodRS512, good)
	wrong.Header["kid"] = "first"
	other, err := wrong.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	reject(t, other)
}

func TestGoogleConfiguration(t *testing.T) {
	t.Setenv("PAYPLAN_GOOGLE_CLIENT_ID", testWeb)
	t.Setenv("PAYPLAN_GOOGLE_WEB_CLIENT_ID", testWeb)
	t.Setenv("PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS", "")
	for _, tc := range []struct{ key, value string }{
		{"PAYPLAN_GOOGLE_WEB_CLIENT_ID", ""}, {"PAYPLAN_GOOGLE_CLIENT_ID", testAndroid},
		{"PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS", "invalid"}, {"PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS", testWeb},
	} {
		t.Run(tc.key, func(t *testing.T) {
			t.Setenv(tc.key, tc.value)
			if _, err := NewGoogleVerifier(&redis.Client{}, &googleClock{}); !errors.Is(err, ErrGoogleConfig) {
				t.Fatal("invalid OAuth configuration accepted")
			}
		})
	}
	if _, err := NewGoogleVerifier(nil, &googleClock{}); !errors.Is(err, ErrGoogleConfig) {
		t.Fatal("missing Redis accepted")
	}
}

func TestGoogleRedaction(t *testing.T) {
	v, clk, key := googleFixture(t, nil)
	c := GoogleChallenge{randomChallengePart(), randomChallengePart()}
	raw := signGoogle(t, key, "first", googleClaims(clk, c.Nonce))
	id, _, err := v.verifyID(t.Context(), raw)
	if err != nil {
		t.Fatal(err)
	}
	_, bad := v.Verify(t.Context(), raw+"x", c.Handle, testGoogleDevice)
	var buf bytes.Buffer
	slog.New(slog.NewJSONHandler(&buf, nil)).Info("check", "identity", id, "challenge", c, "error", bad)
	for _, value := range []any{id, c, bad} {
		fmt.Fprintf(&buf, "%v %+v %#v", value, value, value)
		if err := json.NewEncoder(&buf).Encode(value); err != nil {
			t.Fatal(err)
		}
	}
	for _, secret := range []string{c.Nonce, c.Handle, raw, testSubject, id.Email} {
		if strings.Contains(buf.String(), secret) {
			t.Fatal("sensitive information disclosed")
		}
	}
	if _, err := v.Verify(context.Background(), raw, c.Handle, testGoogleDevice); !errors.Is(err, ErrGoogleUnavailable) {
		t.Fatal("nonce store failure did not fail closed")
	}
}
