package mailer

import (
	"bytes"
	_ "embed"
	"encoding/base64"
	"html/template"
	"strings"
)

// Kind identifies a transactional template, never caller-supplied copy.
type Kind string

// Verification combines the welcome and verification prompt in one email.
const (
	Verification      Kind = "verify-email"
	ResetRequest      Kind = "reset-password"
	ResetConfirmation Kind = "password-changed"
)

type content struct {
	Heading, Body, Button, Link, Note string
}

func (s *Service) render(kind Kind, token string) (Message, error) {
	var c content
	switch kind {
	case Verification:
		c = content{Heading: "Welcome to PayPlan", Body: "Confirm your email address to finish setting up your account. This link works once and expires 24 hours after it was requested.", Button: "Verify email", Note: "If you didn’t create a PayPlan account, you can ignore this email."}
	case ResetRequest:
		c = content{Heading: "Reset your PayPlan password", Body: "Use this link to choose a new password. It works once and expires 20 minutes after it was requested.", Button: "Reset password", Note: "If you didn’t request a reset, ignore this email. Your password hasn’t changed."}
	case ResetConfirmation:
		if token != "" {
			return Message{}, ErrMessage
		}
		c = content{Heading: "Your PayPlan password has changed", Body: "Your password was reset successfully.", Note: "If you didn’t make this change, open PayPlan directly and recover your account immediately."}
	default:
		return Message{}, ErrMessage
	}
	if c.Button != "" {
		if len(token) != 43 {
			return Message{}, ErrMessage
		}
		b, err := base64.RawURLEncoding.Strict().DecodeString(token)
		defer clear(b)
		if err != nil || len(b) != 32 {
			return Message{}, ErrMessage
		}
		c.Link = s.origin + "/" + string(kind) + "#token=" + token
	}
	var html bytes.Buffer
	if err := emailHTML.Execute(&html, c); err != nil {
		return Message{}, ErrMessage
	}
	parts := []string{"PayPlan", c.Heading, c.Body}
	if c.Link != "" {
		parts = append(parts, c.Button+"\n"+c.Link)
	}
	parts = append(parts, c.Note, "PayPlan will never ask you to share your password or a private link.")
	return Message{Subject: c.Heading, HTML: html.String(), Text: strings.Join(parts, "\n\n")}, nil
}

//go:embed account.html
var accountHTML string

var emailHTML = template.Must(template.New("account").Parse(accountHTML))
