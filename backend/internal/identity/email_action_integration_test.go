package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
)

type actionClock struct{ micros atomic.Int64 }

func (c *actionClock) Now() time.Time { return time.UnixMicro(c.micros.Load()).UTC() }

type actionFixture struct {
	*EmailActionService
	clk   *actionClock
	owner User
}

func newActionFixture(t *testing.T) *actionFixture {
	t.Helper()
	store, err := NewStore(identityDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	clk := &actionClock{}
	clk.micros.Store(time.Now().UnixMicro())
	service, err := NewEmailActionService(store, clk)
	if err != nil {
		t.Fatal(err)
	}
	f := &actionFixture{EmailActionService: service, clk: clk}
	f.owner = f.create(t, "member@example.org")
	return f
}

func (f *actionFixture) create(t *testing.T, email string) User {
	t.Helper()
	var u User
	if err := scanUser(f.store.db.QueryRow(t.Context(), "INSERT INTO users(email) VALUES($1) RETURNING "+userColumns, email), &u); err != nil {
		t.Fatal("create synthetic account")
	}
	return u
}

func (f *actionFixture) issue(t *testing.T, p EmailAction) string {
	t.Helper()
	delivery, err := f.Issue(t.Context(), p, f.owner)
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	email, raw := delivery.ForDelivery()
	if email != f.owner.Email || len(raw) != 43 {
		t.Fatal("wrong delivery binding")
	}
	return raw
}

func (f *actionFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := f.store.db.Exec(t.Context(), sql, args...); err != nil {
		t.Fatal("test data change failed")
	}
}

func (f *actionFixture) count(t *testing.T, query string, want int) {
	t.Helper()
	var n int
	if err := f.store.db.QueryRow(t.Context(), query).Scan(&n); err != nil || n != want {
		t.Fatalf("count %d, want %d", n, want)
	}
}

func noAction(context.Context, pgx.Tx, User) error { return nil }

func (f *actionFixture) deny(t *testing.T, p EmailAction, raw string, expected *User) {
	t.Helper()
	err := f.Consume(t.Context(), p, raw, expected, func(context.Context, pgx.Tx, User) error {
		t.Fatal("rejected action reached account callback")
		return nil
	})
	if !errors.Is(err, ErrInvalidEmailAction) {
		t.Fatalf("expected generic denial, got %v", err)
	}
}

func TestIntegrationEmailActionPersistence(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	for purpose, lifetime := range map[EmailAction]time.Duration{EmailVerification: 24 * time.Hour, PasswordRecovery: 20 * time.Minute} {
		raw := f.issue(t, purpose)
		decoded, err := base64.RawURLEncoding.Strict().DecodeString(raw)
		if err != nil || len(decoded) != 32 {
			t.Fatal("expected 256-bit secret")
		}
		hash := sha256.Sum256([]byte(raw))
		var stored []byte
		var created, expires time.Time
		var snapshot string
		err = f.store.db.QueryRow(ctx, `SELECT token_hash,created_at,expires_at,to_jsonb(a)::text FROM email_action_tokens a
   WHERE user_id=$1 AND target_email=$2 AND purpose=$3 AND revoked_at IS NULL AND used_at IS NULL`, f.owner.ID, f.owner.Email, purpose).Scan(&stored, &created, &expires, &snapshot)
		if err != nil || !bytes.Equal(stored, hash[:]) || strings.Contains(snapshot, raw) || !created.Equal(f.clk.Now()) || expires.Sub(created) != lifetime {
			t.Fatal("incorrect token persistence or lifetime")
		}
		var audit string
		err = f.store.db.QueryRow(ctx, "SELECT to_jsonb(s)::text FROM security_audit_logs s WHERE event_type=$1", string(purpose)+"_token_issued").Scan(&audit)
		if err != nil || strings.Contains(audit, raw) || strings.Contains(audit, f.owner.Email) {
			t.Fatal("missing or sensitive audit")
		}
	}
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE revoked_at IS NULL", 2)
	f.count(t, "SELECT count(*) FROM users WHERE email_verified", 0)
}

func TestIntegrationEmailActionExpiry(t *testing.T) {
	f := newActionFixture(t)
	for _, p := range []EmailAction{EmailVerification, PasswordRecovery} {
		for _, offset := range []int64{-1, 0, 1} {
			raw := f.issue(t, p)
			f.clk.micros.Add(p.lifetime().Microseconds() + offset)
			if offset < 0 {
				if err := f.Consume(t.Context(), p, raw, nil, noAction); err != nil {
					t.Fatal("denied one microsecond before expiry")
				}
			} else {
				f.deny(t, p, raw, nil)
			}
		}
		raw := f.issue(t, p)
		f.clk.micros.Add(-1)
		f.deny(t, p, raw, nil)
		f.clk.micros.Add(1)
		f.exec(t, "UPDATE email_action_tokens SET expires_at=expires_at+interval '1 day' WHERE purpose=$1", p)
		f.deny(t, p, raw, nil)
	}
}

func TestIntegrationEmailActionBinding(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	other := f.create(t, "another@example.org")
	wrongEmail := f.owner
	wrongEmail.Email = other.Email
	wrongAccount := other
	wrongAccount.Email = f.owner.Email
	for _, bad := range []User{wrongEmail, wrongAccount, {ID: "invalid", Email: f.owner.Email}} {
		if v, err := f.Issue(ctx, EmailVerification, bad); !errors.Is(err, ErrInvalidEmailAction) || v != (EmailActionToken{}) {
			t.Fatal("issued for mismatched account")
		}
	}
	if v, err := f.Issue(ctx, "unknown", f.owner); !errors.Is(err, ErrInvalidEmailAction) || v != (EmailActionToken{}) {
		t.Fatal("unknown purpose issued")
	}
	upper := f.owner
	upper.Email = " MEMBER@EXAMPLE.ORG "
	v, err := f.Issue(ctx, EmailVerification, upper)
	if err != nil {
		t.Fatal(err)
	}
	email, raw := v.ForDelivery()
	if email != f.owner.Email {
		t.Fatal("noncanonical target")
	}
	f.deny(t, PasswordRecovery, raw, nil)
	f.deny(t, EmailVerification, raw, &other)
	f.deny(t, EmailVerification, raw, &wrongAccount)
	f.deny(t, EmailVerification, raw, &wrongEmail)
	unknown, err := newOpaqueToken(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	f.deny(t, EmailVerification, unknown, nil)
	if err = f.Consume(ctx, EmailVerification, raw, nil, func(_ context.Context, _ pgx.Tx, owner User) error {
		if owner != f.owner {
			t.Fatal("wrong account passed to callback")
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	f.deny(t, EmailVerification, raw, nil)
	raw = f.issue(t, PasswordRecovery)
	f.deny(t, EmailVerification, raw, nil)
	f.exec(t, "UPDATE users SET email='changed@example.org' WHERE id=$1", f.owner.ID)
	f.deny(t, PasswordRecovery, raw, nil)
}

func TestIntegrationEmailActionEligibility(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	verify := f.issue(t, EmailVerification)
	reset := f.issue(t, PasswordRecovery)
	f.exec(t, "UPDATE users SET email_verified=true,email_verified_at=now()")
	f.deny(t, EmailVerification, verify, nil)
	if _, err := f.Issue(ctx, EmailVerification, f.owner); !errors.Is(err, ErrInvalidEmailAction) {
		t.Fatal("already verified")
	}
	if err := f.Consume(ctx, PasswordRecovery, reset, &f.owner, noAction); err != nil {
		t.Fatal("verified account unable to recover")
	}
	f.exec(t, "UPDATE users SET email_verified=false,email_verified_at=NULL")
	reset = f.issue(t, PasswordRecovery)
	for _, sql := range []string{"UPDATE users SET status='blocked',blocked_at=now()", "UPDATE users SET status='deleted',blocked_at=NULL,deleted_at=now(),email=NULL"} {
		f.exec(t, sql)
		for p, raw := range map[EmailAction]string{EmailVerification: verify, PasswordRecovery: reset} {
			f.deny(t, p, raw, nil)
			if v, err := f.Issue(ctx, p, f.owner); !errors.Is(err, ErrInvalidEmailAction) || v != (EmailActionToken{}) {
				t.Fatal("issued to ineligible account")
			}
		}
	}
}

func TestIntegrationEmailActionReplacement(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	other := f.create(t, "other@example.org")
	otherToken, err := f.Issue(ctx, EmailVerification, other)
	if err != nil {
		t.Fatal(err)
	}
	first := f.issue(t, EmailVerification)
	recovery := f.issue(t, PasswordRecovery)
	second := f.issue(t, EmailVerification)
	if first == second {
		t.Fatal("token repeated")
	}
	f.deny(t, EmailVerification, first, nil)
	if err = f.Consume(ctx, EmailVerification, second, &f.owner, noAction); err != nil {
		t.Fatal(err)
	}
	f.deny(t, EmailVerification, second, nil)
	for range 2 {
		if err = f.Revoke(ctx, PasswordRecovery, f.owner.ID); err != nil {
			t.Fatal(err)
		}
	}
	f.deny(t, PasswordRecovery, recovery, nil)
	_, raw := otherToken.ForDelivery()
	if err = f.Consume(ctx, EmailVerification, raw, &other, noAction); err != nil {
		t.Fatal("another account affected")
	}
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 2)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE revoked_at IS NOT NULL", 2)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type LIKE '%_token_revoked'", 2)
}

func TestIntegrationEmailActionConcurrency(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	other, err := NewEmailActionService(f.store, f.clk)
	if err != nil {
		t.Fatal(err)
	}
	const n = 16
	issued := make(chan EmailActionToken, n)
	var wg sync.WaitGroup
	for i := range n {
		svc := []*EmailActionService{other, f.EmailActionService}[i%2]
		wg.Go(func() {
			v, err := svc.Issue(ctx, PasswordRecovery, f.owner)
			if err != nil {
				t.Error("concurrent issue failed")
				return
			}
			issued <- v
		})
	}
	wg.Wait()
	close(issued)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE revoked_at IS NOT NULL", n-1)
	var active []byte
	if err = f.store.db.QueryRow(ctx, "SELECT token_hash FROM email_action_tokens WHERE revoked_at IS NULL").Scan(&active); err != nil {
		t.Fatal("no outstanding token")
	}
	var raw string
	for delivery := range issued {
		_, value := delivery.ForDelivery()
		hash := sha256.Sum256([]byte(value))
		if bytes.Equal(hash[:], active) {
			raw = value
		} else {
			f.deny(t, PasswordRecovery, value, nil)
		}
	}
	var calls, success atomic.Int32
	for i := range n {
		svc := []*EmailActionService{other, f.EmailActionService}[i%2]
		wg.Go(func() {
			err := svc.Consume(ctx, PasswordRecovery, raw, nil, func(context.Context, pgx.Tx, User) error { calls.Add(1); return nil })
			if err == nil {
				success.Add(1)
			} else if !errors.Is(err, ErrInvalidEmailAction) {
				t.Error("unexpected race error")
			}
		})
	}
	wg.Wait()
	if calls.Load() != 1 || success.Load() != 1 {
		t.Fatal("redemption was not single-use")
	}
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='password_reset_token_consumed'", 1)
}

func TestIntegrationEmailActionResendRace(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	for range 5 {
		old := f.issue(t, EmailVerification)
		start := make(chan struct{})
		done := make(chan error, 1)
		go func() {
			<-start
			done <- f.Consume(ctx, EmailVerification, old, nil, noAction)
		}()
		close(start)
		replacement, err := f.Issue(ctx, EmailVerification, f.owner)
		prior := <-done
		if err != nil || (prior != nil && !errors.Is(prior, ErrInvalidEmailAction)) {
			t.Fatal("resend and consumption failed to serialise")
		}
		f.deny(t, EmailVerification, old, nil)
		_, raw := replacement.ForDelivery()
		if err = f.Consume(ctx, EmailVerification, raw, nil, noAction); err != nil {
			t.Fatal("stale consumption revoked the replacement")
		}
	}
}

func TestIntegrationEmailActionExpiresWhileWaiting(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	raw := f.issue(t, PasswordRecovery)
	tx, err := f.store.db.Begin(ctx)
	if err != nil {
		t.Fatal("begin lock holder")
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, "SELECT id FROM email_action_tokens FOR UPDATE"); err != nil {
		t.Fatal("lock token")
	}
	done := make(chan error, 1)
	go func() { done <- f.Consume(ctx, PasswordRecovery, raw, nil, noAction) }()
	deadline := time.Now().Add(4 * time.Second)
	for {
		var waiting bool
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted
			AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))`).Scan(&waiting)
		if err != nil || time.Now().After(deadline) {
			t.Fatal("consumer did not wait for token lock")
		}
		if waiting {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	f.clk.micros.Add(PasswordRecovery.lifetime().Microseconds())
	if tx.Commit(ctx) != nil {
		t.Fatal("release token lock")
	}
	if !errors.Is(<-done, ErrInvalidEmailAction) {
		t.Fatal("accepted token which expired during lock wait")
	}
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 0)
}

func TestIntegrationEmailActionRollback(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	raw := f.issue(t, PasswordRecovery)
	f.exec(t, "CREATE TABLE action_probe (owner_id uuid NOT NULL)")
	apply := func(ctx context.Context, tx pgx.Tx, owner User) error {
		_, err := tx.Exec(ctx, "INSERT INTO action_probe VALUES($1)", owner.ID)
		return err
	}
	err := f.Consume(ctx, PasswordRecovery, raw, nil, func(ctx context.Context, tx pgx.Tx, owner User) error {
		if err := apply(ctx, tx, owner); err != nil {
			return err
		}
		return errors.New(raw + owner.Email)
	})
	if !errors.Is(err, ErrStore) || err.Error() != ErrStore.Error() {
		t.Fatal("unsafe callback error")
	}
	f.count(t, "SELECT count(*) FROM action_probe", 0)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 0)
	f.exec(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT reject_event CHECK(event_type<>'password_reset_token_consumed')`)
	if err = f.Consume(ctx, PasswordRecovery, raw, nil, apply); !errors.Is(err, ErrStore) {
		t.Fatal("audit failure did not abort consumption")
	}
	f.count(t, "SELECT count(*) FROM action_probe", 0)
	f.exec(t, "ALTER TABLE security_audit_logs DROP CONSTRAINT reject_event")
	if err = f.Consume(ctx, PasswordRecovery, raw, nil, apply); err != nil {
		t.Fatal(err)
	}
	f.count(t, "SELECT count(*) FROM action_probe", 1)
	f.count(t, "SELECT count(*) FROM email_action_tokens WHERE used_at IS NOT NULL", 1)
}

func TestIntegrationEmailActionCommitFailure(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	old := f.issue(t, EmailVerification)
	f.exec(t, `CREATE FUNCTION reject_delivery() RETURNS trigger AS $$
 BEGIN RAISE EXCEPTION 'synthetic failure for %', NEW.target_email; END; $$ LANGUAGE plpgsql;
 CREATE CONSTRAINT TRIGGER reject_delivery AFTER INSERT ON email_action_tokens
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_delivery()`)
	if v, err := f.Issue(ctx, EmailVerification, f.owner); !errors.Is(err, ErrStore) || err.Error() != ErrStore.Error() || v != (EmailActionToken{}) {
		t.Fatal("failed commit exposed delivery or error")
	}
	f.count(t, "SELECT count(*) FROM security_audit_logs", 1)
	if err := f.Consume(ctx, EmailVerification, old, nil, noAction); err != nil {
		t.Fatal("superseded token lost after rollback")
	}
}

func TestIntegrationEmailActionRegistrationTx(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	digest, err := password.Hash(ctx, []byte(rand.Text()))
	if err != nil {
		t.Fatal(err)
	}
	reg := Registration{PrepareVerification: func(ctx context.Context, tx pgx.Tx, user User) error {
		if _, err := f.issueTx(ctx, tx, EmailVerification, user); err != nil {
			return err
		}
		return errors.New("abort registration")
	}}
	if _, err = f.store.createWithPassword(ctx, "new@example.org", "en", digest, reg.finish); !errors.Is(err, ErrStore) {
		t.Fatal("registration failure swallowed")
	}
	f.count(t, "SELECT count(*) FROM users", 1)
	f.count(t, "SELECT count(*) FROM email_action_tokens", 0)
	f.count(t, "SELECT count(*) FROM security_audit_logs", 0)
}

func TestIntegrationEmailActionDatabaseFailure(t *testing.T) {
	f := newActionFixture(t)
	ctx := t.Context()
	raw := f.issue(t, EmailVerification)
	f.store.db.Close()
	if v, err := f.Issue(ctx, EmailVerification, f.owner); !errors.Is(err, postgres.ErrUnavailable) || v != (EmailActionToken{}) {
		t.Fatal("issuance failed open")
	}
	if err := f.Consume(ctx, EmailVerification, raw, nil, noAction); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatal("consumption failed open")
	}
	if err := f.Revoke(ctx, EmailVerification, f.owner.ID); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatal("revocation failed open")
	}
}
