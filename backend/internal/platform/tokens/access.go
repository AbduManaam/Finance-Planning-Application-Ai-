package tokens

import (
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

const (
	audience      = "payplan-api"
	maxLifetime   = 15 * time.Minute
	maxTokenBytes = 2048
)

var (
	// ErrInvalid covers invalid issuance inputs and untrusted token failures.
	ErrInvalid = errors.New("tokens: invalid access token")
	// ErrExpired is reserved for authenticated tokens past their expiry.
	ErrExpired = errors.New("tokens: access token expired")
)

// AccessToken keeps the compact representation out of normal diagnostics.
type AccessToken struct {
	raw    string
	expiry time.Time
}

// Raw is for the B07 session response only. Do not log or persist it.
func (t AccessToken) Raw() string { return t.raw }

// ExpiresAt returns the exact whole-second expiry signed into the token.
func (t AccessToken) ExpiresAt() time.Time { return t.expiry }

func (AccessToken) String() string { return "[redacted]" }

// GoString redacts Go-syntax diagnostics.
func (t AccessToken) GoString() string { return t.String() }

// LogValue prevents accidental disclosure in structured logs.
func (t AccessToken) LogValue() slog.Value { return slog.StringValue(t.String()) }

// MarshalJSON prevents accidental inclusion in arbitrary JSON responses.
func (AccessToken) MarshalJSON() ([]byte, error) { return []byte("null"), nil }

// VerifiedClaims proves signature and claim validity only. The caller must
// independently check PostgreSQL account, device, session and revocation state.
type VerifiedClaims struct {
	UserID, SessionID, DeviceID, TokenID string    `json:"-"`
	IssuedAt, ExpiresAt                  time.Time `json:"-"`
}

func (VerifiedClaims) String() string { return "tokens.VerifiedClaims[redacted]" }

// GoString hides identifiers from diagnostic dumps.
func (v VerifiedClaims) GoString() string { return v.String() }

// Fixed fields avoid caller-supplied claims or a caller-controlled TTL.
type claims struct {
	Issuer   string   `json:"iss"`
	Audience []string `json:"aud"`
	Subject  string   `json:"sub"`
	Session  string   `json:"sid"`
	Device   string   `json:"did"`
	ID       string   `json:"jti"`
	Issued   int64    `json:"iat"`
	Expiry   int64    `json:"exp"`
}

func (c claims) GetIssuer() (string, error)             { return c.Issuer, nil }
func (c claims) GetSubject() (string, error)            { return c.Subject, nil }
func (c claims) GetAudience() (jwt.ClaimStrings, error) { return c.Audience, nil }
func (c claims) GetIssuedAt() (*jwt.NumericDate, error) {
	return jwt.NewNumericDate(time.Unix(c.Issued, 0)), nil
}
func (c claims) GetExpirationTime() (*jwt.NumericDate, error) {
	return jwt.NewNumericDate(time.Unix(c.Expiry, 0)), nil
}
func (claims) GetNotBefore() (*jwt.NumericDate, error) { return nil, nil }

// UnmarshalJSON rejects duplicate, unknown and wrong-case members and requires
// integral Unix seconds. The JWT parser still verifies the signature and times.
func (c *claims) UnmarshalJSON(data []byte) error {
	type wire claims
	if err := json.Unmarshal(data, (*wire)(c), json.RejectUnknownMembers(true)); err != nil || !c.valid() {
		return ErrInvalid
	}
	return nil
}

func validID(s string, jti bool) bool {
	id, err := uuid.Parse(s)
	return err == nil && id.String() == s && id.Variant() == uuid.RFC4122 &&
		(id.Version() == 4 || (!jti && id.Version() == 7))
}

func (c claims) valid() bool {
	return c.Issuer != "" && len(c.Audience) == 1 && c.Audience[0] == audience &&
		validID(c.Subject, false) && validID(c.Session, false) && validID(c.Device, false) && validID(c.ID, true) &&
		c.Issued > 0 && c.Expiry > c.Issued && c.Expiry-c.Issued <= int64(maxLifetime/time.Second)
}

// Issue requires the authoritative session expiry and internal UUIDs. It
// cannot mint a token for a session with less than one usable Unix second.
func (s *Service) Issue(userID, sessionID, deviceID string, sessionExpiry time.Time) (AccessToken, error) {
	now := s.clock.Now().UTC()
	jti, err := uuid.NewRandom()
	if err != nil {
		return AccessToken{}, ErrInvalid
	}
	c := claims{Issuer: s.issuer, Audience: []string{audience}, Subject: userID, Session: sessionID, Device: deviceID,
		ID: jti.String(), Issued: now.Unix(), Expiry: min(now.Add(maxLifetime).Unix(), sessionExpiry.Unix())}
	if !c.valid() {
		return AccessToken{}, ErrInvalid
	}
	token := jwt.NewWithClaims(jwt.SigningMethodEdDSA, c)
	token.Header["kid"] = s.active
	raw, err := token.SignedString(s.private)
	if err != nil {
		return AccessToken{}, ErrInvalid
	}
	return AccessToken{raw: raw, expiry: time.Unix(c.Expiry, 0).UTC()}, nil
}

// Verify accepts only this API's compact JWT profile. Never surface parser
// errors, which can contain untrusted input, to logs or callers.
func (s *Service) Verify(raw string) (VerifiedClaims, error) {
	var zero VerifiedClaims
	if len(raw) > maxTokenBytes || strings.Count(raw, ".") != 2 || strings.ContainsAny(raw, "\r\n") {
		return zero, ErrInvalid
	}
	first, _, _ := strings.Cut(raw, ".")
	header, err := base64.RawURLEncoding.Strict().DecodeString(first)
	if err != nil {
		return zero, ErrInvalid
	}
	var h struct {
		Alg  string `json:"alg"`
		Type string `json:"typ"`
		ID   string `json:"kid"`
	}
	if json.Unmarshal(header, &h, json.RejectUnknownMembers(true)) != nil ||
		h.Alg != "EdDSA" || h.Type != "JWT" || s.verify[h.ID] == nil {
		return zero, ErrInvalid
	}
	c := new(claims)
	token, err := jwt.ParseWithClaims(raw, c, func(t *jwt.Token) (any, error) {
		if t.Method != jwt.SigningMethodEdDSA || t.Header["kid"] != h.ID {
			return nil, ErrInvalid
		}
		return s.verify[h.ID], nil
	}, jwt.WithValidMethods([]string{"EdDSA"}), jwt.WithStrictDecoding(), jwt.WithTimeFunc(s.clock.Now),
		jwt.WithIssuer(s.issuer), jwt.WithAudience(audience), jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	if err != nil || token == nil || !token.Valid {
		if errors.Is(err, jwt.ErrTokenExpired) && c.Issuer == s.issuer {
			return zero, ErrExpired
		}
		return zero, ErrInvalid
	}
	return VerifiedClaims{UserID: c.Subject, SessionID: c.Session, DeviceID: c.Device, TokenID: c.ID,
		IssuedAt: time.Unix(c.Issued, 0).UTC(), ExpiresAt: time.Unix(c.Expiry, 0).UTC()}, nil
}
