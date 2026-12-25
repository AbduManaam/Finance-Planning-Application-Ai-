// Package mailer renders PayPlan transactional mail and submits it to a provider.
package mailer

import (
	"context"
	"errors"
	"log/slog"
	"net/mail"
	"strings"

	"github.com/google/uuid"
)

var (
	// ErrConfiguration is safe to report without environment values.
	ErrConfiguration = errors.New("mailer: invalid configuration")
	// ErrMessage rejects incomplete messages before contacting a provider.
	ErrMessage = errors.New("mailer: invalid message")
	// ErrRejected indicates a permanent provider rejection.
	ErrRejected = errors.New("mailer: rejected")
	// ErrUnavailable includes ambiguous outcomes such as a lost response.
	ErrUnavailable = errors.New("mailer: acceptance unconfirmed")
	// ErrRateLimited means the provider's retry budget was exhausted.
	ErrRateLimited = errors.New("mailer: rate limited")
	// ErrQuota requires operator attention or a quota reset.
	ErrQuota = errors.New("mailer: quota exhausted")
)

// Mailer implementations must honour IdempotencyKey and return nil only
// for provider acceptance. Implementations must never log message content.
type Mailer interface {
	Send(context.Context, Message) error
}

// Message holds one sensitive delivery in memory only.
type Message struct {
	To, Subject, HTML, Text, IdempotencyKey string `json:"-"`
}

func (Message) String() string { return "mailer.Message[redacted]" }

// GoString protects formatted diagnostics.
func (m Message) GoString() string { return m.String() }

// LogValue protects structured diagnostics.
func (m Message) LogValue() slog.Value { return slog.StringValue(m.String()) }

// Service constructs immutable requests from a trusted origin and event ID.
type Service struct {
	provider Mailer
	origin   string
}

// New supplies a provider for the approved production, staging or test origin.
func New(provider Mailer, origin string) (*Service, error) {
	if provider == nil || (origin != "https://payplan.in" && origin != "https://staging.payplan.in" && origin != "https://payplan.test") {
		return nil, ErrConfiguration
	}
	return &Service{provider: provider, origin: origin}, nil
}

func validAddress(value string) bool {
	if len(value) > 320 || strings.ContainsAny(value, "\r\n\x00,;<>") {
		return false
	}
	addr, err := mail.ParseAddress(value)
	return err == nil && addr.Address == value && addr.Name == "" && strings.Contains(value[strings.LastIndexByte(value, '@')+1:], ".")
}

// Send submits one event. The same database event always uses the same opaque
// key across retries and replicas. Neither recipient nor token enters that key.
func (s *Service) Send(ctx context.Context, event uuid.UUID, to string, kind Kind, token string) error {
	if s == nil || s.provider == nil {
		return ErrConfiguration
	}
	if event == uuid.Nil || !validAddress(to) {
		return ErrMessage
	}
	msg, err := s.render(kind, token)
	if err != nil {
		return err
	}
	msg.To = to
	msg.IdempotencyKey = "payplan/" + string(kind) + "/" + event.String()
	err = s.provider.Send(ctx, msg)
	// Do not propagate arbitrary transport errors or provider payloads.
	if err == nil {
		return nil
	}
	for _, safe := range []error{ErrConfiguration, ErrMessage, ErrRejected, ErrQuota, ErrRateLimited, context.Canceled, context.DeadlineExceeded} {
		if errors.Is(err, safe) {
			return safe
		}
	}
	return ErrUnavailable
}
