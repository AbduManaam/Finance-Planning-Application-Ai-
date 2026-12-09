package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"google.golang.org/api/idtoken"
	"google.golang.org/api/option"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestGoogleSignatureAudienceAndNonce(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	other, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	jwks, err := json.Marshal(map[string]any{"keys": []map[string]string{{"kid": "test-key", "alg": "RS256", "kty": "RSA", "use": "sig", "n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()), "e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes())}}})
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://www.googleapis.com/oauth2/v3/certs" {
			t.Fatalf("unexpected cert endpoint %s", r.URL)
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(string(jwks)))}, nil
	})}
	validator, err := idtoken.NewValidator(context.Background(), option.WithHTTPClient(client))
	if err != nil {
		t.Fatal(err)
	}
	g := googleID{"client-id", validator}
	for _, test := range []string{"valid", "signature", "audience", "issuer", "nonce", "expiry", "subject"} {
		t.Run(test, func(t *testing.T) {
			claims := jwt.MapClaims{"iss": "https://accounts.google.com", "aud": "client-id", "sub": "stable-subject", "exp": time.Now().Add(time.Minute).Unix(), "iat": time.Now().Unix(), "nonce": "server-challenge"}
			signer := key
			switch test {
			case "signature":
				signer = other
			case "audience":
				claims["aud"] = "other-client"
			case "issuer":
				claims["iss"] = "other"
			case "nonce":
				claims["nonce"] = "other"
			case "expiry":
				claims["exp"] = time.Now().Add(-time.Minute).Unix()
			case "subject":
				delete(claims, "sub")
			}
			token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
			token.Header["kid"] = "test-key"
			raw, err := token.SignedString(signer)
			if err != nil {
				t.Fatal(err)
			}
			sub, err := g.Verify(context.Background(), raw, "server-challenge")
			if test == "valid" {
				if err != nil || sub != "stable-subject" {
					t.Fatal("valid signed token refused")
				}
			} else if err == nil {
				t.Fatal("invalid token accepted")
			}
		})
	}
}

func TestMSG91UsesSixDigitCodeAndDoesNotLeakProviderErrors(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.Method != "POST" || r.Header.Get("authkey") != "test-key" || r.URL.Query().Get("otp_expiry") != "5" || r.URL.Query().Get("otp_length") != "6" || r.URL.Query().Get("mobile") != "919876543210" || r.URL.Query().Get("otp") != "012345" {
			t.Fatal("incorrect MSG91 request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"type":"success"}`))}, nil
	})}
	provider := msg91{"test-key", "template", client}
	if err := provider.Send(context.Background(), "+919876543210", "012345"); err != nil {
		t.Fatal(err)
	}
	client.Transport = roundTripFunc(func(_ *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 500, Body: io.NopCloser(strings.NewReader("sensitive-provider-response"))}, nil
	})
	err := provider.Send(context.Background(), "+919876543210", "012345")
	if err == nil || strings.Contains(err.Error(), "sensitive") {
		t.Fatal("provider error not sanitised")
	}
}
