package identity

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/postgres"
)

const (
	defaultJobTimeout      = 30 * time.Second
	defaultCleanupBatch    = 500
	defaultCleanupMaxBatch = 20
	defaultDeletionBatch   = 50
	auditRetentionWindow   = 365 * 24 * time.Hour
	tokenRetentionGrace    = 24 * time.Hour
	sessionReplayGrace     = 7 * 24 * time.Hour
)

var auditPartitionPattern = regexp.MustCompile(`^security_audit_logs_(\d{4})_(\d{2})$`)

// MaintenanceReport summarises one maintenance cycle without PII.
type MaintenanceReport struct {
	PartitionsCreated int `json:"partitions_created"`
	PartitionsDropped int `json:"partitions_dropped"`
	TokensDeleted     int `json:"tokens_deleted"`
	SessionsDeleted   int `json:"sessions_deleted"`
	DevicesDeleted    int `json:"devices_deleted"`
	DeletionsDone     int `json:"deletions_completed"`
	DeletionsFailed   int `json:"deletions_failed"`
	SkippedJobs       int `json:"skipped_jobs"`
}

// MaintenanceService runs idempotent PostgreSQL maintenance jobs coordinated by
// session-scoped PostgreSQL advisory locks.
type MaintenanceService struct {
	db          *pgxpool.Pool
	clk         clock.Clock
	log         *slog.Logger
	batchSize   int
	deleteBatch int
}

// NewMaintenanceService constructs a maintenance runner for an open PostgreSQL pool.
func NewMaintenanceService(pool *postgres.Pool, clk clock.Clock, log *slog.Logger) (*MaintenanceService, error) {
	if pool == nil || pool.Pool() == nil {
		return nil, postgres.ErrUnavailable
	}
	if clk == nil {
		clk = clock.System{}
	}
	if log == nil {
		log = slog.New(slog.DiscardHandler)
	}
	return &MaintenanceService{
		db:          pool.Pool(),
		clk:         clk,
		log:         log,
		batchSize:   defaultCleanupBatch,
		deleteBatch: defaultDeletionBatch,
	}, nil
}

// RunAll executes all maintenance jobs once under individual advisory locks.
func (m *MaintenanceService) RunAll(ctx context.Context) (MaintenanceReport, error) {
	var rep MaintenanceReport
	ran, err := m.RunJob(ctx, "audit_partition_ensure_and_drop", func(jctx context.Context) error {
		created, dropped, e := m.EnsureAndDropAuditPartitions(jctx)
		rep.PartitionsCreated = created
		rep.PartitionsDropped = dropped
		return e
	})
	if err != nil {
		return rep, err
	}
	if !ran {
		rep.SkippedJobs++
	}

	ran, err = m.RunJob(ctx, "expired_tokens_and_sessions_cleanup", func(jctx context.Context) error {
		toks, sess, devs, e := m.CleanupExpiredTokensAndSessions(jctx)
		rep.TokensDeleted = toks
		rep.SessionsDeleted = sess
		rep.DevicesDeleted = devs
		return e
	})
	if err != nil {
		return rep, err
	}
	if !ran {
		rep.SkippedJobs++
	}

	ran, err = m.RunJob(ctx, "dpdp_deletion_worker", func(jctx context.Context) error {
		done, failed, e := m.ProcessDeletionRequests(jctx)
		rep.DeletionsDone = done
		rep.DeletionsFailed = failed
		return e
	})
	if err != nil {
		return rep, err
	}
	if !ran {
		rep.SkippedJobs++
	}
	return rep, nil
}

// RunJob acquires a PostgreSQL session advisory lock for job name, runs fn if
// acquired, and skips cleanly without error when another replica holds it.
func (m *MaintenanceService) RunJob(ctx context.Context, name string, fn func(context.Context) error) (bool, error) {
	if m == nil || m.db == nil {
		return false, postgres.ErrUnavailable
	}
	conn, err := m.db.Acquire(ctx)
	if err != nil {
		return false, storeError(err)
	}
	defer conn.Release()

	lockKey := "payplan_job_" + name
	var acquired bool
	if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock(hashtext($1))`, lockKey).Scan(&acquired); err != nil {
		return false, storeError(err)
	}
	if !acquired {
		m.log.InfoContext(ctx, "maintenance_job_skipped", "job", name, "reason", "lock_held")
		return false, nil
	}
	defer func() {
		unlockCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, uerr := conn.Exec(unlockCtx, `SELECT pg_advisory_unlock(hashtext($1))`, lockKey); uerr != nil {
			m.log.Warn("maintenance_unlock_failed", "job", name)
		}
	}()

	jobCtx := ctx
	var cancel context.CancelFunc
	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		jobCtx, cancel = context.WithTimeout(ctx, defaultJobTimeout)
		defer cancel()
	}

	start := m.clk.Now()
	err = fn(jobCtx)
	durMs := m.clk.Now().Sub(start).Milliseconds()
	if err != nil {
		m.log.ErrorContext(ctx, "maintenance_job_failed", "job", name, "duration_ms", durMs)
		return true, err
	}
	m.log.InfoContext(ctx, "maintenance_job_completed", "job", name, "duration_ms", durMs)
	return true, nil
}

// EnsureAndDropAuditPartitions creates monthly partitions for the current UTC
// month through +3 months and drops partitions strictly older than 365 days.
func (m *MaintenanceService) EnsureAndDropAuditPartitions(ctx context.Context) (created, dropped int, err error) {
	now := m.clk.Now().UTC()
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)

	for i := range 4 {
		if err := ctx.Err(); err != nil {
			return created, dropped, err
		}
		pStart := monthStart.AddDate(0, i, 0)
		pEnd := monthStart.AddDate(0, i+1, 0)
		partName := fmt.Sprintf("security_audit_logs_%04d_%02d", pStart.Year(), pStart.Month())

		var exists bool
		if err := m.db.QueryRow(ctx, `SELECT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = current_schema() AND c.relname = $1
)`, partName).Scan(&exists); err != nil {
			return created, dropped, storeError(err)
		}

		stmt := fmt.Sprintf(
			`CREATE TABLE IF NOT EXISTS "%s" PARTITION OF security_audit_logs FOR VALUES FROM ('%s') TO ('%s')`,
			partName,
			pStart.Format(time.RFC3339),
			pEnd.Format(time.RFC3339),
		)
		if _, err := m.db.Exec(ctx, stmt); err != nil {
			return created, dropped, storeError(err)
		}
		if !exists {
			created++
		}
	}

	rows, err := m.db.Query(ctx, `SELECT c.relname
  FROM pg_inherits i
  JOIN pg_class c ON c.oid = i.inhrelid
  JOIN pg_class p ON p.oid = i.inhparent
  JOIN pg_namespace n ON n.oid = p.relnamespace
  WHERE n.nspname = current_schema() AND p.relname = 'security_audit_logs'`)
	if err != nil {
		return created, dropped, storeError(err)
	}
	parts, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return created, dropped, storeError(err)
	}

	cutoff := now.Add(-auditRetentionWindow)
	for _, partName := range parts {
		if err := ctx.Err(); err != nil {
			return created, dropped, err
		}
		matches := auditPartitionPattern.FindStringSubmatch(partName)
		if len(matches) != 3 {
			continue
		}
		yr, _ := strconv.Atoi(matches[1])
		mo, _ := strconv.Atoi(matches[2])
		if mo < 1 || mo > 12 {
			continue
		}
		partEnd := time.Date(yr, time.Month(mo), 1, 0, 0, 0, 0, time.UTC).AddDate(0, 1, 0)
		if !partEnd.After(cutoff) {
			stmt := fmt.Sprintf(`DROP TABLE IF EXISTS "%s"`, partName)
			if _, err := m.db.Exec(ctx, stmt); err != nil {
				return created, dropped, storeError(err)
			}
			dropped++
		}
	}
	return created, dropped, nil
}

// CleanupExpiredTokensAndSessions removes expired/revoked tokens, expired or
// long-revoked sessions (cascading refresh_tokens), and orphaned inactive devices
// in bounded batches without disturbing active grants or recent replay lineage.
func (m *MaintenanceService) CleanupExpiredTokensAndSessions(ctx context.Context) (tokensDeleted, sessionsDeleted, devicesDeleted int, err error) {
	now := m.clk.Now().UTC()
	tokenCutoff := now.Add(-tokenRetentionGrace)
	sessionRevokedCutoff := now.Add(-sessionReplayGrace)

	tokensDeleted, err = m.deleteInBatches(ctx, `WITH target AS (
  SELECT ctid FROM email_action_tokens
  WHERE expires_at < $1
     OR (used_at IS NOT NULL AND used_at < $1)
     OR (revoked_at IS NOT NULL AND revoked_at < $1)
  LIMIT $2
)
DELETE FROM email_action_tokens t USING target WHERE t.ctid = target.ctid`, tokenCutoff)
	if err != nil {
		return tokensDeleted, sessionsDeleted, devicesDeleted, err
	}

	sessionsDeleted, err = m.deleteInBatches(ctx, `WITH target AS (
  SELECT ctid FROM user_sessions
  WHERE expires_at < $1
     OR (revoked_at IS NOT NULL AND revoked_at < $2)
  LIMIT $3
)
DELETE FROM user_sessions s USING target WHERE s.ctid = target.ctid`, tokenCutoff, sessionRevokedCutoff)
	if err != nil {
		return tokensDeleted, sessionsDeleted, devicesDeleted, err
	}

	devicesDeleted, err = m.deleteInBatches(ctx, `WITH target AS (
  SELECT ctid FROM devices d
  WHERE (NOT d.is_active OR d.revoked_at IS NOT NULL)
    AND d.last_seen_at < $1
    AND NOT EXISTS (SELECT 1 FROM user_sessions s WHERE s.device_id = d.id)
  LIMIT $2
)
DELETE FROM devices d USING target WHERE d.ctid = target.ctid`, sessionRevokedCutoff)
	return tokensDeleted, sessionsDeleted, devicesDeleted, err
}

func (m *MaintenanceService) deleteInBatches(ctx context.Context, query string, args ...any) (int, error) {
	total := 0
	batchArgs := append(append([]any{}, args...), m.batchSize)
	for range defaultCleanupMaxBatch {
		if err := ctx.Err(); err != nil {
			return total, err
		}
		tag, err := m.db.Exec(ctx, query, batchArgs...)
		if err != nil {
			return total, storeError(err)
		}
		n := int(tag.RowsAffected())
		total += n
		if n < m.batchSize {
			break
		}
	}
	return total, nil
}

// ProcessDeletionRequests advances queued/failed deletion_requests using
// FOR UPDATE SKIP LOCKED, verifies credential/PII erasure, purges the tombstone
// users row (leaving user_id = NULL and user_id_hash intact), and marks completed.
func (m *MaintenanceService) ProcessDeletionRequests(ctx context.Context) (completed, failed int, err error) {
	attempted := make([]string, 0, m.deleteBatch)
	for range m.deleteBatch {
		if err := ctx.Err(); err != nil {
			return completed, failed, err
		}
		reqID, userID, found, claimErr := m.claimDeletionRequest(ctx, attempted)
		if claimErr != nil {
			return completed, failed, claimErr
		}
		if !found {
			break
		}
		attempted = append(attempted, reqID)
		if purgeErr := m.executeDeletionRequest(ctx, reqID, userID); purgeErr != nil {
			failed++
			reason := sanitizeDeletionFailure(purgeErr)
			if markErr := m.markDeletionFailed(ctx, reqID, reason); markErr != nil {
				return completed, failed, markErr
			}
			continue
		}
		completed++
	}
	return completed, failed, nil
}

func (m *MaintenanceService) claimDeletionRequest(ctx context.Context, attempted []string) (reqID string, userID *string, found bool, err error) {
	err = pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT id, user_id FROM deletion_requests
  WHERE status IN ('queued', 'failed')
    AND NOT (id = ANY($1::uuid[]))
  ORDER BY requested_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1`, attempted).Scan(&reqID, &userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		found = true
		_, err = tx.Exec(ctx, `UPDATE deletion_requests SET status='in_progress', failure_reason=NULL WHERE id=$1`, reqID)
		return err
	})
	if err != nil {
		return "", nil, false, storeError(err)
	}
	return reqID, userID, found, nil
}

var errUserNotErased = errors.New("user_not_erased")

func (m *MaintenanceService) executeDeletionRequest(ctx context.Context, reqID string, userID *string) error {
	now := m.clk.Now().UTC()
	return pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
		if userID != nil {
			var erased bool
			err := tx.QueryRow(ctx, `SELECT status='deleted' AND deleted_at IS NOT NULL AND email IS NULL
  FROM users WHERE id=$1 FOR UPDATE`, *userID).Scan(&erased)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if err == nil {
				if !erased {
					return errUserNotErased
				}
				for _, stmt := range []string{
					`DELETE FROM user_credentials WHERE user_id=$1`,
					`DELETE FROM oauth_identities WHERE user_id=$1`,
					`DELETE FROM email_action_tokens WHERE user_id=$1`,
					`DELETE FROM devices WHERE user_id=$1`,
					`DELETE FROM users WHERE id=$1 AND status='deleted' AND deleted_at IS NOT NULL`,
				} {
					if _, err = tx.Exec(ctx, stmt, *userID); err != nil {
						return err
					}
				}
			}
		}

		if _, err := tx.Exec(ctx, `UPDATE deletion_requests
  SET status='completed', completed_at=$2, failure_reason=NULL
  WHERE id=$1`, reqID, now); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO security_audit_logs
  (actor_type,event_type,outcome) VALUES ('system','account_deletion_completed','success')`)
		return err
	})
}

func (m *MaintenanceService) markDeletionFailed(ctx context.Context, reqID, reason string) error {
	_, err := m.db.Exec(ctx, `UPDATE deletion_requests SET status='failed', failure_reason=$2 WHERE id=$1`, reqID, reason)
	if err != nil {
		return storeError(err)
	}
	return nil
}

func sanitizeDeletionFailure(err error) string {
	switch {
	case errors.Is(err, errUserNotErased):
		return "user_not_erased"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(err, context.Canceled):
		return "canceled"
	default:
		return "database_error"
	}
}
