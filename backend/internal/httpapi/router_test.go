package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestHealthz(t *testing.T) {
	rec := httptest.NewRecorder()
	NewRouter(Dependencies{}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if got := rec.Body.String(); got != `{"status":"ok"}` {
		t.Fatalf("body = %q", got)
	}
	for _, h := range []string{"X-Content-Type-Options", "Cache-Control", "Strict-Transport-Security"} {
		if rec.Header().Get(h) == "" {
			t.Errorf("missing security header %s", h)
		}
	}
}

func TestUnknownRouteIs404(t *testing.T) {
	rec := httptest.NewRecorder()
	NewRouter(Dependencies{Identity: stubRegistrar{}, Limiter: allowAll}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/nope", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
}

type stubRegistrar struct{}

func (stubRegistrar) MountRoutes(r chi.Router) {
	r.Get("/ping", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
}

func TestMountsInjectedV1Registrar(t *testing.T) {
	rec := httptest.NewRecorder()
	NewRouter(Dependencies{Identity: stubRegistrar{}, Limiter: allowAll}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/ping", nil))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", rec.Code)
	}
}

type stubReady struct {
	err error
}

func (s stubReady) Ping(context.Context) error { return s.err }

type stubMigReady struct {
	err error
}

func (s stubMigReady) VerifyReady(context.Context) error { return s.err }

func TestReadyzReportsConfiguredRedis(t *testing.T) {
	fail := stubReady{err: errors.New("private diagnostic")}
	for _, tc := range []struct {
		db, redis ReadinessChecker
		code      int
		body      string
	}{
		{stubReady{}, stubReady{}, 200, `{"status":"ready","checks":{"postgres":"ok","migrations":"ok","redis":"ok"}}`},
		{stubReady{}, fail, 503, `{"status":"degraded","checks":{"postgres":"ok","migrations":"ok","redis":"fail"}}`},
		{fail, stubReady{}, 503, `{"status":"degraded","checks":{"postgres":"fail","redis":"ok"}}`},
	} {
		rec := httptest.NewRecorder()
		r := NewRouter(Dependencies{Database: tc.db, Migrations: stubMigReady{}, Redis: tc.redis})
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
		if rec.Code != tc.code || rec.Body.String() != tc.body {
			t.Errorf("readyz = %d %q, want %d %q", rec.Code, rec.Body.String(), tc.code, tc.body)
		}
	}
}

func TestReadyz(t *testing.T) {
	cases := []struct {
		name     string
		db       ReadinessChecker
		mig      MigrationChecker
		wantCode int
		wantBody string
	}{
		{"unconfigured", nil, nil, http.StatusServiceUnavailable, `{"status":"degraded","checks":{"postgres":"fail"}}`},
		{"ping_failed", stubReady{err: errors.New("connection refused")}, nil, http.StatusServiceUnavailable, `{"status":"degraded","checks":{"postgres":"fail"}}`},
		{"healthy", stubReady{}, nil, http.StatusOK, `{"status":"ready","checks":{"postgres":"ok"}}`},
		{"migrations_missing", stubReady{}, stubMigReady{err: errors.New("pending")}, http.StatusServiceUnavailable, `{"status":"degraded","checks":{"postgres":"ok","migrations":"fail"}}`},
		{"migrations_ok", stubReady{}, stubMigReady{}, http.StatusOK, `{"status":"ready","checks":{"postgres":"ok","migrations":"ok"}}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			NewRouter(Dependencies{Database: tc.db, Migrations: tc.mig}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
			if rec.Code != tc.wantCode || rec.Body.String() != tc.wantBody {
				t.Fatalf("GET /readyz = (%d, %q), want (%d, %q)", rec.Code, rec.Body.String(), tc.wantCode, tc.wantBody)
			}
		})
	}
}
