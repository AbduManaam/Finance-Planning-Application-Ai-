package identity

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"payplan/backend/internal/platform/clock"
)

func TestNewModuleRequiresClock(t *testing.T) {
	if _, err := NewModule(Dependencies{}); err == nil {
		t.Fatal("NewModule(nil clock) succeeded, want error")
	}
}

func TestMountRoutesKeepsUnknownAuthPathsUnregistered(t *testing.T) {
	mod, err := NewModule(Dependencies{Clock: clock.System{}})
	if err != nil {
		t.Fatal(err)
	}

	r := chi.NewRouter()
	mod.MountRoutes(r)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/auth/nope", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
}
