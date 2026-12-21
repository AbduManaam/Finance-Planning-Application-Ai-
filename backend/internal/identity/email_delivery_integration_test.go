package identity

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/mailer"
)

type simulatedMail func(context.Context, mailer.Message) error

func (m simulatedMail) Send(ctx context.Context, msg mailer.Message) error { return m(ctx, msg) }

func (f *actionFixture) delivery(t *testing.T, send simulatedMail) *EmailDelivery {
	t.Helper()
	service, err := mailer.New(send, "https://payplan.test")
	if err != nil {
		t.Fatal(err)
	}
	delivery, err := NewEmailDelivery(f.EmailActionService, service)
	if err != nil {
		t.Fatal(err)
	}
	return delivery
}

func TestIntegrationMailAfterCommit(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	sends := 0
	d := f.delivery(t, func(_ context.Context, m mailer.Message) error {
		sends++
		if m.To != f.owner.Email || !strings.Contains(m.HTML, "/verify-email#token=") || !strings.Contains(m.Text, "24 hours") {
			t.Error("wrong action message")
		}
		return nil
	})
	for _, commit := range []bool{false, true} {
		var pending EmailActionToken
		abort := errors.New("test rollback")
		err := pgx.BeginFunc(ctx, f.store.db, func(tx pgx.Tx) error {
			var err error
			pending, err = f.issueTx(ctx, tx, EmailVerification, f.owner)
			if err != nil {
				return err
			}
			if err = d.SendAction(ctx, pending); !errors.Is(err, ErrInvalidEmailAction) {
				t.Fatal("uncommitted token accepted")
			}
			if !commit {
				return abort
			}
			return nil
		})
		if commit {
			if err != nil || d.SendAction(ctx, pending) != nil {
				t.Fatal("committed action rejected")
			}
		} else if !errors.Is(err, abort) || !errors.Is(d.SendAction(ctx, pending), ErrInvalidEmailAction) {
			t.Fatal("rolled back action accepted")
		}
	}
	if sends != 1 {
		t.Fatal("unexpected submissions")
	}
}

func TestIntegrationMailReplacement(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	first, err := f.Issue(ctx, PasswordRecovery, f.owner)
	if err != nil {
		t.Fatal(err)
	}
	var newer EmailActionToken
	var firstKey string
	calls := 0
	d := f.delivery(t, func(c context.Context, m mailer.Message) error {
		calls++
		if !strings.Contains(m.Text, "20 minutes") || !strings.Contains(m.HTML, "/reset-password#token=") {
			t.Error("wrong reset message")
		}
		if calls == 1 {
			firstKey = m.IdempotencyKey
			// A newer request can commit while the first provider call is in flight.
			var err error
			newer, err = f.Issue(c, PasswordRecovery, f.owner)
			if err != nil {
				t.Fatal(err)
			}
			return errors.New(m.Text + m.To)
		}
		if m.IdempotencyKey == firstKey {
			t.Error("replacement reused provider event")
		}
		return nil
	})
	if err = d.SendAction(ctx, first); !errors.Is(err, mailer.ErrUnavailable) || err.Error() != mailer.ErrUnavailable.Error() {
		t.Fatal("provider failure leaked")
	}
	if !errors.Is(d.SendAction(ctx, first), ErrInvalidEmailAction) {
		t.Fatal("superseded action sent")
	}
	if err = d.SendAction(ctx, newer); err != nil {
		t.Fatal("new action affected by an old failure")
	}
	f.clk.micros.Add((20 * time.Minute).Microseconds())
	if !errors.Is(d.SendAction(ctx, newer), ErrInvalidEmailAction) || calls != 2 {
		t.Fatal("expired action submitted")
	}
}

func TestIntegrationMailConfirmation(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	token, err := f.Issue(ctx, PasswordRecovery, f.owner)
	if err != nil {
		t.Fatal(err)
	}
	_, raw := token.ForDelivery()
	var id uuid.UUID
	if err = f.store.db.QueryRow(ctx, "SELECT id FROM email_action_tokens").Scan(&id); err != nil {
		t.Fatal("missing event")
	}
	calls := 0
	d := f.delivery(t, func(_ context.Context, m mailer.Message) error {
		calls++
		if m.To != f.owner.Email || strings.Contains(m.HTML+m.Text, raw) || strings.Contains(m.HTML, "href=") || m.IdempotencyKey != "payplan/password-changed/"+id.String() {
			t.Error("unsafe confirmation")
		}
		return nil
	})
	if !errors.Is(d.SendResetConfirmation(ctx, id), ErrInvalidEmailAction) {
		t.Fatal("confirmation before consumption")
	}
	err = f.Consume(ctx, PasswordRecovery, raw, nil, func(c context.Context, _ pgx.Tx, _ User) error {
		if !errors.Is(d.SendResetConfirmation(c, id), ErrInvalidEmailAction) {
			t.Fatal("confirmation before commit")
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if !errors.Is(d.SendAction(ctx, token), ErrInvalidEmailAction) {
		t.Fatal("used action sent")
	}
	if err = d.SendResetConfirmation(ctx, id); err != nil {
		t.Fatal(err)
	}
	f.clk.micros.Add((24 * time.Hour).Microseconds())
	if !errors.Is(d.SendResetConfirmation(ctx, id), ErrInvalidEmailAction) || calls != 1 {
		t.Fatal("confirmation outside deduplication window")
	}
}

func TestIntegrationMailEligibility(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	token, err := f.Issue(ctx, EmailVerification, f.owner)
	if err != nil {
		t.Fatal(err)
	}
	d := f.delivery(t, func(context.Context, mailer.Message) error {
		t.Fatal("ineligible recipient reached provider")
		return nil
	})
	for _, q := range []string{
		"UPDATE users SET email_verified=true,email_verified_at=now()",
		"UPDATE users SET email_verified=false,email_verified_at=NULL,email='other@example.org'",
		"UPDATE users SET email='member@example.org',status='blocked',blocked_at=now()",
		"UPDATE users SET status='deleted',deleted_at=now(),email=NULL",
	} {
		f.exec(t, q)
		if !errors.Is(d.SendAction(ctx, token), ErrInvalidEmailAction) {
			t.Fatal("ineligible token accepted")
		}
	}
}
