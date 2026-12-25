package mailer

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	resendURL   = "https://api.resend.com/emails"
	maxAttempts = 3
	maxWait     = 2 * time.Second
	maxReply    = 16 << 10
)

type resend struct {
	key, from string
	client    *http.Client
	wait      func(context.Context, time.Duration) error
}

func (resend) String() string         { return "mailer.Resend[redacted]" }
func (r resend) GoString() string     { return r.String() }
func (r resend) LogValue() slog.Value { return slog.StringValue(r.String()) }

func newResend(key, from string, timeout time.Duration) *resend {
	return &resend{key: key, from: from, wait: sleepContext, client: providerClient(timeout)}
}

func providerClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout:       timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12},
			MaxIdleConnsPerHost: 4, IdleConnTimeout: 60 * time.Second, MaxResponseHeaderBytes: 32 << 10},
	}
}

func sleepContext(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// Resend retains the same key and payload for 24 hours. Retry only within
// this call, with identical bytes, including after an ambiguous timeout.
func (r *resend) Send(ctx context.Context, m Message) error {
	if m.IdempotencyKey == "" || m.To == "" || m.Subject == "" || m.Text == "" || m.HTML == "" {
		return ErrMessage
	}
	payload, err := json.Marshal(struct {
		From    string   `json:"from"`
		To      []string `json:"to"`
		Subject string   `json:"subject"`
		HTML    string   `json:"html"`
		Text    string   `json:"text"`
	}{r.from, []string{m.To}, m.Subject, m.HTML, m.Text})
	if err != nil {
		return ErrMessage
	}
	return submit(ctx, r.wait, 0, func() (time.Duration, bool, error) {
		return r.attempt(ctx, m.IdempotencyKey, payload)
	})
}

// Keep payload bytes immutable across attempts. The HTTP transport can
// still be reading a request body after a timeout. The caller's deadline
// includes the remaining lifetime of the action token.
func submit(ctx context.Context, wait func(context.Context, time.Duration) error, jitter time.Duration, send func() (time.Duration, bool, error)) error {
	for attempt := 0; attempt < maxAttempts; attempt++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		deadline, limited := ctx.Deadline()
		if limited && time.Until(deadline) <= 0 {
			return context.DeadlineExceeded
		}
		delay, retry, err := send()
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if !retry || attempt == maxAttempts-1 {
			return err
		}
		delay = max(delay, ((200*time.Millisecond)<<attempt)+jitter)
		if delay > maxWait {
			return err
		}
		if limited && time.Until(deadline) <= delay {
			return context.DeadlineExceeded
		}
		if err = wait(ctx, delay); err != nil {
			return err
		}
	}
	return ErrUnavailable
}

func (r *resend) attempt(ctx context.Context, key string, payload []byte) (time.Duration, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, resendURL, bytes.NewReader(payload))
	if err != nil {
		return 0, false, ErrConfiguration
	}
	req.GetBody = nil // The application owns replay and its retry budget.
	req.Header.Set("Authorization", "Bearer "+r.key)
	req.Header.Set("User-Agent", "PayPlan-Backend/1")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", key)
	resp, err := r.client.Do(req)
	if err != nil {
		return 0, true, ErrUnavailable
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxReply+1))
	if err != nil {
		return 0, true, ErrUnavailable
	}
	if len(body) > maxReply {
		return 0, false, ErrUnavailable
	}
	var result struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	decoded := json.Unmarshal(body, &result) == nil
	if resp.StatusCode == http.StatusOK {
		if !decoded || uuid.Validate(result.ID) != nil {
			return 0, true, ErrUnavailable
		}
		return 0, false, nil
	}
	delay := retryAfter(resp.Header.Get("Retry-After"))
	switch {
	case resp.StatusCode == http.StatusTooManyRequests:
		if decoded && strings.HasSuffix(result.Name, "quota_exceeded") {
			return 0, false, ErrQuota
		}
		return delay, true, ErrRateLimited
	case resp.StatusCode == http.StatusConflict && decoded && result.Name == "concurrent_idempotent_requests":
		return delay, true, ErrUnavailable
	case resp.StatusCode == http.StatusRequestTimeout || resp.StatusCode >= 500:
		return delay, true, ErrUnavailable
	default:
		return 0, false, ErrRejected
	}
}

// Resend specifies whole seconds. Unknown or long delays end the request
// rather than sending early or holding an HTTP worker indefinitely.
func retryAfter(value string) time.Duration {
	if value == "" {
		return 0
	}
	seconds, err := strconv.ParseUint(value, 10, 32)
	if err != nil {
		return maxWait + time.Second
	}
	return time.Duration(seconds) * time.Second
}
