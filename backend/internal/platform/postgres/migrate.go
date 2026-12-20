package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// migrationLockID is a fixed 64-bit advisory lock key ("PayPlanM") serialising migrations.
	migrationLockID int64 = 0x506179506c616e4d
	noTxDirective         = "-- +migrate no-transaction"
)

var (
	// ErrChecksumMismatch indicates an applied migration file changed after execution.
	ErrChecksumMismatch = errors.New("postgres: migration checksum mismatch")
	// ErrInvalidHistory indicates schema_migrations disagrees with embedded migrations.
	ErrInvalidHistory = errors.New("postgres: invalid migration history")
	// ErrPendingMigrations indicates embedded migrations have not all been applied.
	ErrPendingMigrations = errors.New("postgres: pending migrations must be applied")

	migrationFilePattern = regexp.MustCompile(`^(\d{4})_([a-z][a-z0-9_]*)\.sql$`)
)

// Migration holds a parsed embedded SQL migration script.
type Migration struct {
	Version       int
	Name          string
	Checksum      string
	SQL           string
	NoTransaction bool
}

// AppliedMigration records a row stored in schema_migrations.
type AppliedMigration struct {
	Version   int       `json:"version"`
	Name      string    `json:"name"`
	Checksum  string    `json:"checksum"`
	AppliedAt time.Time `json:"applied_at"`
}

// MigrationMeta summarises a loaded migration without SQL body.
type MigrationMeta struct {
	Version  int    `json:"version"`
	Name     string `json:"name"`
	Checksum string `json:"checksum"`
}

// UpResult summarises a migration execution run.
type UpResult struct {
	Applied []MigrationMeta `json:"applied"`
	Skipped int             `json:"skipped"`
}

// StatusReport summarises applied, pending, and readiness state.
type StatusReport struct {
	Applied []AppliedMigration `json:"applied"`
	Pending []MigrationMeta    `json:"pending"`
	Ready   bool               `json:"ready"`
	Error   string             `json:"error,omitempty"`
}

// Migrator loads embedded SQL migrations and executes them safely against PostgreSQL.
type Migrator struct {
	pool       *Pool
	migrations []Migration
}

// NewMigrator parses and validates all *.sql files in fsys and prepares a Migrator.
func NewMigrator(pool *Pool, fsys fs.FS) (*Migrator, error) {
	if pool == nil || pool.Pool() == nil {
		return nil, errors.New("postgres: database pool is required")
	}
	if fsys == nil {
		return nil, errors.New("postgres: migrations filesystem is required")
	}
	migrations, err := LoadMigrations(fsys)
	if err != nil {
		return nil, err
	}
	return &Migrator{pool: pool, migrations: migrations}, nil
}

// LoadMigrations reads, validates, and sorts *.sql migrations from fsys.
func LoadMigrations(fsys fs.FS) ([]Migration, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("postgres: read migrations directory: %w", err)
	}

	seenVersions := make(map[int]string)
	var list []Migration

	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		filename := entry.Name()
		if !strings.HasSuffix(filename, ".sql") {
			continue
		}

		version, name, parseErr := ParseMigrationFilename(filename)
		if parseErr != nil {
			return nil, parseErr
		}
		if prev, exists := seenVersions[version]; exists {
			return nil, fmt.Errorf("postgres: duplicate migration version %04d (%s and %s)", version, prev, filename)
		}
		seenVersions[version] = filename

		rawBytes, readErr := fs.ReadFile(fsys, path.Clean(filename))
		if readErr != nil {
			return nil, fmt.Errorf("postgres: read migration %s: %w", filename, readErr)
		}
		normalized := strings.ReplaceAll(string(rawBytes), "\r\n", "\n")
		if strings.TrimSpace(normalized) == "" {
			return nil, fmt.Errorf("postgres: migration %s is empty", filename)
		}

		sum := sha256.Sum256([]byte(normalized))
		firstLine, _, _ := strings.Cut(normalized, "\n")
		noTx := strings.TrimSpace(firstLine) == noTxDirective

		list = append(list, Migration{
			Version:       version,
			Name:          name,
			Checksum:      hex.EncodeToString(sum[:]),
			SQL:           normalized,
			NoTransaction: noTx,
		})
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].Version < list[j].Version
	})
	return list, nil
}

// ParseMigrationFilename validates NNNN_snake_case.sql naming rules.
func ParseMigrationFilename(filename string) (int, string, error) {
	matches := migrationFilePattern.FindStringSubmatch(filename)
	if len(matches) != 3 {
		return 0, "", fmt.Errorf("postgres: invalid migration filename %q (expected NNNN_snake_case.sql)", filename)
	}
	version, err := strconv.Atoi(matches[1])
	if err != nil || version <= 0 {
		return 0, "", fmt.Errorf("postgres: migration version must be >= 0001 in %q", filename)
	}
	return version, filename, nil
}

// Up acquires a PostgreSQL advisory lock, validates applied history, and executes pending migrations.
func (m *Migrator) Up(ctx context.Context) (UpResult, error) {
	if m == nil || m.pool == nil || m.pool.Pool() == nil {
		return UpResult{}, errors.New("postgres: migrator pool is not initialised")
	}

	conn, unlock, err := m.acquireLock(ctx)
	if err != nil {
		return UpResult{}, err
	}
	defer unlock()

	if err := ensureSchemaMigrationsTable(ctx, conn); err != nil {
		return UpResult{}, err
	}

	applied, err := readAppliedMigrations(ctx, conn)
	if err != nil {
		return UpResult{}, err
	}

	pending, err := reconcileMigrations(m.migrations, applied)
	if err != nil {
		return UpResult{}, err
	}

	res := UpResult{
		Applied: []MigrationMeta{},
		Skipped: len(applied),
	}
	for _, mig := range pending {
		if err := applyOneMigration(ctx, conn, mig); err != nil {
			return res, err
		}
		res.Applied = append(res.Applied, MigrationMeta{
			Version:  mig.Version,
			Name:     mig.Name,
			Checksum: mig.Checksum,
		})
	}
	return res, nil
}

// Status inspects schema_migrations and returns applied/pending/readiness details without mutating schema.
func (m *Migrator) Status(ctx context.Context) (StatusReport, error) {
	if m == nil || m.pool == nil || m.pool.Pool() == nil {
		return StatusReport{}, errors.New("postgres: migrator pool is not initialised")
	}

	var exists bool
	err := m.pool.Pool().QueryRow(ctx, `SELECT to_regclass('schema_migrations') IS NOT NULL`).Scan(&exists)
	if err != nil {
		return StatusReport{}, sanitizeError("postgres: check schema_migrations", err, "")
	}

	if !exists {
		pending := make([]MigrationMeta, 0, len(m.migrations))
		for _, mig := range m.migrations {
			pending = append(pending, MigrationMeta{Version: mig.Version, Name: mig.Name, Checksum: mig.Checksum})
		}
		return StatusReport{
			Applied: []AppliedMigration{},
			Pending: pending,
			Ready:   len(pending) == 0,
		}, nil
	}

	applied, err := readAppliedMigrationsPool(ctx, m.pool.Pool())
	if err != nil {
		return StatusReport{}, err
	}

	pending, recErr := reconcileMigrations(m.migrations, applied)
	pendingMeta := make([]MigrationMeta, 0, len(pending))
	for _, mig := range pending {
		pendingMeta = append(pendingMeta, MigrationMeta{Version: mig.Version, Name: mig.Name, Checksum: mig.Checksum})
	}

	report := StatusReport{
		Applied: applied,
		Pending: pendingMeta,
		Ready:   recErr == nil && len(pendingMeta) == 0,
	}
	if recErr != nil {
		report.Error = recErr.Error()
		return report, recErr
	}
	return report, nil
}

// VerifyReady returns nil only if all embedded migrations are applied with matching checksums.
func (m *Migrator) VerifyReady(ctx context.Context) error {
	report, err := m.Status(ctx)
	if err != nil {
		return err
	}
	if !report.Ready {
		return fmt.Errorf("%w: %d pending", ErrPendingMigrations, len(report.Pending))
	}
	return nil
}

func (m *Migrator) acquireLock(ctx context.Context) (*pgxpool.Conn, func(), error) {
	conn, err := m.pool.Pool().Acquire(ctx)
	if err != nil {
		return nil, nil, sanitizeError("postgres: acquire migration connection", err, "")
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, migrationLockID); err != nil {
		conn.Release()
		return nil, nil, sanitizeError("postgres: acquire migration lock", err, "")
	}
	unlock := func() {
		unlockCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = conn.Exec(unlockCtx, `SELECT pg_advisory_unlock($1)`, migrationLockID)
		conn.Release()
	}
	return conn, unlock, nil
}

func ensureSchemaMigrationsTable(ctx context.Context, conn *pgxpool.Conn) error {
	_, err := conn.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version    INTEGER PRIMARY KEY CHECK (version > 0),
			name       TEXT NOT NULL,
			checksum   TEXT NOT NULL CHECK (char_length(checksum) = 64),
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)
	`)
	if err != nil {
		return sanitizeError("postgres: ensure schema_migrations", err, "")
	}
	return nil
}

func readAppliedMigrations(ctx context.Context, conn *pgxpool.Conn) ([]AppliedMigration, error) {
	rows, err := conn.Query(ctx, `SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version ASC`)
	if err != nil {
		return nil, sanitizeError("postgres: read schema_migrations", err, "")
	}
	defer rows.Close()
	return scanAppliedRows(rows)
}

func readAppliedMigrationsPool(ctx context.Context, pool *pgxpool.Pool) ([]AppliedMigration, error) {
	rows, err := pool.Query(ctx, `SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version ASC`)
	if err != nil {
		return nil, sanitizeError("postgres: read schema_migrations", err, "")
	}
	defer rows.Close()
	return scanAppliedRows(rows)
}

func scanAppliedRows(rows pgx.Rows) ([]AppliedMigration, error) {
	applied := []AppliedMigration{}
	for rows.Next() {
		var rec AppliedMigration
		if err := rows.Scan(&rec.Version, &rec.Name, &rec.Checksum, &rec.AppliedAt); err != nil {
			return nil, sanitizeError("postgres: scan schema_migrations", err, "")
		}
		applied = append(applied, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, sanitizeError("postgres: iterate schema_migrations", err, "")
	}
	return applied, nil
}

func reconcileMigrations(defined []Migration, applied []AppliedMigration) ([]Migration, error) {
	byVersion := make(map[int]Migration, len(defined))
	for _, mig := range defined {
		byVersion[mig.Version] = mig
	}

	appliedSet := make(map[int]AppliedMigration, len(applied))
	maxApplied := 0
	for _, rec := range applied {
		if rec.Version > maxApplied {
			maxApplied = rec.Version
		}
		appliedSet[rec.Version] = rec

		mig, ok := byVersion[rec.Version]
		if !ok {
			return nil, fmt.Errorf("%w: applied migration %04d (%s) missing from binary", ErrInvalidHistory, rec.Version, rec.Name)
		}
		if rec.Name != mig.Name {
			return nil, fmt.Errorf("%w: version %04d recorded as %q, binary has %q", ErrInvalidHistory, rec.Version, rec.Name, mig.Name)
		}
		if rec.Checksum != mig.Checksum {
			return nil, fmt.Errorf("%w: migration %04d (%s) modified after apply", ErrChecksumMismatch, rec.Version, mig.Name)
		}
	}

	var pending []Migration
	for _, mig := range defined {
		if _, done := appliedSet[mig.Version]; done {
			continue
		}
		if mig.Version < maxApplied {
			return nil, fmt.Errorf("%w: unapplied migration %04d (%s) precedes applied version %04d", ErrInvalidHistory, mig.Version, mig.Name, maxApplied)
		}
		pending = append(pending, mig)
	}
	return pending, nil
}

func applyOneMigration(ctx context.Context, conn *pgxpool.Conn, mig Migration) error {
	if mig.NoTransaction {
		if _, err := conn.Exec(ctx, mig.SQL); err != nil {
			return sanitizeError(fmt.Sprintf("postgres: execute migration %04d (%s)", mig.Version, mig.Name), err, "")
		}
		if _, err := conn.Exec(ctx,
			`INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)`,
			mig.Version, mig.Name, mig.Checksum,
		); err != nil {
			return sanitizeError(fmt.Sprintf("postgres: record migration %04d (%s)", mig.Version, mig.Name), err, "")
		}
		return nil
	}

	tx, err := conn.Begin(ctx)
	if err != nil {
		return sanitizeError(fmt.Sprintf("postgres: begin tx for %04d (%s)", mig.Version, mig.Name), err, "")
	}
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	if _, err := tx.Exec(ctx, mig.SQL); err != nil {
		return sanitizeError(fmt.Sprintf("postgres: execute migration %04d (%s)", mig.Version, mig.Name), err, "")
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)`,
		mig.Version, mig.Name, mig.Checksum,
	); err != nil {
		return sanitizeError(fmt.Sprintf("postgres: record migration %04d (%s)", mig.Version, mig.Name), err, "")
	}
	if err := tx.Commit(ctx); err != nil {
		return sanitizeError(fmt.Sprintf("postgres: commit migration %04d (%s)", mig.Version, mig.Name), err, "")
	}
	return nil
}
