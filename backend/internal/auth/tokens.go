// Package auth implements optional phone and Google authentication. It never handles money data.
package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const accessTTL = 15 * time.Minute
const refreshTTL = 7 * 24 * time.Hour

var errUnauthorized = errors.New("unauthorised")

type accessClaims struct {
	Device string `json:"device"`
	Family string `json:"sid"`
	jwt.RegisteredClaims
}

func randomToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func digest(value string) string {
	h := sha256.Sum256([]byte(value))
	return hex.EncodeToString(h[:])
}

func keyedHash(key []byte, domain, value string) string {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(domain + ":" + value))
	return hex.EncodeToString(h.Sum(nil))
}

func issueAccess(key []byte, user, device, family string, now time.Time) (string, error) {
	c := accessClaims{Device: device, Family: family, RegisteredClaims: jwt.RegisteredClaims{
		Issuer: "payplan", Subject: user, Audience: jwt.ClaimStrings{"payplan-api"},
		IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(accessTTL)),
	}}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString(key)
}

func verifyAccess(key []byte, raw string, now time.Time) (*accessClaims, error) {
	c := new(accessClaims)
	t, err := jwt.ParseWithClaims(raw, c, func(_ *jwt.Token) (any, error) { return key, nil },
		jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("payplan"),
		jwt.WithAudience("payplan-api"), jwt.WithExpirationRequired(), jwt.WithIssuedAt(),
		jwt.WithTimeFunc(func() time.Time { return now }))
	if err != nil || !t.Valid || c.Subject == "" || c.Device == "" || c.Family == "" {
		return nil, errUnauthorized
	}
	return c, nil
}
