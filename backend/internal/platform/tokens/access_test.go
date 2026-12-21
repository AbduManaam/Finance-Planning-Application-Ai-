package tokens

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"maps"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func fixture(t *testing.T) (*Service, *fixedClock) {
	t.Helper()
	clk := testClock()
	return service(t, clk, environment(t, "current", map[string]ed25519.PrivateKey{"current": newKey(t)})), clk
}

func issue(t *testing.T, s *Service) AccessToken {
	t.Helper()
	tok, err := s.Issue(uuid.NewString(), uuid.NewString(), uuid.NewString(), s.clock.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	return tok
}

func TestAccessProfile(t *testing.T) {
	s, clk := fixture(t)
	user, session, device := uuid.NewString(), uuid.NewString(), uuid.NewString()
	tok, err := s.Issue(user, session, device, clk.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.Verify(tok.Raw())
	if err != nil || got.UserID != user || got.SessionID != session || got.DeviceID != device || !validID(got.TokenID, true) ||
		!got.IssuedAt.Equal(clk.Now().Truncate(time.Second)) || !got.ExpiresAt.Equal(got.IssuedAt.Add(15*time.Minute)) || !tok.ExpiresAt().Equal(got.ExpiresAt) {
		t.Fatal("incorrect access token claims")
	}
	parsed, err := jwt.Parse(tok.Raw(), func(_ *jwt.Token) (any, error) { return s.private.Public(), nil },
		jwt.WithTimeFunc(clk.Now), jwt.WithValidMethods([]string{"EdDSA"}), jwt.WithIssuer("https://api.example.org"), jwt.WithAudience("payplan-api"))
	if err != nil || !parsed.Valid || len(parsed.Header) != 3 || parsed.Header["kid"] != "current" || parsed.Header["typ"] != "JWT" {
		t.Fatal("unexpected JWT profile")
	}
	payload := parsed.Claims.(jwt.MapClaims)
	if len(payload) != 8 {
		t.Fatal("unexpected claim count")
	}
	for _, field := range strings.Fields("iss aud sub sid did jti iat exp") {
		if _, ok := payload[field]; !ok {
			t.Fatalf("missing %s", field)
		}
	}
}

func TestSessionDeadline(t *testing.T) {
	s, clk := fixture(t)
	now := clk.Now()
	user, session, device := uuid.NewString(), uuid.NewString(), uuid.NewString()
	expiry := now.Add(70 * time.Second)
	tok, err := s.Issue(user, session, device, expiry)
	if err != nil || !tok.ExpiresAt().Equal(expiry.Truncate(time.Second)) {
		t.Fatal("session cap ignored")
	}
	for _, deadline := range []time.Time{{}, now.Add(-time.Minute), now, now.Add(time.Millisecond)} {
		if v, err := s.Issue(user, session, device, deadline); !errors.Is(err, ErrInvalid) || v.Raw() != "" {
			t.Fatal("unusable deadline accepted")
		}
	}
	for _, ids := range [][3]string{{"user@example.org", session, device}, {user, "", device}, {user, session, uuid.Nil.String()}} {
		if _, err := s.Issue(ids[0], ids[1], ids[2], expiry); !errors.Is(err, ErrInvalid) {
			t.Fatal("invalid input accepted")
		}
	}
	clk.instant = tok.ExpiresAt().Add(-time.Nanosecond)
	if _, err := s.Verify(tok.Raw()); err != nil {
		t.Fatal(err)
	}
	clk.instant = tok.ExpiresAt()
	if _, err := s.Verify(tok.Raw()); !errors.Is(err, ErrExpired) {
		t.Fatal("expiry boundary failed")
	}
	if _, err := s.Verify(tamper(tok.Raw())); !errors.Is(err, ErrInvalid) {
		t.Fatal("untrusted expiry surfaced")
	}
}

func tamper(raw string) string {
	i := strings.LastIndexByte(raw, '.') + 1
	if raw[i] == 'A' {
		return raw[:i] + "B" + raw[i+1:]
	}
	return raw[:i] + "A" + raw[i+1:]
}

func rejectToken(t *testing.T, s *Service, raw string) {
	t.Helper()
	if c, err := s.Verify(raw); !errors.Is(err, ErrInvalid) || c != (VerifiedClaims{}) {
		t.Fatal("expected generic rejection with no claims")
	}
}

func TestMalformedToken(t *testing.T) {
	s, _ := fixture(t)
	raw := issue(t, s).Raw()
	for _, bad := range []string{"", "..", "x.y.z", "%%%..", raw + ".", raw + "=", raw + "\n", " " + raw, tamper(raw), strings.Repeat("a", maxTokenBytes) + raw, raw[:strings.LastIndexByte(raw, '.')+1]} {
		rejectToken(t, s, bad)
	}
}

func TestSignedInvalidProfiles(t *testing.T) {
	s, clk := fixture(t)
	now := clk.Now().Unix()
	base := jwt.MapClaims{"iss": s.issuer, "aud": []string{audience}, "iat": now, "exp": now + 900, "sub": uuid.NewString(), "sid": uuid.NewString(), "did": uuid.NewString(), "jti": uuid.NewString()}
	sign := func(method jwt.SigningMethod, key any, c jwt.Claims, h map[string]any) string {
		t.Helper()
		tok := jwt.NewWithClaims(method, c)
		tok.Header["kid"] = s.active
		maps.Copy(tok.Header, h)
		raw, err := tok.SignedString(key)
		if err != nil {
			t.Fatal("test signing failed")
		}
		return raw
	}
	signed := func(c jwt.MapClaims) string { return sign(jwt.SigningMethodEdDSA, s.private, c, nil) }
	if _, err := s.Verify(signed(base)); err != nil {
		t.Fatal(err)
	}
	for field := range base {
		c := maps.Clone(base)
		delete(c, field)
		rejectToken(t, s, signed(c))
		c[field] = nil
		rejectToken(t, s, signed(c))
	}
	for field, values := range map[string][]any{
		"iss": {"https://other.example.org", true}, "aud": {audience, []string{"wrong"}, []string{audience, "extra"}},
		"iat": {now + 1, now - 1, 0, float64(now) + 0.5}, "exp": {now + 901, now, now - 1, "tomorrow"},
		"sub": {"user@example.org", uuid.Nil.String()}, "sid": {1}, "did": {"device"}, "jti": {"not-a-uuid"},
		"email": {"user@example.org"}, "ISS": {s.issuer}, "nbf": {now},
	} {
		t.Run(field, func(t *testing.T) {
			for _, v := range values {
				c := maps.Clone(base)
				c[field] = v
				rejectToken(t, s, signed(c))
			}
		})
	}
	for _, header := range []map[string]any{{"kid": "unknown"}, {"kid": nil}, {"kid": 1}, {"typ": "other"}, {"jku": "https://other.example.org"}} {
		rejectToken(t, s, sign(jwt.SigningMethodEdDSA, s.private, base, header))
	}
	rejectToken(t, s, sign(jwt.SigningMethodEdDSA, newKey(t), base, nil))
	rejectToken(t, s, sign(jwt.SigningMethodHS256, []byte(s.verify[s.active]), base, nil))
	rejectToken(t, s, sign(jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, base, nil))

	// Sign duplicate JSON members that cannot be represented in a map.
	payload, err := json.Marshal(base)
	if err != nil {
		t.Fatal(err)
	}
	header := `{"alg":"EdDSA","kid":"current","typ":"JWT"}`
	for _, parts := range [][2]string{
		{`{"kid":"current",` + header[1:], string(payload)},
		{header, `{"iss":"https://api.example.org",` + string(payload[1:])},
	} {
		enc := base64.RawURLEncoding.EncodeToString
		input := enc([]byte(parts[0])) + "." + enc([]byte(parts[1]))
		sig, err := jwt.SigningMethodEdDSA.Sign(input, s.private)
		if err != nil {
			t.Fatal(err)
		}
		rejectToken(t, s, input+"."+enc(sig))
	}
}

func TestConcurrentIssueVerify(t *testing.T) {
	s, _ := fixture(t)
	var wg sync.WaitGroup
	var ids sync.Map
	user, session, device := uuid.NewString(), uuid.NewString(), uuid.NewString()
	for range 128 {
		wg.Go(func() {
			tok, err := s.Issue(user, session, device, s.clock.Now().Add(time.Hour))
			if err != nil {
				t.Error(err)
				return
			}
			c, err := s.Verify(tok.Raw())
			if err != nil || c.UserID != user {
				t.Error("concurrent verification failed")
				return
			}
			if _, seen := ids.LoadOrStore(c.TokenID, true); seen {
				t.Error("repeated token ID")
			}
		})
	}
	wg.Wait()
}
