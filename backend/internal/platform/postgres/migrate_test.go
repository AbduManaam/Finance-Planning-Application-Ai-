package postgres

import (
	"context"
	"errors"
	"testing"
	"testing/fstest"
)

func TestLoadMigrationsValidatesAndSorts(t *testing.T) {
	fsys := fstest.MapFS{
		"README.md":            {Data: []byte("docs")},
		"0002_second_step.sql": {Data: []byte("SELECT 2;\r\n")},
		"0001_first_step.sql":  {Data: []byte("-- +migrate no-transaction\nSELECT 1;\n")},
	}

	list, err := LoadMigrations(fsys)
	if err != nil {
		t.Fatalf("LoadMigrations failed: %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("len = %d, want 2", len(list))
	}
	if list[0].Version != 1 || !list[0].NoTransaction {
		t.Fatalf("unexpected first migration: %+v", list[0])
	}
	if list[1].Version != 2 || list[1].NoTransaction {
		t.Fatalf("unexpected second migration: %+v", list[1])
	}

	// Verify CRLF vs LF yields identical checksum.
	lfOnly := fstest.MapFS{"0002_second_step.sql": {Data: []byte("SELECT 2;\n")}}
	listLF, err := LoadMigrations(lfOnly)
	if err != nil {
		t.Fatal(err)
	}
	if list[1].Checksum != listLF[0].Checksum {
		t.Fatalf("CRLF checksum %s != LF checksum %s", list[1].Checksum, listLF[0].Checksum)
	}
}

func TestLoadMigrationsRejectsInvalidFiles(t *testing.T) {
	bad := []struct {
		name string
		fsys fstest.MapFS
	}{
		{"zero_version", fstest.MapFS{"0000_init.sql": {Data: []byte("SELECT 1;")}}},
		{"bad_name", fstest.MapFS{"init.sql": {Data: []byte("SELECT 1;")}}},
		{"down_migration", fstest.MapFS{"0001_init.down.sql": {Data: []byte("DROP TABLE x;")}}},
		{"uppercase", fstest.MapFS{"0001_Init.sql": {Data: []byte("SELECT 1;")}}},
		{"empty_sql", fstest.MapFS{"0001_init.sql": {Data: []byte("   \n\t ")}}},
		{"duplicate_version", fstest.MapFS{
			"0001_first.sql":  {Data: []byte("SELECT 1;")},
			"0001_second.sql": {Data: []byte("SELECT 2;")},
		}},
	}
	for _, tc := range bad {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := LoadMigrations(tc.fsys); err == nil {
				t.Fatalf("expected error for %s", tc.name)
			}
		})
	}
}

func TestReconcileMigrationsDetectsDriftAndOutOfOrder(t *testing.T) {
	defined := []Migration{
		{Version: 1, Name: "0001_a.sql", Checksum: "aaa"},
		{Version: 2, Name: "0002_b.sql", Checksum: "bbb"},
		{Version: 3, Name: "0003_c.sql", Checksum: "ccc"},
	}

	// Checksum mismatch
	_, err := reconcileMigrations(defined, []AppliedMigration{
		{Version: 1, Name: "0001_a.sql", Checksum: "tampered"},
	})
	if !errors.Is(err, ErrChecksumMismatch) {
		t.Fatalf("err = %v, want ErrChecksumMismatch", err)
	}

	// Missing applied migration from binary
	_, err = reconcileMigrations(defined[:1], []AppliedMigration{
		{Version: 1, Name: "0001_a.sql", Checksum: "aaa"},
		{Version: 2, Name: "0002_b.sql", Checksum: "bbb"},
	})
	if !errors.Is(err, ErrInvalidHistory) {
		t.Fatalf("err = %v, want ErrInvalidHistory", err)
	}

	// Unapplied migration older than max applied
	_, err = reconcileMigrations(defined, []AppliedMigration{
		{Version: 1, Name: "0001_a.sql", Checksum: "aaa"},
		{Version: 3, Name: "0003_c.sql", Checksum: "ccc"},
	})
	if !errors.Is(err, ErrInvalidHistory) {
		t.Fatalf("err = %v, want ErrInvalidHistory for out-of-order migration", err)
	}

	// Pending valid migration
	pending, err := reconcileMigrations(defined, []AppliedMigration{
		{Version: 1, Name: "0001_a.sql", Checksum: "aaa"},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(pending) != 2 || pending[0].Version != 2 || pending[1].Version != 3 {
		t.Fatalf("unexpected pending list: %+v", pending)
	}
}

func TestNewMigratorNilValidation(t *testing.T) {
	if _, err := NewMigrator(nil, fstest.MapFS{}); err == nil {
		t.Fatal("expected error for nil pool")
	}
	var closed Pool
	if _, err := NewMigrator(&closed, fstest.MapFS{}); err == nil {
		t.Fatal("expected error for uninitialised pool")
	}
	if err := (&Migrator{}).VerifyReady(context.Background()); err == nil {
		t.Fatal("expected error on uninitialised migrator")
	}
}
