package main

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"testing"

	"payplan/backend/internal/identity"
)

func TestIntegrationMaintainCLI(t *testing.T) {
	f := newAuthFixture(t)
	t.Setenv("PAYPLAN_ENV", "testing")
	t.Setenv("DATABASE_URL", f.pool.Pool().Config().ConnString())

	var out bytes.Buffer
	log := slog.New(slog.DiscardHandler)
	if err := runArgs([]string{"maintain", "once"}, log, nil, &out); err != nil {
		t.Fatalf("maintain once failed: %v", err)
	}
	var rep identity.MaintenanceReport
	if err := json.Unmarshal(out.Bytes(), &rep); err != nil {
		t.Fatalf("invalid maintenance JSON report: %v", err)
	}
	if err := runArgs([]string{"maintain", "invalid"}, log, nil, &out); err == nil {
		t.Fatal("expected error for invalid maintain subcommand")
	}
}
