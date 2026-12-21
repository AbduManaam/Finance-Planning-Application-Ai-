package identity

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
)

type resetInput struct {
	Token    *string `json:"token"`
	Password *string `json:"new_password"`
}

func (in resetInput) Validate(v *httpapi.Validator) {
	v.String("token", in.Token, httpapi.StringRule{Required: true, Format: validChallengePart})
	v.String("new_password", in.Password, httpapi.StringRule{Required: true, Min: 10, Max: 128})
}

func (m *Module) forgotPassword(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if !m.verificationReady(w, r) || !httpapi.AllowRequest(w, r, m.verification.forgot, httpapi.ClientIP(ctx).String()) {
		return
	}
	in, err := httpapi.DecodeJSON[resendInput](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	email := *in.Email
	if !httpapi.AllowRequest(w, r, m.verification.forgotCooldown, email) || !httpapi.AllowRequest(w, r, m.verification.forgotDaily, email) {
		return
	}

	// Admission checks are independent of the address. Never wait on a user
	// lock, an account lookup or a simulated provider in the response path.
	probe, cancel := context.WithTimeout(ctx, time.Second)
	err = m.Email.actions.store.db.Ping(probe)
	cancel()
	if err != nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	select {
	case m.Email.recoverySlots <- struct{}{}:
		httpapi.WriteJSON(w, r, http.StatusAccepted, map[string]string{"message": "Password recovery request accepted."})
		go m.Email.requestRecovery(context.WithoutCancel(ctx), email)
	default:
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
	}
}

// The worker has its own deadline because the response ends the request.
// Generate tokens here, never in a queue or the response.
func (d *EmailDelivery) requestRecovery(parent context.Context, email string) {
	defer func() {
		<-d.recoverySlots
		if recover() != nil {
			slog.Error("password_recovery", "outcome", "error")
		}
	}()
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	pending, err := d.actions.issueRecovery(ctx, email)
	if err == nil {
		err = d.SendAction(ctx, pending)
	}
	if err != nil && !errors.Is(err, ErrInvalidEmailAction) {
		slog.WarnContext(ctx, "password_recovery", "outcome", "unconfirmed")
	}
}

func (m *Module) resetPassword(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if !m.verificationReady(w, r) || !httpapi.AllowRequest(w, r, m.verification.reset, httpapi.ClientIP(ctx).String()) {
		return
	}
	if m.sessions == nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	in, err := httpapi.DecodeJSON[resetInput](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	plain := []byte(*in.Password)
	*in.Password = ""
	err = m.resetCredential(ctx, *in.Token, plain)
	clear(plain)
	if errors.Is(err, ErrInvalidEmailAction) {
		err = httpapi.ErrInvalidAction
	}
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, map[string]string{"message": "Password updated. Sign in again."})
}

func (m *Module) resetCredential(ctx context.Context, raw string, plain []byte) error {
	actions := m.Email.actions
	target, err := actions.recoveryTarget(ctx, raw)
	if err != nil {
		return err
	}
	same, err := target.credential.Verify(ctx, plain)
	if err != nil {
		return err
	}
	if same {
		return httpapi.ErrUnchangedPassword
	}
	next, err := m.hash(ctx, plain)
	if err != nil {
		return err
	}
	at, err := actions.replacePassword(ctx, raw, target, next)
	if err != nil {
		return err
	}

	// Lost client responses cannot undo the commit or suppress the notification.
	post, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err = m.sessions.client.MarkRevokedBefore(post, uuid.MustParse(target.owner.ID), at); err != nil {
		m.sessions.log.WarnContext(post, "password_reset_cutoff", "outcome", "unavailable")
	}
	if err = m.Email.SendResetConfirmation(post, target.event); err != nil {
		m.sessions.log.WarnContext(post, "password_reset_confirmation", "outcome", "unconfirmed")
	}
	return nil
}
