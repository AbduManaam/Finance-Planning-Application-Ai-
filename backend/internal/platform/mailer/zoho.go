package mailer

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

// Agent credentials and message contents must never follow a redirect or
// cross data centres. Configuration can attest this URL, never replace it.
const zohoURL = "https://cpaas.zoho.in/v1.1/email"

type zoho struct {
	key    string
	from   zohoAddress
	client *http.Client
	wait   func(context.Context, time.Duration) error
}

var _ Mailer = (*zoho)(nil)

func (zoho) String() string         { return "mailer.Zoho[redacted]" }
func (z zoho) GoString() string     { return z.String() }
func (z zoho) LogValue() slog.Value { return slog.StringValue(z.String()) }

type zohoAddress struct {
	Address string `json:"address"`
	Name    string `json:"name,omitempty"`
}

type zohoRecipient struct {
	Email zohoAddress `json:"email_address"`
}

// offlineZoho is the only configured transport during the residency hold.
// Exercise the HTTP adapter locally without resolving a host or storing mail.
type offlineZoho struct{}

func (offlineZoho) RoundTrip(req *http.Request) (*http.Response, error) {
	_ = req.Body.Close()
	return &http.Response{StatusCode: http.StatusCreated, Body: io.NopCloser(strings.NewReader(
		`{"message":"OK","request_id":"simulation","data":[{"code":"EM_104","message":"OK"}]}`))}, nil
}

func newZoho(key, name, address string, timeout time.Duration) *zoho {
	client := providerClient(timeout)
	client.Transport = offlineZoho{}
	return &zoho{key: key, from: zohoAddress{Address: address, Name: name}, client: client, wait: sleepContext}
}

func (z *zoho) Send(ctx context.Context, m Message) error {
	if z.client.Transport == nil || z.key == "" {
		return ErrConfiguration
	}
	if m.IdempotencyKey == "" || !validAddress(m.To) || m.Subject == "" || m.HTML == "" || m.Text == "" {
		return ErrMessage
	}
	// Hash the existing kind + event key to a fixed, provider-safe ASCII
	// string. No recipient, action secret or per-attempt randomness.
	id := sha256.Sum256([]byte(m.IdempotencyKey))
	payload, err := json.Marshal(struct {
		From        zohoAddress     `json:"from"`
		To          []zohoRecipient `json:"to"`
		Subject     string          `json:"subject"`
		HTML        string          `json:"htmlbody"`
		Text        string          `json:"textbody"`
		TrackOpens  bool            `json:"track_opens"`
		TrackClicks bool            `json:"track_clicks"`
		Key         string          `json:"idempotency_key"`
	}{
		From: z.from, To: []zohoRecipient{{Email: zohoAddress{Address: m.To}}},
		Subject: m.Subject, HTML: m.HTML, Text: m.Text,
		TrackOpens: false, TrackClicks: false, Key: hex.EncodeToString(id[:]),
	})
	if err != nil {
		return ErrMessage
	}
	// The parent may impose an earlier action expiry or request deadline.
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	// A subsequent rejection cannot rule out a previous acceptance.
	uncertain := false
	// Spread retries across independent events without changing their keys.
	jitter := time.Duration(id[0]%100) * time.Millisecond
	return submit(ctx, z.wait, jitter, func() (time.Duration, bool, error) {
		delay, retry, result := z.attempt(ctx, payload)
		if result != nil && uncertain {
			result = ErrUnavailable
		}
		uncertain = errors.Is(result, ErrUnavailable)
		return delay, retry, result
	})
}

func (z *zoho) attempt(ctx context.Context, payload []byte) (time.Duration, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, zohoURL, bytes.NewReader(payload))
	if err != nil {
		return 0, false, ErrConfiguration
	}
	req.GetBody = nil
	req.Header.Set("Authorization", "Zoho-enczapikey "+z.key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	resp, err := z.client.Do(req)
	if err != nil {
		return 0, true, ErrUnavailable
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxReply+1))
	if err != nil || len(body) > maxReply {
		return 0, false, ErrUnavailable
	}
	return zohoResult(resp.StatusCode, body, retryAfter(resp.Header.Get("Retry-After")))
}

type zohoError struct {
	Code      string `json:"code"`
	ErrorCode string `json:"error_code"`
	Details   []struct {
		Code string `json:"code"`
	} `json:"details"`
}

// CPaaS documents top-level idempotency errors and data.error_code for
// invalid submissions. Discard all free-form provider diagnostics.
func zohoResult(status int, body []byte, delay time.Duration) (time.Duration, bool, error) {
	var result struct {
		zohoError
		Error     *zohoError      `json:"error"`
		Data      json.RawMessage `json:"data"`
		Message   string          `json:"message"`
		RequestID string          `json:"request_id"`
	}
	decoded := json.Unmarshal(body, &result) == nil
	if status >= 200 && status < 300 {
		var rows []struct{ Code, Message string }
		if status == http.StatusCreated && decoded && strings.TrimSpace(result.RequestID) != "" &&
			result.Message == "OK" && result.Error == nil && result.Code == "" && result.ErrorCode == "" &&
			json.Unmarshal(result.Data, &rows) == nil && len(rows) == 1 && rows[0].Code == "EM_104" && rows[0].Message == "OK" {
			return 0, false, nil
		}
		return 0, false, ErrUnavailable
	}
	if decoded {
		var data zohoError
		_ = json.Unmarshal(result.Data, &data)
		for _, e := range []*zohoError{&result.zohoError, result.Error, &data} {
			if e == nil {
				continue
			}
			if failure := e.failure(); failure != nil {
				return 0, false, failure
			}
		}
	}
	switch {
	case status == http.StatusTooManyRequests:
		return delay, true, ErrRateLimited
	case status == http.StatusRequestTimeout || status >= 500:
		return delay, true, ErrUnavailable
	default:
		return 0, false, ErrRejected
	}
}

func (e zohoError) failure() error {
	codes := []string{e.Code, e.ErrorCode}
	for _, d := range e.Details {
		codes = append(codes, d.Code)
	}
	for _, code := range codes {
		switch code {
		case "SM_158", "TM_7001":
			// A duplicate is suppressed, but does not confirm acceptance.
			return ErrUnavailable
		case "LE_101", "LE_102", "SM_133", "SMI_115", "TM_5001":
			return ErrQuota
		}
	}
	for _, code := range codes {
		switch code {
		case "TM_3004", "TM_3201", "TM_3301", "TM_3501", "TM_3601", "TM_4001", "TM_8001":
			return ErrRejected
		}
	}
	return nil
}
