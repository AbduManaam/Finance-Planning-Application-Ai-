package auth

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"google.golang.org/api/idtoken"
)

type otpSender interface {
	Send(context.Context, string, string) error
}
type googleVerifier interface {
	Verify(context.Context, string, string) (string, error)
}

type msg91 struct {
	key, template string
	client        *http.Client
}

func (m msg91) Send(ctx context.Context, phone, code string) error {
	query := url.Values{"template_id": {m.template}, "mobile": {strings.TrimPrefix(phone, "+")}, "otp": {code}, "otp_length": {"6"}, "otp_expiry": {"5"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://control.msg91.com/api/v5/otp?"+query.Encode(), nil)
	if err != nil {
		return errors.New("OTP provider unavailable")
	}
	req.Header.Set("authkey", m.key)
	resp, err := m.client.Do(req)
	// Do not propagate transport errors: they may contain the phone/code in the URL.
	if err != nil {
		return errors.New("OTP provider unavailable")
	}
	defer func() { _ = resp.Body.Close() }()
	var result struct {
		Type string `json:"type"`
	}
	if resp.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&result) != nil || result.Type != "success" {
		return errors.New("OTP provider unavailable")
	}
	return nil
}

type googleID struct {
	audience  string
	validator *idtoken.Validator
}

func (g googleID) Verify(ctx context.Context, raw, nonce string) (string, error) {
	p, err := g.validator.Validate(ctx, raw, g.audience)
	if err != nil {
		return "", errUnauthorized
	}
	return googleSubject(p, nonce, time.Now())
}

func googleSubject(p *idtoken.Payload, nonce string, now time.Time) (string, error) {
	if p.Issuer != "accounts.google.com" && p.Issuer != "https://accounts.google.com" {
		return "", errUnauthorized
	}
	if p.Subject == "" || p.Expires <= now.Unix() || p.IssuedAt > now.Add(time.Minute).Unix() || nonce == "" || p.Claims["nonce"] != nonce {
		return "", errUnauthorized
	}
	return p.Subject, nil
}
