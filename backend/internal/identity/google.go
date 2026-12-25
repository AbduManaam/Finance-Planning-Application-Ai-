package identity

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"errors"
	"log/slog"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/redis"
)

const googleIssuer = "https://accounts.google.com"

var (
	// ErrGoogleConfig never includes client IDs or environment contents.
	ErrGoogleConfig = errors.New("identity: invalid Google client configuration")
	// ErrGoogleUnavailable covers key retrieval and nonce-store failures.
	ErrGoogleUnavailable = errors.New("identity: Google verification unavailable")
	// ErrGoogleToken includes rejected, expired and replayed credentials.
	ErrGoogleToken = errors.New("identity: invalid Google ID token")

	googleClientID = regexp.MustCompile(`^[0-9]{1,24}(-[a-z0-9]{1,128})?\.apps\.googleusercontent\.com$`)
	googleSubject  = regexp.MustCompile(`^[!-~]{1,255}$`)
	hostedDomain   = regexp.MustCompile(`(?i)^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$`)
)

// GoogleIdentity is provider evidence only. Use (google, Subject) as the
// lookup key. Matching email addresses can never establish an account link.
type GoogleIdentity struct {
	issued, expires    int64
	Subject            string `json:"-"`
	Email              string `json:"-"`
	AuthoritativeEmail bool   `json:"-"`
}

func (GoogleIdentity) String() string { return "identity.GoogleIdentity[redacted]" }

// GoString hides provider identifiers from diagnostic dumps.
func (g GoogleIdentity) GoString() string { return g.String() }

// LogValue redacts personal data in structured logs.
func (g GoogleIdentity) LogValue() slog.Value { return slog.StringValue(g.String()) }

// GoogleChallenge separates the opaque flow handle from the value Google must sign.
type GoogleChallenge struct {
	Handle string `json:"-"`
	Nonce  string `json:"-"`
}

func (GoogleChallenge) String() string { return "identity.GoogleChallenge[redacted]" }

// GoString prevents diagnostic output from revealing a challenge.
func (c GoogleChallenge) GoString() string { return c.String() }

// LogValue prevents structured logs from including challenge material.
func (c GoogleChallenge) LogValue() slog.Value { return slog.StringValue(c.String()) }

// GoogleVerifier is independent of the PayPlan access-token issuer.
// Construct once per process at the Google authentication boundary.
type GoogleVerifier struct {
	audience   string
	presenters map[string]bool
	keys       *googleKeys
	nonces     *redis.Client
	clock      clock.Clock
}

// NewGoogleVerifier loads the public Web OAuth client ID, accepting the
// original PayPlan environment name only when the settings agree.
func NewGoogleVerifier(nonces *redis.Client, clk clock.Clock) (*GoogleVerifier, error) {
	web, set := os.LookupEnv("PAYPLAN_GOOGLE_WEB_CLIENT_ID")
	legacy, exists := os.LookupEnv("PAYPLAN_GOOGLE_CLIENT_ID")
	if !set {
		web = legacy
	} else if exists && legacy != web {
		return nil, ErrGoogleConfig
	}
	if !googleClientID.MatchString(web) || clk == nil || nonces == nil {
		return nil, ErrGoogleConfig
	}
	presenters := map[string]bool{web: true}
	if raw := os.Getenv("PAYPLAN_GOOGLE_ANDROID_CLIENT_IDS"); raw != "" {
		for _, part := range strings.Split(raw, ",") {
			id := strings.TrimSpace(part)
			if len(presenters) > 16 || !googleClientID.MatchString(id) || presenters[id] {
				return nil, ErrGoogleConfig
			}
			presenters[id] = true
		}
	}
	return &GoogleVerifier{audience: web, presenters: presenters, nonces: nonces, clock: clk, keys: newGoogleKeys(clk)}, nil
}

func randomChallengePart() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func challengeHash(value string) [32]byte { return sha256.Sum256([]byte(value)) }

func validChallengePart(value string) bool {
	if len(value) != 43 {
		return false
	}
	b, err := base64.RawURLEncoding.Strict().DecodeString(value)
	return err == nil && len(b) == 32
}

func (v *GoogleVerifier) loginBinding(device string) string {
	return "google/login/android/v1\x00" + v.audience + "\x00" + strings.ToLower(device) + "\x00"
}

// Link challenges are scoped to a PostgreSQL-authorised session. None of
// these identifiers are read from the exchange body or sent to Redis.
func (v *GoogleVerifier) linkBinding(auth AuthContext) string {
	return "google/link/android/v1\x00" + v.audience + "\x00" + auth.UserID + "\x00" + auth.SessionID + "\x00" + auth.DeviceID + "\x00"
}

// Delete challenges are scoped to the authenticated user, session and device.
func (v *GoogleVerifier) deleteBinding(auth AuthContext) string {
	return "google/delete/android/v1\x00" + v.audience + "\x00" + auth.UserID + "\x00" + auth.SessionID + "\x00" + auth.DeviceID + "\x00"
}

func (g GoogleIdentity) freshForLink(now time.Time) bool {
	return g.issued <= now.Unix() && now.Unix() < g.expires && now.Unix()-g.issued < int64(redis.GoogleNonceTTL/time.Second)
}

// IssueNonce binds a five-minute sign-in challenge to the client and installation.
func (v *GoogleVerifier) IssueNonce(ctx context.Context, device string) (GoogleChallenge, error) {
	if !httpapi.UUIDv4Format(device) {
		return GoogleChallenge{}, ErrGoogleToken
	}
	return v.issueChallenge(ctx, v.loginBinding(device))
}

func (v *GoogleVerifier) issueChallenge(ctx context.Context, binding string) (GoogleChallenge, error) {
	c := GoogleChallenge{Handle: randomChallengePart(), Nonce: randomChallengePart()}
	if err := v.nonces.ReserveGoogleNonce(ctx, challengeHash(binding+c.Handle), challengeHash(c.Nonce)); err != nil {
		return GoogleChallenge{}, ErrGoogleUnavailable
	}
	return c, nil
}

// Verify accepts no client identity attributes. Only a signed nonce matching
// the server's outstanding challenge can release a verified identity.
func (v *GoogleVerifier) Verify(ctx context.Context, raw, handle, device string) (GoogleIdentity, error) {
	if !httpapi.UUIDv4Format(device) {
		return GoogleIdentity{}, ErrGoogleToken
	}
	return v.verifyChallenge(ctx, raw, handle, v.loginBinding(device))
}

func (v *GoogleVerifier) verifyChallenge(ctx context.Context, raw, handle, binding string) (GoogleIdentity, error) {
	if !validChallengePart(handle) {
		return GoogleIdentity{}, ErrGoogleToken
	}
	id, nonce, err := v.verifyID(ctx, raw)
	if err != nil {
		return GoogleIdentity{}, err
	}
	ok, err := v.nonces.ConsumeGoogleNonce(ctx, challengeHash(binding+handle), challengeHash(nonce))
	if err != nil {
		return GoogleIdentity{}, ErrGoogleUnavailable
	}
	if !ok {
		return GoogleIdentity{}, ErrGoogleToken
	}
	return id, nil
}

// The untrusted header selects only a local key ID. Neither a token nor
// configuration can redirect the JWKS request or select a different algorithm.
func (v *GoogleVerifier) verifyID(ctx context.Context, raw string) (GoogleIdentity, string, error) {
	var zero GoogleIdentity
	if len(raw) < 20 || len(raw) > 8192 || strings.Count(raw, ".") != 2 || strings.ContainsAny(raw, " \t\r\n=") {
		return zero, "", ErrGoogleToken
	}
	first, tail, _ := strings.Cut(raw, ".")
	payload, signature, _ := strings.Cut(tail, ".")
	// Reject alternate base64url encodings before any outbound lookup.
	// Signature verification is performed exclusively by the OIDC library.
	encoding := base64.RawURLEncoding.Strict()
	if payload == "" || signature == "" {
		return zero, "", ErrGoogleToken
	}
	if _, err := encoding.DecodeString(payload); err != nil {
		return zero, "", ErrGoogleToken
	}
	if _, err := encoding.DecodeString(signature); err != nil {
		return zero, "", ErrGoogleToken
	}
	header, err := encoding.DecodeString(first)
	var h struct {
		Algorithm string `json:"alg"`
		Key       string `json:"kid"`
		Type      string `json:"typ"`
	}
	if err != nil || jsonv2.Unmarshal(header, &h, jsonv2.RejectUnknownMembers(true)) != nil ||
		h.Algorithm != oidc.RS256 || (h.Type != "" && h.Type != "JWT") || !googleKeyID.MatchString(h.Key) {
		return zero, "", ErrGoogleToken
	}
	pub, err := v.keys.lookup(ctx, h.Key)
	if err != nil {
		return zero, "", err
	}
	verifier := oidc.NewVerifier(googleIssuer, &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{pub}},
		&oidc.Config{ClientID: v.audience, SupportedSigningAlgs: []string{oidc.RS256}, Now: v.clock.Now})
	token, err := verifier.Verify(ctx, raw)
	if err != nil {
		return zero, "", ErrGoogleToken
	}
	return v.identity(token)
}

// Re-decode only the verified payload with strict JSON member matching.
// Google may add unrelated claims, but duplicate or mistyped claims fail.
func (v *GoogleVerifier) identity(token *oidc.IDToken) (GoogleIdentity, string, error) {
	var zero GoogleIdentity
	var payload json.RawMessage
	var c struct {
		Issuer   string          `json:"iss"`
		Audience json.RawMessage `json:"aud"`
		Subject  string          `json:"sub"`
		Issued   int64           `json:"iat"`
		Expiry   int64           `json:"exp"`
		Before   int64           `json:"nbf"`
		Email    string          `json:"email"`
		Verified bool            `json:"email_verified"`
		Nonce    string          `json:"nonce"`
		Party    json.RawMessage `json:"azp"`
		Domain   json.RawMessage `json:"hd"`
	}
	if token.Claims(&payload) != nil || jsonv2.Unmarshal(payload, &c) != nil {
		return zero, "", ErrGoogleToken
	}
	now := v.clock.Now().Unix()
	if (c.Issuer != googleIssuer && c.Issuer != "accounts.google.com") || c.Issuer != token.Issuer ||
		!v.validAudience(c.Audience) || len(token.Audience) != 1 || token.Audience[0] != v.audience ||
		c.Issued <= 0 || c.Issued > now || c.Expiry <= now || c.Before > now ||
		c.Subject != token.Subject || !googleSubject.MatchString(c.Subject) ||
		!validChallengePart(c.Nonce) || !c.Verified {
		return zero, "", ErrGoogleToken
	}
	var party, domain string
	if c.Party != nil && (jsonv2.Unmarshal(c.Party, &party) != nil || !v.presenters[party]) {
		return zero, "", ErrGoogleToken
	}
	if c.Domain != nil && (jsonv2.Unmarshal(c.Domain, &domain) != nil || len(domain) > 253 || !hostedDomain.MatchString(domain)) {
		return zero, "", ErrGoogleToken
	}
	email, err := validatedEmail(c.Email)
	if err != nil || email != strings.ToLower(c.Email) {
		return zero, "", ErrGoogleToken
	}
	return GoogleIdentity{Subject: c.Subject, Email: email, AuthoritativeEmail: strings.HasSuffix(email, "@gmail.com") || domain != "", issued: c.Issued, expires: c.Expiry}, c.Nonce, nil
}

func (v *GoogleVerifier) validAudience(raw json.RawMessage) bool {
	var one string
	if jsonv2.Unmarshal(raw, &one) == nil {
		return one == v.audience
	}
	var list []string
	return jsonv2.Unmarshal(raw, &list) == nil && len(list) == 1 && list[0] == v.audience
}
