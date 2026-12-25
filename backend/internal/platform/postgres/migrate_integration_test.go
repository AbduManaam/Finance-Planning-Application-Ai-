package postgres

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"payplan/backend/internal/config"
)

var testSchemaSeq atomic.Int64

// openIsolatedSchemaPool creates an isolated PostgreSQL schema inside PAYPLAN_TEST_DATABASE_URL
// and returns a pool bound via search_path so concurrent/repeated tests stay completely isolated.
func openIsolatedSchemaPool(t *testing.T) (*Pool, string) {
	t.Helper()
	baseDSN := testDatabaseURL(t)

	adminPool, err := Open(context.Background(), config.PostgresConfig{
		URL:            baseDSN,
		MaxConns:       2,
		ConnectTimeout: 5 * time.Second,
	}, false)
	if err != nil {
		t.Fatalf("open admin pool: %v", err)
	}

	schemaName := fmt.Sprintf("mig_test_%d_%d", time.Now().UnixNano(), testSchemaSeq.Add(1))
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

	schemaPool, err := Open(context.Background(), config.PostgresConfig{
		URL:               u.String(),
		MaxConns:          6,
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
		schemaPool.Close()
		_, _ = adminPool.Pool().Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		adminPool.Close()
	})
	return schemaPool, schemaName
}

func TestIntegrationMigrateFirstTimeRepeatedAndMultiple(t *testing.T) {
	pool, _ := openIsolatedSchemaPool(t)
	ctx := context.Background()

	fsys := fstest.MapFS{
		"0001_create_items.sql": {Data: []byte(`
			CREATE TABLE synth_items (
				id INTEGER PRIMARY KEY,
				label TEXT NOT NULL
			);
		`)},
		"0002_seed_and_index.sql": {Data: []byte(`
			INSERT INTO synth_items (id, label) VALUES (1, 'alpha');
			CREATE INDEX ix_synth_items_label ON synth_items (label);
		`)},
	}

	m, err := NewMigrator(pool, fsys)
	if err != nil {
		t.Fatal(err)
	}

	// Before Up, Status and VerifyReady must report pending / not ready.
	stBefore, err := m.Status(ctx)
	if err != nil {
		t.Fatalf("Status before Up failed: %v", err)
	}
	if stBefore.Ready || len(stBefore.Pending) != 2 || len(stBefore.Applied) != 0 {
		t.Fatalf("unexpected status before Up: %+v", stBefore)
	}
	if err := m.VerifyReady(ctx); !errors.Is(err, ErrPendingMigrations) {
		t.Fatalf("VerifyReady before Up = %v, want ErrPendingMigrations", err)
	}

	// First-time execution applies both migrations in order.
	res1, err := m.Up(ctx)
	if err != nil {
		t.Fatalf("first Up failed: %v", err)
	}
	if len(res1.Applied) != 2 || res1.Applied[0].Version != 1 || res1.Applied[1].Version != 2 || res1.Skipped != 0 {
		t.Fatalf("unexpected first Up result: %+v", res1)
	}

	var label string
	if err := pool.Pool().QueryRow(ctx, `SELECT label FROM synth_items WHERE id = 1`).Scan(&label); err != nil || label != "alpha" {
		t.Fatalf("seeded query failed: label=%q err=%v", label, err)
	}

	// Repeated execution safely skips already applied migrations.
	res2, err := m.Up(ctx)
	if err != nil {
		t.Fatalf("second Up failed: %v", err)
	}
	if len(res2.Applied) != 0 || res2.Skipped != 2 {
		t.Fatalf("unexpected repeated Up result: %+v", res2)
	}

	if err := m.VerifyReady(ctx); err != nil {
		t.Fatalf("VerifyReady after Up failed: %v", err)
	}
}

func TestIntegrationMigrateFailedMigrationRollback(t *testing.T) {
	pool, _ := openIsolatedSchemaPool(t)
	ctx := context.Background()

	fsys := fstest.MapFS{
		"0001_ok.sql": {Data: []byte(`CREATE TABLE ok_table (id INT PRIMARY KEY);`)},
		"0002_broken.sql": {Data: []byte(`
			CREATE TABLE partial_should_rollback (id INT PRIMARY KEY);
			INSERT INTO non_existent_table_boom VALUES (1);
		`)},
	}

	m, err := NewMigrator(pool, fsys)
	if err != nil {
		t.Fatal(err)
	}

	res, err := m.Up(ctx)
	if err == nil {
		t.Fatal("expected migration 0002 to fail")
	}
	if len(res.Applied) != 1 || res.Applied[0].Version != 1 {
		t.Fatalf("expected 0001 applied before 0002 failed, got %+v", res)
	}

	// Verify 0002 rolled back completely.
	var partialExists bool
	if err := pool.Pool().QueryRow(ctx, `SELECT to_regclass('partial_should_rollback') IS NOT NULL`).Scan(&partialExists); err != nil {
		t.Fatal(err)
	}
	if partialExists {
		t.Fatal("partial_should_rollback survived failed migration transaction")
	}

	st, err := m.Status(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if st.Ready || len(st.Applied) != 1 || len(st.Pending) != 1 {
		t.Fatalf("unexpected status after rollback: %+v", st)
	}
}

func TestIntegrationMigrateChecksumMismatchDetection(t *testing.T) {
	pool, _ := openIsolatedSchemaPool(t)
	ctx := context.Background()

	v1 := fstest.MapFS{
		"0001_base.sql": {Data: []byte(`CREATE TABLE base_tbl (id INT PRIMARY KEY);`)},
	}
	m1, err := NewMigrator(pool, v1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m1.Up(ctx); err != nil {
		t.Fatal(err)
	}

	// Mutate 0001 and attempt to add 0002.
	tampered := fstest.MapFS{
		"0001_base.sql":  {Data: []byte(`CREATE TABLE base_tbl (id INT PRIMARY KEY, extra TEXT);`)},
		"0002_extra.sql": {Data: []byte(`CREATE TABLE extra_tbl (id INT PRIMARY KEY);`)},
	}
	m2, err := NewMigrator(pool, tampered)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m2.Up(ctx); !errors.Is(err, ErrChecksumMismatch) {
		t.Fatalf("Up with modified checksum = %v, want ErrChecksumMismatch", err)
	}
	if err := m2.VerifyReady(ctx); !errors.Is(err, ErrChecksumMismatch) {
		t.Fatalf("VerifyReady with modified checksum = %v, want ErrChecksumMismatch", err)
	}
}

func TestIntegrationMigrateConcurrentExecution(t *testing.T) {
	pool, _ := openIsolatedSchemaPool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	fsys := fstest.MapFS{
		"0001_concurrent.sql": {Data: []byte(`
			SELECT pg_sleep(0.15);
			CREATE TABLE concurrent_tbl (id INT PRIMARY KEY);
		`)},
		"0002_concurrent_two.sql": {Data: []byte(`
			CREATE TABLE concurrent_tbl_two (id INT PRIMARY KEY);
		`)},
	}

	const workers = 5
	var wg sync.WaitGroup
	errs := make(chan error, workers)
	var totalApplied atomic.Int64

	for range workers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			m, err := NewMigrator(pool, fsys)
			if err != nil {
				errs <- err
				return
			}
			res, err := m.Up(ctx)
			if err != nil {
				errs <- err
				return
			}
			totalApplied.Add(int64(len(res.Applied)))
		}()
	}
	wg.Wait()
	close(errs)

	for err := range errs {
		t.Fatalf("concurrent Up failed: %v", err)
	}
	if got := totalApplied.Load(); got != 2 {
		t.Fatalf("total applied across %d concurrent runners = %d, want 2", workers, got)
	}
}

func TestIntegrationMigrateConnectionFailureSanitizesSecrets(t *testing.T) {
	_ = testDatabaseURL(t)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	unusedAddr := ln.Addr().String()
	_ = ln.Close()

	secret := "mig-unreachable-secret-999"
	_, err = Open(context.Background(), config.PostgresConfig{
		URL:            "postgres://payplan:" + secret + "@" + unusedAddr + "/payplan?sslmode=disable",
		MaxConns:       2,
		ConnectTimeout: time.Second,
	}, false)
	if err == nil {
		t.Fatal("expected error connecting to closed port")
	}
	if strings.Contains(err.Error(), secret) {
		t.Fatalf("secret leaked on migration DB failure: %v", err)
	}
}
