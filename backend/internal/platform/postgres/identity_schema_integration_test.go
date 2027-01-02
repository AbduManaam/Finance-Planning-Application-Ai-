package postgres_test

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/migrations"
)

var idSchemaSeq atomic.Int64

func requirePGCode(t *testing.T, err error, wantCode string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected PostgreSQL error SQLSTATE %s, got nil", wantCode)
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Fatalf("expected *pgconn.PgError (%s), got %T: %v", wantCode, err, err)
	}
	if pgErr.Code != wantCode {
		t.Fatalf("PostgreSQL SQLSTATE = %s (%s), want %s (detail: %s)", pgErr.Code, pgErr.Message, wantCode, pgErr.Detail)
	}
}

func sha256Bytes(s string) []byte {
	h := sha256.Sum256([]byte(s))
	return h[:]
}

func openMigratedIdentitySchema(t *testing.T) (*postgres.Pool, string) {
	t.Helper()
	baseDSN := strings.TrimSpace(os.Getenv("PAYPLAN_TEST_DATABASE_URL"))
	if baseDSN == "" {
		t.Skip("PAYPLAN_TEST_DATABASE_URL not set; skipping live PostgreSQL identity schema tests")
	}

	adminPool, err := postgres.Open(context.Background(), config.PostgresConfig{
		URL:            baseDSN,
		MaxConns:       2,
		ConnectTimeout: 5 * time.Second,
	}, false)
	if err != nil {
		t.Fatalf("open admin pool: %v", err)
	}

	schemaName := fmt.Sprintf("id_schema_%d_%d", time.Now().UnixNano(), idSchemaSeq.Add(1))
	if _, err := adminPool.Pool().Exec(context.Background(), `CREATE SCHEMA `+schemaName); err != nil {
		adminPool.Close()
		t.Fatalf("create isolated schema %s: %v", schemaName, err)
	}

	u, err := url.Parse(baseDSN)
	if err != nil {
		adminPool.Close()
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schemaName)
	u.RawQuery = q.Encode()

	pool, err := postgres.Open(context.Background(), config.PostgresConfig{
		URL:               u.String(),
		MaxConns:          8,
		MinConns:          1,
		ConnMaxLifetime:   5 * time.Minute,
		ConnMaxIdleTime:   time.Minute,
		HealthCheckPeriod: 15 * time.Second,
		ConnectTimeout:    5 * time.Second,
	}, false)
	if err != nil {
		_, _ = adminPool.Pool().Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		adminPool.Close()
		t.Fatalf("open schema pool: %v", err)
	}

	t.Cleanup(func() {
		pool.Close()
		_, _ = adminPool.Pool().Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		adminPool.Close()
	})

	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatalf("NewMigrator: %v", err)
	}
	res, err := mig.Up(context.Background())
	if err != nil {
		t.Fatalf("initial Up failed: %v", err)
	}
	if len(res.Applied) != 4 || res.Applied[3].Version != 4 || res.Applied[2].Version != 3 || res.Applied[0].Version != 1 || res.Applied[1].Version != 2 {
		t.Fatalf("unexpected initial Up result: %+v", res)
	}
	return pool, schemaName
}

func TestIntegrationIdentitySchemaFreshRepeatedAndMetadata(t *testing.T) {
	pool, schemaName := openMigratedIdentitySchema(t)
	ctx := context.Background()

	// Repeated migration execution must skip all applied migrations cleanly.
	mig, err := postgres.NewMigrator(pool, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	res2, err := mig.Up(ctx)
	if err != nil {
		t.Fatalf("repeated Up failed: %v", err)
	}
	if len(res2.Applied) != 0 || res2.Skipped != 4 {
		t.Fatalf("expected 0 applied / 4 skipped on repeat, got %+v", res2)
	}
	if err := mig.VerifyReady(ctx); err != nil {
		t.Fatalf("VerifyReady failed: %v", err)
	}

	// Verify identity and admin tables + schema_migrations exist in the isolated schema.
	expectedTables := []string{
		"schema_migrations",
		"admin_accounts", "admin_sessions", "admin_audit", "support_tickets", "admin_content",
		"users",
		"user_credentials",
		"oauth_identities",
		"email_action_tokens",
		"devices",
		"user_sessions",
		"refresh_tokens",
		"deletion_requests",
		"security_audit_logs",
	}
	for _, tbl := range expectedTables {
		var exists bool
		if err := pool.Pool().QueryRow(ctx,
			`SELECT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2)`,
			schemaName, tbl,
		).Scan(&exists); err != nil {
			t.Fatal(err)
		}
		if !exists {
			t.Fatalf("expected table %s in schema %s", tbl, schemaName)
		}
	}

	// Verify monthly partitions for security_audit_logs (current month + 3 months = 4 partitions).
	var partCount int
	if err := pool.Pool().QueryRow(ctx,
		`SELECT count(*) FROM pg_inherits i
		 JOIN pg_class p ON p.oid = i.inhparent
		 JOIN pg_namespace n ON n.oid = p.relnamespace
		 WHERE n.nspname = $1 AND p.relname = 'security_audit_logs'`,
		schemaName,
	).Scan(&partCount); err != nil {
		t.Fatal(err)
	}
	if partCount != 4 {
		t.Fatalf("security_audit_logs partition count = %d, want 4", partCount)
	}

	// Verify key indexes exist.
	expectedIndexes := []string{
		"uq_users_active_email",
		"uq_oauth_provider_subject",
		"uq_oauth_user_provider",
		"uq_email_action_tokens_hash",
		"ix_email_action_tokens_active_user_purpose",
		"uq_devices_user_fingerprint",
		"ix_user_sessions_user_active",
		"uq_refresh_tokens_hash",
		"ix_refresh_tokens_session_id",
		"ix_deletion_requests_pending",
	}
	for _, ix := range expectedIndexes {
		var exists bool
		if err := pool.Pool().QueryRow(ctx,
			`SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = $1 AND indexname = $2)`,
			schemaName, ix,
		).Scan(&exists); err != nil {
			t.Fatal(err)
		}
		if !exists {
			t.Fatalf("expected index %s in schema %s", ix, schemaName)
		}
	}
}

func TestIntegrationIdentityConstraintsAndUniqueness(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()
	db := pool.Pool()

	// Reject uppercase / invalid email, bad status, bad locale, missing verified timestamp.
	badUserSQLs := []string{
		`INSERT INTO users (email) VALUES ('Upper@Example.com')`,
		`INSERT INTO users (email) VALUES ('notanemail')`,
		`INSERT INTO users (email, status) VALUES ('a@example.com', 'pending')`,
		`INSERT INTO users (email, preferred_locale) VALUES ('a@example.com', 'fr')`,
		`INSERT INTO users (email, email_verified) VALUES ('a@example.com', TRUE)`,
		`INSERT INTO users (email, status) VALUES (NULL, 'active')`,
	}
	for _, q := range badUserSQLs {
		_, err := db.Exec(ctx, q)
		requirePGCode(t, err, "23514")
	}

	// Create valid user and test duplicate active email rejection.
	var user1 string
	if err := db.QueryRow(ctx, `INSERT INTO users (email) VALUES ('alice@example.com') RETURNING id`).Scan(&user1); err != nil {
		t.Fatal(err)
	}
	_, dupErr := db.Exec(ctx, `INSERT INTO users (email) VALUES ('alice@example.com')`)
	requirePGCode(t, dupErr, "23505")

	// Reject non-Argon2id password hashes and missing FK user.
	_, badHashErr := db.Exec(ctx, `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, '$2a$10$bcrypt')`, user1)
	requirePGCode(t, badHashErr, "23514")
	_, fkCredErr := db.Exec(ctx, `INSERT INTO user_credentials (user_id, password_hash) VALUES ('00000000-0000-0000-0000-000000000099', '$argon2id$v=19$m=65536,t=3,p=2$salt$hash')`)
	requirePGCode(t, fkCredErr, "23503")

	// Email action token constraints: 32-byte hash, purpose, mutually exclusive used_at/revoked_at.
	_, shortTokErr := db.Exec(ctx, `INSERT INTO email_action_tokens (user_id, purpose, token_hash, target_email, expires_at) VALUES ($1, 'email_verify', $2, 'alice@example.com', now() + INTERVAL '24 hours')`,
		user1, []byte("short"))
	requirePGCode(t, shortTokErr, "23514")

	_, badPurposeErr := db.Exec(ctx, `INSERT INTO email_action_tokens (user_id, purpose, token_hash, target_email, expires_at) VALUES ($1, 'magic_login', $2, 'alice@example.com', now() + INTERVAL '1 hour')`,
		user1, sha256Bytes("tok1"))
	requirePGCode(t, badPurposeErr, "23514")

	_, bothStateErr := db.Exec(ctx, `INSERT INTO email_action_tokens (user_id, purpose, token_hash, target_email, expires_at, used_at, revoked_at) VALUES ($1, 'password_reset', $2, 'alice@example.com', now() + INTERVAL '20 minutes', now(), now())`,
		user1, sha256Bytes("tok2"))
	requirePGCode(t, bothStateErr, "23514")
}

func TestIntegrationGoogleIsolationAndDuplicateOAuthRejection(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()
	db := pool.Pool()

	// Create Google-only user with NO row in user_credentials.
	var googleUserID string
	if err := db.QueryRow(ctx,
		`INSERT INTO users (email, email_verified, email_verified_at) VALUES ('guser@gmail.com', TRUE, now()) RETURNING id`,
	).Scan(&googleUserID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx,
		`INSERT INTO oauth_identities (user_id, provider, provider_subject, provider_email, provider_email_verified) VALUES ($1, 'google', 'google-sub-12345', 'guser@gmail.com', TRUE)`,
		googleUserID,
	); err != nil {
		t.Fatal(err)
	}

	var credCount int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM user_credentials WHERE user_id = $1`, googleUserID).Scan(&credCount); err != nil {
		t.Fatal(err)
	}
	if credCount != 0 {
		t.Fatalf("expected 0 user_credentials rows for Google-only account, got %d", credCount)
	}

	// Second user attempting to link the same Google sub must fail (uq_oauth_provider_subject).
	var user2 string
	if err := db.QueryRow(ctx, `INSERT INTO users (email) VALUES ('other@example.com') RETURNING id`).Scan(&user2); err != nil {
		t.Fatal(err)
	}
	_, dupSubErr := db.Exec(ctx,
		`INSERT INTO oauth_identities (user_id, provider, provider_subject) VALUES ($1, 'google', 'google-sub-12345')`,
		user2,
	)
	requirePGCode(t, dupSubErr, "23505")

	// Same user attempting to link a second Google identity must fail (uq_oauth_user_provider).
	_, secondGoogleErr := db.Exec(ctx,
		`INSERT INTO oauth_identities (user_id, provider, provider_subject) VALUES ($1, 'google', 'google-sub-99999')`,
		googleUserID,
	)
	requirePGCode(t, secondGoogleErr, "23505")
}

func TestIntegrationMultiDeviceSessionsAndImmutableExpiryAndRefreshLineage(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()
	db := pool.Pool()

	var userID, dev1, dev2 string
	if err := db.QueryRow(ctx, `INSERT INTO users (email, email_verified, email_verified_at) VALUES ('multi@example.com', TRUE, now()) RETURNING id`).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO devices (user_id, device_fingerprint_hash, app_version) VALUES ($1, $2, '0.5.0') RETURNING id`, userID, sha256Bytes("dev1")).Scan(&dev1); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO devices (user_id, device_fingerprint_hash, app_version) VALUES ($1, $2, '0.5.1') RETURNING id`, userID, sha256Bytes("dev2")).Scan(&dev2); err != nil {
		t.Fatal(err)
	}

	// Independent concurrent sessions on two devices.
	var sess1, sess2 string
	var sess1Exp time.Time
	if err := db.QueryRow(ctx, `INSERT INTO user_sessions (user_id, device_id, auth_method) VALUES ($1, $2, 'password') RETURNING id, expires_at`, userID, dev1).Scan(&sess1, &sess1Exp); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO user_sessions (user_id, device_id, auth_method) VALUES ($1, $2, 'google') RETURNING id`, userID, dev2).Scan(&sess2); err != nil {
		t.Fatal(err)
	}

	var activeCount int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, userID).Scan(&activeCount); err != nil {
		t.Fatal(err)
	}
	if activeCount != 2 {
		t.Fatalf("expected 2 concurrent active sessions, got %d", activeCount)
	}

	// Reject session exceeding 15-day maximum lifetime on INSERT.
	_, overMaxErr := db.Exec(ctx,
		`INSERT INTO user_sessions (user_id, device_id, auth_method, expires_at) VALUES ($1, $2, 'password', now() + INTERVAL '16 days')`,
		userID, dev1,
	)
	requirePGCode(t, overMaxErr, "23514")

	// Reject extending user_sessions.expires_at on UPDATE via trigger.
	_, extendErr := db.Exec(ctx, `UPDATE user_sessions SET expires_at = expires_at + INTERVAL '1 day' WHERE id = $1`, sess1)
	requirePGCode(t, extendErr, "23514")

	// Reject refresh token outliving parent user_sessions.expires_at.
	_, tokOverSessErr := db.Exec(ctx,
		`INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
		sess1, sha256Bytes("rt_over"), sess1Exp.Add(time.Minute),
	)
	requirePGCode(t, tokOverSessErr, "23514")

	// Refresh-token lineage, uniqueness, and cross-session parent rejection.
	var rt1, rt2 string
	if err := db.QueryRow(ctx,
		`INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id`,
		sess1, sha256Bytes("rt_1"), sess1Exp,
	).Scan(&rt1); err != nil {
		t.Fatal(err)
	}
	// Duplicate token_hash rejected.
	_, dupTokErr := db.Exec(ctx, `INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, $3)`, sess1, sha256Bytes("rt_1"), sess1Exp)
	requirePGCode(t, dupTokErr, "23505")

	// Rotate rt1 -> rt2 in same session.
	if err := db.QueryRow(ctx,
		`INSERT INTO refresh_tokens (session_id, parent_id, token_hash, expires_at) VALUES ($1, $2, $3, $4) RETURNING id`,
		sess1, rt1, sha256Bytes("rt_2"), sess1Exp,
	).Scan(&rt2); err != nil {
		t.Fatal(err)
	}
	// Cross-session parent_id rejected.
	_, crossSessErr := db.Exec(ctx,
		`INSERT INTO refresh_tokens (session_id, parent_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)`,
		sess2, rt1, sha256Bytes("rt_cross"), sess1Exp,
	)
	requirePGCode(t, crossSessErr, "23514")
}

func TestIntegrationAccountDeletionRelationships(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()
	db := pool.Pool()

	var userID, devID, sessID, delReqID string
	if err := db.QueryRow(ctx, `INSERT INTO users (email, email_verified, email_verified_at) VALUES ('erase@example.com', TRUE, now()) RETURNING id`).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, '$argon2id$v=19$m=65536,t=3,p=2$salt$hash')`, userID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO devices (user_id, device_fingerprint_hash) VALUES ($1, $2) RETURNING id`, userID, sha256Bytes("erase_dev")).Scan(&devID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO user_sessions (user_id, device_id, auth_method) VALUES ($1, $2, 'password') RETURNING id`, userID, devID).Scan(&sessID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, now() + INTERVAL '1 day')`, sessID, sha256Bytes("erase_rt")); err != nil {
		t.Fatal(err)
	}

	// Synchronous account wipe inside TX, freeing email for immediate re-registration.
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `UPDATE users SET email = NULL, email_verified = FALSE, email_verified_at = NULL, status = 'deleted', deleted_at = now() WHERE id = $1`, userID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM user_credentials WHERE user_id = $1`, userID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM devices WHERE user_id = $1`, userID); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO deletion_requests (user_id, user_id_hash, source) VALUES ($1, $2, 'in_app') RETURNING id`, userID, sha256Bytes(userID)).Scan(&delReqID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO security_audit_logs (actor_type, actor_id, target_user_id, event_type, outcome) VALUES ('user', $1, $1, 'account_deletion_requested', 'success')`, userID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	// Cascaded session + refresh tokens must be gone, while erased email can re-register.
	var rtLeft int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM refresh_tokens WHERE session_id = $1`, sessID).Scan(&rtLeft); err != nil {
		t.Fatal(err)
	}
	if rtLeft != 0 {
		t.Fatalf("expected 0 refresh tokens after device delete cascade, got %d", rtLeft)
	}
	var newUserID string
	if err := db.QueryRow(ctx, `INSERT INTO users (email) VALUES ('erase@example.com') RETURNING id`).Scan(&newUserID); err != nil {
		t.Fatalf("re-registration with freed email failed: %v", err)
	}

	// Final purge of old deleted user row must preserve deletion_requests with user_id = NULL (ON DELETE SET NULL).
	if _, err := db.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID); err != nil {
		t.Fatal(err)
	}
	var keptUserID *string
	if err := db.QueryRow(ctx, `SELECT user_id FROM deletion_requests WHERE id = $1`, delReqID).Scan(&keptUserID); err != nil {
		t.Fatal(err)
	}
	if keptUserID != nil {
		t.Fatalf("expected deletion_requests.user_id = NULL after user purge, got %v", *keptUserID)
	}
}

func TestIntegrationAuditLogAppendOnlyRoleEnforcement(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()

	tx, err := pool.Pool().Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SET LOCAL ROLE payplan_api_role`); err != nil {
		t.Fatalf("SET LOCAL ROLE failed: %v", err)
	}

	// Runtime API role can INSERT and SELECT security_audit_logs and CRUD users.
	var logID string
	if err := tx.QueryRow(ctx,
		`INSERT INTO security_audit_logs (actor_type, event_type, outcome, ip_hash, metadata)
		 VALUES ('system', 'login_failed', 'denied', $1, '{"reason":"invalid_password"}'::jsonb) RETURNING id`,
		sha256Bytes("203.0.113.10"),
	).Scan(&logID); err != nil {
		t.Fatalf("payplan_api_role INSERT into security_audit_logs failed: %v", err)
	}

	var eventType string
	if err := tx.QueryRow(ctx, `SELECT event_type FROM security_audit_logs WHERE id = $1`, logID).Scan(&eventType); err != nil {
		t.Fatalf("payplan_api_role SELECT from security_audit_logs failed: %v", err)
	}

	// Runtime API role must be DENIED on UPDATE, DELETE, TRUNCATE on security_audit_logs and mutations on schema_migrations.
	deniedOps := []struct {
		name string
		sql  string
	}{
		{"audit_update", `UPDATE security_audit_logs SET outcome = 'success'`},
		{"audit_delete", `DELETE FROM security_audit_logs`},
		{"audit_truncate", `TRUNCATE TABLE security_audit_logs`},
		{"mig_insert", `INSERT INTO schema_migrations (version, name, checksum) VALUES (99, '99_hack.sql', repeat('a', 64))`},
		{"mig_delete", `DELETE FROM schema_migrations`},
	}
	for _, op := range deniedOps {
		if _, spErr := tx.Exec(ctx, `SAVEPOINT sp_denied`); spErr != nil {
			t.Fatal(spErr)
		}
		_, opErr := tx.Exec(ctx, op.sql)
		requirePGCode(t, opErr, "42501")
		if _, rbErr := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_denied`); rbErr != nil {
			t.Fatal(rbErr)
		}
	}
}

func TestIntegrationRollbackAndConcurrentWrites(t *testing.T) {
	pool, _ := openMigratedIdentitySchema(t)
	ctx := context.Background()
	db := pool.Pool()

	// Transaction rollback leaves zero partial state.
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var rolledBackID string
	if err := tx.QueryRow(ctx, `INSERT INTO users (email) VALUES ('rollback@example.com') RETURNING id`).Scan(&rolledBackID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM users WHERE email = 'rollback@example.com'`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("expected 0 rows after rollback, got %d", count)
	}

	// Concurrent duplicate registration: exactly 1 succeeds, others hit 23505.
	const signups = 6
	var wg sync.WaitGroup
	var wins atomic.Int32
	var dupRejects atomic.Int32
	errs := make(chan error, signups)

	for range signups {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, insErr := db.Exec(ctx, `INSERT INTO users (email) VALUES ('race@example.com')`)
			if insErr == nil {
				wins.Add(1)
				return
			}
			var pgErr *pgconn.PgError
			if errors.As(insErr, &pgErr) && pgErr.Code == "23505" {
				dupRejects.Add(1)
				return
			}
			errs <- insErr
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		t.Fatalf("unexpected concurrent signup error: %v", e)
	}
	if wins.Load() != 1 || dupRejects.Load() != signups-1 {
		t.Fatalf("concurrent signups wins=%d dupRejects=%d, want 1 and %d", wins.Load(), dupRejects.Load(), signups-1)
	}

	// Concurrent refresh rotation serialised by SELECT ... FOR UPDATE on user_sessions.
	var uid, did, sid string
	var sExp time.Time
	if err := db.QueryRow(ctx, `INSERT INTO users (email, email_verified, email_verified_at) VALUES ('rot@example.com', TRUE, now()) RETURNING id`).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO devices (user_id, device_fingerprint_hash) VALUES ($1, $2) RETURNING id`, uid, sha256Bytes("rot_dev")).Scan(&did); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO user_sessions (user_id, device_id, auth_method) VALUES ($1, $2, 'password') RETURNING id, expires_at`, uid, did).Scan(&sid, &sExp); err != nil {
		t.Fatal(err)
	}
	tokHash := sha256Bytes("rt_race_initial")
	var rtInitID string
	if err := db.QueryRow(ctx, `INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id`, sid, tokHash, sExp).Scan(&rtInitID); err != nil {
		t.Fatal(err)
	}

	const refreshers = 4
	var rWg sync.WaitGroup
	var rotatedWins atomic.Int32
	var reuseDetected atomic.Int32
	rErrs := make(chan error, refreshers)

	for idx := range refreshers {
		rWg.Add(1)
		go func(n int) {
			defer rWg.Done()
			rTx, txErr := db.Begin(ctx)
			if txErr != nil {
				rErrs <- txErr
				return
			}
			defer func() { _ = rTx.Rollback(ctx) }()

			var revokedAt *time.Time
			if err := rTx.QueryRow(ctx, `SELECT revoked_at FROM user_sessions WHERE id = $1 FOR UPDATE`, sid).Scan(&revokedAt); err != nil {
				rErrs <- err
				return
			}
			if revokedAt != nil {
				reuseDetected.Add(1)
				return
			}

			var rotatedAt *time.Time
			if err := rTx.QueryRow(ctx, `SELECT rotated_at FROM refresh_tokens WHERE id = $1`, rtInitID).Scan(&rotatedAt); err != nil {
				rErrs <- err
				return
			}
			if rotatedAt != nil {
				if _, err := rTx.Exec(ctx, `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'reuse_detected' WHERE id = $1`, sid); err != nil {
					rErrs <- err
					return
				}
				if err := rTx.Commit(ctx); err != nil {
					rErrs <- err
					return
				}
				reuseDetected.Add(1)
				return
			}

			if _, err := rTx.Exec(ctx, `UPDATE refresh_tokens SET rotated_at = now() WHERE id = $1`, rtInitID); err != nil {
				rErrs <- err
				return
			}
			if _, err := rTx.Exec(ctx, `INSERT INTO refresh_tokens (session_id, parent_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)`,
				sid, rtInitID, sha256Bytes(fmt.Sprintf("rt_child_%d", n)), sExp); err != nil {
				rErrs <- err
				return
			}
			if err := rTx.Commit(ctx); err != nil {
				rErrs <- err
				return
			}
			rotatedWins.Add(1)
		}(idx)
	}
	rWg.Wait()
	close(rErrs)
	for e := range rErrs {
		t.Fatalf("unexpected concurrent refresh error: %v", e)
	}
	if rotatedWins.Load() != 1 || reuseDetected.Load() != refreshers-1 {
		t.Fatalf("concurrent refresh rotatedWins=%d reuseDetected=%d, want 1 and %d", rotatedWins.Load(), reuseDetected.Load(), refreshers-1)
	}

	var finalReason string
	if err := db.QueryRow(ctx, `SELECT revoked_reason FROM user_sessions WHERE id = $1`, sid).Scan(&finalReason); err != nil {
		t.Fatal(err)
	}
	if finalReason != "reuse_detected" {
		t.Fatalf("session revoked_reason = %q, want reuse_detected", finalReason)
	}
}
