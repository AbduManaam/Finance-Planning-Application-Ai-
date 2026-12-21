package main

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/tokens"
)

func (f *sessionFixture) rejectCreation(t *testing.T, id identity.AuthenticatedIdentity, device string, want error) {
	t.Helper()
	pair, err := f.service.Create(t.Context(), id, device)
	if !errors.Is(err, want) || pair != (identity.SessionTokens{}) {
		t.Fatal("unexpected session issuance result")
	}
}

func TestIntegrationSessionInvalidRelationships(t *testing.T) {
	f := sessionSetup(t)
	first := f.create(t, f.install)
	second := f.create(t, f.install)
	if first.DeviceID != second.DeviceID || first.SessionID == second.SessionID {
		t.Fatal("incorrect device upsert")
	}
	f.rejectCreation(t, f.id, "malformed", identity.ErrInvalidCredentials)
	f.rejectCreation(t, identity.AuthenticatedIdentity{UserID: f.id.UserID, PasswordUpdatedAt: f.id.PasswordUpdatedAt}, f.install, identity.ErrInvalidCredentials)
	for _, input := range []string{"invalid", strings.Repeat("A", 43), first.Access.Raw()} {
		f.deny(t, input, f.install, identity.ErrInvalidRefresh)
	}
	f.deny(t, first.RefreshToken(), uuid.NewString(), identity.ErrInvalidRefresh)
	f.deny(t, first.RefreshToken(), "", identity.ErrInvalidRefresh)
	f.exec(t, `UPDATE user_sessions SET revoked_at=now(),revoked_reason='logout' WHERE id=$1`, first.SessionID)
	f.deny(t, first.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.exec(t, `UPDATE devices SET is_active=false WHERE id=$1`, first.DeviceID)
	f.deny(t, second.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.rejectCreation(t, f.id, f.install, identity.ErrInvalidCredentials)
	f.exec(t, `UPDATE devices SET is_active=true,revoked_at=now() WHERE id=$1`, first.DeviceID)
	f.deny(t, second.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.rejectCreation(t, f.id, f.install, identity.ErrInvalidCredentials)
	// The two independent FKs alone cannot prove that device and session share an owner.
	other := uuid.NewString()
	f.exec(t, `INSERT INTO users(id,email,email_verified,email_verified_at) VALUES ($1,'other@example.org',true,now())`, other)
	f.exec(t, `INSERT INTO user_credentials(user_id,password_hash,password_updated_at)
  SELECT $1,password_hash,password_updated_at FROM user_credentials WHERE user_id=$2`, other, f.id.UserID)
	forged := f.id
	forged.UserID = other
	f.rejectCreation(t, forged, f.install, identity.ErrInvalidCredentials)
	f.exec(t, `UPDATE devices SET user_id=$1,revoked_at=NULL WHERE id=$2`, other, first.DeviceID)
	f.deny(t, second.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	f.check(t, `SELECT count(*)=2 AND count(rotated_at)=0 FROM refresh_tokens`)
}

func TestIntegrationSessionEligibility(t *testing.T) {
	f := sessionSetup(t)
	pair := f.create(t, f.install)
	f.exec(t, `UPDATE refresh_tokens SET expires_at=created_at+interval '1 minute'`)
	f.clk.instant = f.clk.instant.Add(time.Minute)
	f.deny(t, pair.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	pair = f.create(t, f.install)
	for _, change := range []string{
		`UPDATE users SET email_verified=false,email_verified_at=NULL`,
		`UPDATE users SET email_verified=true,email_verified_at=now(),status='deleted',deleted_at=now()`,
		`UPDATE users SET status='active',deleted_at=NULL,blocked_at=now()`,
		`UPDATE users SET blocked_at=NULL; DELETE FROM user_credentials`,
	} {
		f.exec(t, change)
		f.rejectCreation(t, f.id, f.install, identity.ErrInvalidCredentials)
		f.deny(t, pair.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	}
}

func TestIntegrationSessionRollback(t *testing.T) {
	f := sessionSetup(t)
	ctx := t.Context()
	f.exec(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT no_creation CHECK(event_type<>'session_created')`)
	f.rejectCreation(t, f.id, f.install, identity.ErrStore)
	f.check(t, `SELECT NOT EXISTS(SELECT FROM devices) AND NOT EXISTS(SELECT FROM user_sessions) AND NOT EXISTS(SELECT FROM refresh_tokens)`)
	f.exec(t, `ALTER TABLE security_audit_logs DROP CONSTRAINT no_creation`)
	original := f.create(t, f.install)
	f.clk.instant = f.clk.Now().Add(time.Minute)
	// Force JWT issuance to fail after the rotation write, using the real signer.
	late := &sessionClock{original.ExpiresAt}
	signer, err := tokens.Load(f.cfg.Env, late)
	if err != nil {
		t.Fatal(err)
	}
	failed, err := identity.NewSessionService(f.registration(t).Store, signer, f.clk, f.client, f.log, f.cfg.Env)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := failed.Rotate(ctx, original.RefreshToken(), f.install); !errors.Is(err, identity.ErrStore) || got != (identity.SessionTokens{}) {
		t.Fatal("signing failure did not roll back")
	}
	f.check(t, `SELECT count(*)=1 AND count(rotated_at)=0 FROM refresh_tokens`)
	f.exec(t, `ALTER TABLE refresh_tokens ADD CONSTRAINT no_child CHECK (parent_id IS NULL)`)
	f.deny(t, original.RefreshToken(), f.install, identity.ErrStore)
	f.check(t, `SELECT last_refreshed_at=created_at FROM user_sessions`)
	f.exec(t, `ALTER TABLE refresh_tokens DROP CONSTRAINT no_child`)
	next, err := f.service.Rotate(ctx, original.RefreshToken(), f.install)
	if err != nil {
		t.Fatal("original token was consumed by failed rotation")
	}
	f.exec(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT no_reuse CHECK(event_type<>'refresh_reuse_detected')`)
	f.deny(t, original.RefreshToken(), f.install, identity.ErrStore)
	f.check(t, `SELECT revoked_at IS NULL FROM user_sessions`)
	f.exec(t, `ALTER TABLE security_audit_logs DROP CONSTRAINT no_reuse`)
	// Even the final fractional second remains subject to replay detection.
	f.clk.instant = original.ExpiresAt.Add(-time.Microsecond)
	f.deny(t, original.RefreshToken(), uuid.NewString(), identity.ErrRefreshReuse)
	f.deny(t, next.RefreshToken(), f.install, identity.ErrInvalidRefresh)
}

func TestIntegrationSessionOutages(t *testing.T) {
	f := sessionSetup(t)
	original := f.create(t, f.install)
	if err := f.client.Close(); err != nil {
		t.Fatal(err)
	}
	next, err := f.service.Rotate(t.Context(), original.RefreshToken(), f.install)
	if err != nil {
		t.Fatal("authoritative rotation failed without hint cache")
	}
	f.deny(t, original.RefreshToken(), f.install, identity.ErrRefreshReuse)
	f.check(t, `SELECT revoked_reason='reuse_detected' FROM user_sessions`)
	f.deny(t, next.RefreshToken(), f.install, identity.ErrInvalidRefresh)
	if !strings.Contains(f.logs.String(), "session revocation hint unavailable") ||
		strings.Contains(f.logs.String(), original.RefreshToken()) || strings.Contains(f.logs.String(), original.SessionID) {
		t.Fatal("unexpected outage log")
	}
	f.pool.Close()
	f.deny(t, next.RefreshToken(), f.install, postgres.ErrUnavailable)
	f.rejectCreation(t, f.id, f.install, postgres.ErrUnavailable)
}
