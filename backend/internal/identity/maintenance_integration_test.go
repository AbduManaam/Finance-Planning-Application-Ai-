package identity

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/postgres"
)

func newMaintenanceTestService(t *testing.T, now time.Time) (*MaintenanceService, *postgres.Pool, *bytes.Buffer) {
	t.Helper()
	pool := identityDatabase(t)
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	clk := &actionClock{}
	clk.micros.Store(now.UnixMicro())
	svc, err := NewMaintenanceService(pool, clk, logger)
	if err != nil {
		t.Fatal(err)
	}
	return svc, pool, &logs
}

func TestIntegrationMaintenanceAdvisoryLockContention(t *testing.T) {
	svc, pool, _ := newMaintenanceTestService(t, time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC))
	ctx := t.Context()

	conn, err := pool.Pool().Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()

	var locked bool
	if err = conn.QueryRow(ctx, `SELECT pg_try_advisory_lock(hashtext('payplan_job_test_lock'))`).Scan(&locked); err != nil || !locked {
		t.Fatalf("failed to acquire test advisory lock: locked=%v err=%v", locked, err)
	}

	called := false
	ran, err := svc.RunJob(ctx, "test_lock", func(context.Context) error {
		called = true
		return nil
	})
	if err != nil || ran || called {
		t.Fatalf("expected job skip while lock held: ran=%v called=%v err=%v", ran, called, err)
	}

	if _, err = conn.Exec(ctx, `SELECT pg_advisory_unlock(hashtext('payplan_job_test_lock'))`); err != nil {
		t.Fatal(err)
	}

	ran, err = svc.RunJob(ctx, "test_lock", func(context.Context) error {
		called = true
		return nil
	})
	if err != nil || !ran || !called {
		t.Fatalf("expected job execution after unlock: ran=%v called=%v err=%v", ran, called, err)
	}
}

func TestIntegrationMaintenanceAuditPartitions(t *testing.T) {
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc, pool, _ := newMaintenanceTestService(t, now)
	ctx := t.Context()

	// Create one expired partition (>365d old: 2025-10) and one retained partition (2026-10).
	for _, m := range []struct {
		name  string
		start string
		end   string
	}{
		{"security_audit_logs_2025_10", "2025-10-01T00:00:00Z", "2025-11-01T00:00:00Z"},
		{"security_audit_logs_2026_10", "2026-10-01T00:00:00Z", "2026-11-01T00:00:00Z"},
	} {
		stmt := fmt.Sprintf(`CREATE TABLE IF NOT EXISTS %s PARTITION OF security_audit_logs FOR VALUES FROM ('%s') TO ('%s')`, m.name, m.start, m.end)
		if _, err := pool.Pool().Exec(ctx, stmt); err != nil {
			t.Fatal(err)
		}
	}
	// Drop 2027_03 if migration pre-created it so EnsureAndDropAuditPartitions creates at least one.
	if _, err := pool.Pool().Exec(ctx, `DROP TABLE IF EXISTS security_audit_logs_2027_03`); err != nil {
		t.Fatal(err)
	}

	created, dropped, err := svc.EnsureAndDropAuditPartitions(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if created < 1 || dropped < 1 {
		t.Fatalf("expected created>=1 and dropped>=1, got created=%d dropped=%d", created, dropped)
	}

	// Idempotent re-run creates 0 and drops 0.
	created2, dropped2, err := svc.EnsureAndDropAuditPartitions(ctx)
	if err != nil || created2 != 0 || dropped2 != 0 {
		t.Fatalf("expected idempotent second run, got created=%d dropped=%d err=%v", created2, dropped2, err)
	}

	partExists := func(name string) bool {
		var ok bool
		if err := pool.Pool().QueryRow(ctx, `SELECT EXISTS (
  SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname=current_schema() AND c.relname=$1)`, name).Scan(&ok); err != nil {
			t.Fatal(err)
		}
		return ok
	}
	if partExists("security_audit_logs_2025_10") {
		t.Fatal("expired partition >365d was not dropped")
	}
	if !partExists("security_audit_logs_2026_10") || !partExists("security_audit_logs_2027_03") {
		t.Fatal("retained or future partition missing")
	}
}

func TestIntegrationMaintenanceExpiredCleanup(t *testing.T) {
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc, pool, _ := newMaintenanceTestService(t, now)
	svc.batchSize = 2
	ctx := t.Context()

	var userID string
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO users(email,email_verified,email_verified_at)
 VALUES('cleanup@example.org',true,$1) RETURNING id`, now.Add(-30*24*time.Hour)).Scan(&userID); err != nil {
		t.Fatal(err)
	}

	// Insert 3 expired tokens (>24h past expiry) + 1 active token.
	for i := range 3 {
		h := sha256.Sum256([]byte(fmt.Sprintf("expired-tok-%d", i)))
		if _, err := pool.Pool().Exec(ctx, `INSERT INTO email_action_tokens(user_id,purpose,token_hash,target_email,created_at,expires_at)
 VALUES($1,'email_verify',$2,'cleanup@example.org',$3,$4)`, userID, h[:], now.Add(-72*time.Hour), now.Add(-48*time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	activeHash := sha256.Sum256([]byte("active-tok"))
	if _, err := pool.Pool().Exec(ctx, `INSERT INTO email_action_tokens(user_id,purpose,token_hash,target_email,created_at,expires_at)
 VALUES($1,'email_verify',$2,'cleanup@example.org',$3,$4)`, userID, activeHash[:], now.Add(-1*time.Hour), now.Add(23*time.Hour)); err != nil {
		t.Fatal(err)
	}

	// Devices: 1 active, 1 inactive orphaned >7d.
	var activeDev, staleDev string
	fp1 := sha256.Sum256([]byte("dev1"))
	fp2 := sha256.Sum256([]byte("dev2"))
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO devices(user_id,device_fingerprint_hash,is_active,last_seen_at)
 VALUES($1,$2,true,$3) RETURNING id`, userID, fp1[:], now).Scan(&activeDev); err != nil {
		t.Fatal(err)
	}
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO devices(user_id,device_fingerprint_hash,is_active,last_seen_at,revoked_at)
 VALUES($1,$2,false,$3,$3) RETURNING id`, userID, fp2[:], now.Add(-10*24*time.Hour)).Scan(&staleDev); err != nil {
		t.Fatal(err)
	}

	// Sessions: 1 active, 1 recently revoked (<7d, replay grace), 1 expired (>24h), 1 old revoked (>7d).
	addSess := func(dev string, created, expires time.Time, revoked *time.Time, tag string) {
		var sid string
		var reason *string
		if revoked != nil {
			r := "logout"
			reason = &r
		}
		if err := pool.Pool().QueryRow(ctx, `INSERT INTO user_sessions(user_id,device_id,auth_method,created_at,expires_at,revoked_at,revoked_reason)
 VALUES($1,$2,'password',$3,$4,$5,$6) RETURNING id`, userID, dev, created, expires, revoked, reason).Scan(&sid); err != nil {
			t.Fatal(err)
		}
		rh := sha256.Sum256([]byte(tag))
		if _, err := pool.Pool().Exec(ctx, `INSERT INTO refresh_tokens(session_id,token_hash,created_at,expires_at)
 VALUES($1,$2,$3,$4)`, sid, rh[:], created, expires); err != nil {
			t.Fatal(err)
		}
	}
	recentRev := now.Add(-2 * 24 * time.Hour)
	oldRev := now.Add(-9 * 24 * time.Hour)
	addSess(activeDev, now.Add(-time.Hour), now.Add(10*24*time.Hour), nil, "active-s")
	addSess(activeDev, now.Add(-3*24*time.Hour), now.Add(10*24*time.Hour), &recentRev, "recent-rev-s")
	addSess(activeDev, now.Add(-20*24*time.Hour), now.Add(-6*24*time.Hour), nil, "expired-s")
	addSess(activeDev, now.Add(-15*24*time.Hour), now.Add(-2*24*time.Hour), &oldRev, "old-rev-s")

	tokDel, sessDel, devDel, err := svc.CleanupExpiredTokensAndSessions(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if tokDel != 3 || sessDel != 2 || devDel != 1 {
		t.Fatalf("unexpected cleanup counts: tokens=%d sessions=%d devices=%d", tokDel, sessDel, devDel)
	}

	var remTok, remSess, remRef, remDev int
	_ = pool.Pool().QueryRow(ctx, `SELECT count(*) FROM email_action_tokens WHERE user_id=$1`, userID).Scan(&remTok)
	_ = pool.Pool().QueryRow(ctx, `SELECT count(*) FROM user_sessions WHERE user_id=$1`, userID).Scan(&remSess)
	_ = pool.Pool().QueryRow(ctx, `SELECT count(*) FROM refresh_tokens`).Scan(&remRef)
	_ = pool.Pool().QueryRow(ctx, `SELECT count(*) FROM devices WHERE user_id=$1`, userID).Scan(&remDev)
	if remTok != 1 || remSess != 2 || remRef != 2 || remDev != 1 {
		t.Fatalf("unexpected remaining rows: tok=%d sess=%d ref=%d dev=%d", remTok, remSess, remRef, remDev)
	}
}

func TestIntegrationMaintenanceDPDPDeletionWorker(t *testing.T) {
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)
	svc, pool, logs := newMaintenanceTestService(t, now)
	ctx := t.Context()

	// 1. Properly erased tombstone user with queued deletion request.
	var delUser, delReq string
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO users(email,email_verified,status,deleted_at)
 VALUES(NULL,false,'deleted',$1) RETURNING id`, now.Add(-time.Hour)).Scan(&delUser); err != nil {
		t.Fatal(err)
	}
	h1 := sha256.Sum256([]byte(delUser))
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO deletion_requests(user_id,user_id_hash,source,status,requested_at,due_at)
 VALUES($1,$2,'in_app','queued',$3,$4) RETURNING id`, delUser, h1[:], now.Add(-time.Hour), now.Add(29*24*time.Hour)).Scan(&delReq); err != nil {
		t.Fatal(err)
	}

	// 2. Locked queued deletion request (FOR UPDATE SKIP LOCKED concurrency check).
	var lockedUser, lockedReq string
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO users(email,email_verified,status,deleted_at)
 VALUES(NULL,false,'deleted',$1) RETURNING id`, now.Add(-time.Minute)).Scan(&lockedUser); err != nil {
		t.Fatal(err)
	}
	h2 := sha256.Sum256([]byte(lockedUser))
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO deletion_requests(user_id,user_id_hash,source,status,requested_at,due_at)
 VALUES($1,$2,'in_app','queued',$3,$4) RETURNING id`, lockedUser, h2[:], now.Add(-time.Minute), now.Add(29*24*time.Hour)).Scan(&lockedReq); err != nil {
		t.Fatal(err)
	}

	// 3. Active non-erased user with queued request -> should fail with sanitised reason.
	var activeUser, failReq string
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO users(email,email_verified,email_verified_at)
 VALUES('active-bad@example.org',true,$1) RETURNING id`, now).Scan(&activeUser); err != nil {
		t.Fatal(err)
	}
	h3 := sha256.Sum256([]byte(activeUser))
	if err := pool.Pool().QueryRow(ctx, `INSERT INTO deletion_requests(user_id,user_id_hash,source,status,requested_at,due_at)
 VALUES($1,$2,'in_app','queued',$3,$4) RETURNING id`, activeUser, h3[:], now, now.Add(30*24*time.Hour)).Scan(&failReq); err != nil {
		t.Fatal(err)
	}

	// 4. Existing in_progress and completed rows must be skipped.
	h4 := sha256.Sum256([]byte(uuid.NewString()))
	if _, err := pool.Pool().Exec(ctx, `INSERT INTO deletion_requests(user_id,user_id_hash,source,status)
 VALUES(NULL,$1,'in_app','in_progress'),(NULL,$1,'in_app','completed')`, h4[:]); err != nil {
		t.Fatal(err)
	}

	// Hold row lock on lockedReq during first worker run.
	tx, err := pool.Pool().Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var got string
	if err = tx.QueryRow(ctx, `SELECT id FROM deletion_requests WHERE id=$1 FOR UPDATE`, lockedReq).Scan(&got); err != nil {
		t.Fatal(err)
	}

	completed, failed, err := svc.ProcessDeletionRequests(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if completed != 1 || failed != 1 {
		t.Fatalf("expected completed=1 failed=1 while one locked, got completed=%d failed=%d", completed, failed)
	}

	// Release lock and run again; lockedReq now completes.
	if err = tx.Rollback(ctx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
		t.Fatal(err)
	}
	// Mark active failReq completed first? No, failReq has status='failed' so it will retry and fail again (expected).
	completed2, failed2, err := svc.ProcessDeletionRequests(ctx)
	if err != nil || completed2 != 1 || failed2 != 1 {
		t.Fatalf("expected second pass completed=1 failed=1, got completed=%d failed=%d err=%v", completed2, failed2, err)
	}

	// Verify tombstone users were purged while deletion_requests kept user_id_hash with user_id=NULL.
	var userCount int
	if err = pool.Pool().QueryRow(ctx, `SELECT count(*) FROM users WHERE id IN ($1,$2)`, delUser, lockedUser).Scan(&userCount); err != nil || userCount != 0 {
		t.Fatalf("tombstone users not purged: count=%d err=%v", userCount, err)
	}
	var st string
	var uid *string
	var hashLen int
	if err = pool.Pool().QueryRow(ctx, `SELECT status,user_id,octet_length(user_id_hash) FROM deletion_requests WHERE id=$1`, delReq).Scan(&st, &uid, &hashLen); err != nil || st != "completed" || uid != nil || hashLen != 32 {
		t.Fatalf("unexpected deletion_requests state: status=%s uid=%v hashLen=%d err=%v", st, uid, hashLen, err)
	}

	var failReason string
	if err = pool.Pool().QueryRow(ctx, `SELECT status,failure_reason FROM deletion_requests WHERE id=$1`, failReq).Scan(&st, &failReason); err != nil || st != "failed" || failReason != "user_not_erased" {
		t.Fatalf("unexpected failure state: status=%s reason=%q err=%v", st, failReason, err)
	}

	for _, secret := range []string{"active-bad@example.org", delUser, lockedUser, activeUser} {
		if strings.Contains(logs.String(), secret) {
			t.Fatalf("PII leaked in maintenance logs: %s", secret)
		}
	}

	// Closed pool returns postgres.ErrUnavailable cleanly.
	pool.Close()
	if _, err = svc.RunAll(ctx); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatalf("expected ErrUnavailable on closed pool, got %v", err)
	}
}
