package identity

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/mailer"
)

// EmailDelivery only sends committed events. It never issues, consumes or
// revokes a token, so a failed send cannot invalidate a concurrent replacement.
type EmailDelivery struct {
	actions       *EmailActionService
	mail          *mailer.Service
	recoverySlots chan struct{}
}

// NewEmailDelivery connects the action repository to a configured mail service.
func NewEmailDelivery(actions *EmailActionService, mail *mailer.Service) (*EmailDelivery, error) {
	if actions == nil || mail == nil {
		return nil, mailer.ErrConfiguration
	}
	return &EmailDelivery{actions: actions, mail: mail, recoverySlots: make(chan struct{}, 8)}, nil
}

// SendAction uses a separate pool query to see only committed, current links.
// Call after commit, including when the token originated inside registration.
func (d *EmailDelivery) SendAction(ctx context.Context, t EmailActionToken) error {
	target, raw := t.ForDelivery()
	hash, ok := opaqueTokenHash(raw)
	if !ok {
		return ErrInvalidEmailAction
	}
	var event uuid.UUID
	var purpose EmailAction
	var created, expires time.Time
	read, cancel := context.WithTimeout(ctx, 5*time.Second)
	err := d.actions.store.db.QueryRow(read, `SELECT a.id,a.purpose,a.created_at,a.expires_at
  FROM email_action_tokens a JOIN users u ON u.id=a.user_id
  WHERE a.token_hash=$1 AND a.target_email=$2 AND u.email=a.target_email
    AND u.status='active' AND u.blocked_at IS NULL AND u.deleted_at IS NULL
    AND (a.purpose<>'email_verify' OR NOT u.email_verified)
    AND a.revoked_at IS NULL AND a.used_at IS NULL`, hash[:], target).Scan(&event, &purpose, &created, &expires)
	cancel()
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrInvalidEmailAction
	}
	if err != nil {
		return storeError(err)
	}
	now := d.actions.now()
	if now.Before(created) || !now.Before(expires) || expires.After(created.Add(purpose.lifetime())) {
		return ErrInvalidEmailAction
	}
	kind := mailer.Verification
	if purpose == PasswordRecovery {
		kind = mailer.ResetRequest
	}
	send, stop := context.WithTimeout(ctx, expires.Sub(now))
	defer stop()
	return d.mail.Send(send, event, target, kind, raw)
}

// SendResetConfirmation requires the consumed reset row's ID from the future
// reset transaction. The confirmation contains no link or action credential.
func (d *EmailDelivery) SendResetConfirmation(ctx context.Context, event uuid.UUID) error {
	var target string
	var used time.Time
	read, cancel := context.WithTimeout(ctx, 5*time.Second)
	err := d.actions.store.db.QueryRow(read, `SELECT a.target_email,a.used_at
  FROM email_action_tokens a JOIN users u ON u.id=a.user_id
  WHERE a.id=$1 AND a.purpose='password_reset' AND a.used_at IS NOT NULL
    AND a.revoked_at IS NULL AND u.email=a.target_email
    AND u.status='active' AND u.blocked_at IS NULL AND u.deleted_at IS NULL`, event).Scan(&target, &used)
	cancel()
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrInvalidEmailAction
	}
	if err != nil {
		return storeError(err)
	}
	age := d.actions.now().Sub(used)
	// Keep duplicate submissions within the provider's idempotency window.
	if age < 0 || age >= 24*time.Hour {
		return ErrInvalidEmailAction
	}
	send, stop := context.WithTimeout(ctx, 24*time.Hour-age)
	defer stop()
	return d.mail.Send(send, event, target, mailer.ResetConfirmation, "")
}
