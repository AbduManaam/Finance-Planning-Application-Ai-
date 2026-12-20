// Package httpapi wires the HTTP routes for /v1 and /admin/v1.
package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// RouteRegistrar mounts module routes onto a versioned API router.
type RouteRegistrar interface {
	MountRoutes(r chi.Router)
}

// ReadinessChecker verifies dependency connectivity for /readyz.
type ReadinessChecker interface {
	Ping(ctx context.Context) error
}

// MigrationChecker verifies required schema migrations are applied without drift.
type MigrationChecker interface {
	VerifyReady(ctx context.Context) error
}

// Dependencies holds the explicitly injected module registrars and probes.
type Dependencies struct {
	Identity   RouteRegistrar
	Database   ReadinessChecker
	Migrations MigrationChecker
}

// NewRouter returns the API handler. Routes are added per milestone; the
// admin API must never expose a single user's money data (FR-72).
func NewRouter(deps Dependencies) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(securityHeaders)

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	r.Get("/readyz", readyHandler(deps.Database, deps.Migrations))

	r.Route("/v1", func(v1 chi.Router) {
		if deps.Identity != nil {
			deps.Identity.MountRoutes(v1)
		}
	})
	return r
}

func readyHandler(db ReadinessChecker, mig MigrationChecker) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if db == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"degraded","checks":{"postgres":"fail"}}`))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.Ping(ctx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"degraded","checks":{"postgres":"fail"}}`))
			return
		}
		if mig != nil {
			if err := mig.VerifyReady(ctx); err != nil {
				w.WriteHeader(http.StatusServiceUnavailable)
				_, _ = w.Write([]byte(`{"status":"degraded","checks":{"postgres":"ok","migrations":"fail"}}`))
				return
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"status":"ready","checks":{"postgres":"ok","migrations":"ok"}}`))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ready","checks":{"postgres":"ok"}}`))
	}
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cache-Control", "no-store")
		h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		next.ServeHTTP(w, r)
	})
}
