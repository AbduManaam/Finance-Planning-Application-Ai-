package identity

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"

	"payplan/backend/internal/platform/postgres"
)

func TestCanonicalEmail(t *testing.T) {
	got, err := CanonicalEmail(" \tＡlice@Example.ORG  ")
	if err != nil || got != "alice@example.org" {
		t.Fatal("incorrect canonical key")
	}
	for _, invalid := range []string{"", "no-at", "@empty.example", "bad\x00@example.org", "\xff@example.org", strings.Repeat("a", 320) + "@b.c"} {
		if _, err := CanonicalEmail(invalid); !errors.Is(err, ErrInvalidEmail) {
			t.Fatal("invalid key accepted")
		}
	}
}

func TestStoreErrors(t *testing.T) {
	if _, err := NewStore(nil); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatal("nil pool accepted")
	}
	for _, tc := range []struct{ cause, want error }{
		{&pgconn.PgError{Code: "23505", ConstraintName: "uq_users_active_email", Detail: "private"}, ErrEmailExists},
		{&pgconn.PgError{Code: "23505", ConstraintName: "unrelated"}, ErrStore},
		{&pgconn.PgError{Code: "23514", ConstraintName: "uq_users_active_email"}, ErrStore},
		{&pgconn.PgError{Code: "53300"}, postgres.ErrUnavailable},
		{context.Canceled, context.Canceled},
		{context.DeadlineExceeded, context.DeadlineExceeded},
		{errors.New("private"), ErrStore},
	} {
		err := storeError(fmt.Errorf("private: %w", tc.cause))
		var raw *pgconn.PgError
		if !errors.Is(err, tc.want) || errors.As(err, &raw) || strings.Contains(err.Error(), "private") {
			t.Fatal("repository failed to classify or sanitise error")
		}
	}
}
