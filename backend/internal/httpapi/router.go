// Package httpapi wires the HTTP routes for /v1 and /admin/v1.
package httpapi

import (
	"context"
	"encoding/json"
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
	Redis      ReadinessChecker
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

	r.Get("/readyz", readyHandler(deps))

	r.Route("/v1", func(v1 chi.Router) {
		if deps.Identity != nil {
			deps.Identity.MountRoutes(v1)
		}
	})
	return r
}

type readinessChecks struct {
	Postgres   string `json:"postgres"`
	Migrations string `json:"migrations,omitempty"`
	Redis      string `json:"redis,omitempty"`
}

func readyHandler(deps Dependencies) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		status, code := "ready", http.StatusOK
		check := func(ok bool) string {
			if !ok {
				status, code = "degraded", http.StatusServiceUnavailable
				return "fail"
			}
			return "ok"
		}
		dbOK := deps.Database != nil && deps.Database.Ping(ctx) == nil
		checks := readinessChecks{Postgres: check(dbOK)}
		if dbOK && deps.Migrations != nil {
			checks.Migrations = check(deps.Migrations.VerifyReady(ctx) == nil)
		}
		if deps.Redis != nil {
			checks.Redis = check(deps.Redis.Ping(ctx) == nil)
		}
		body, _ := json.Marshal(struct {
			Status string          `json:"status"`
			Checks readinessChecks `json:"checks"`
		}{status, checks})
		w.WriteHeader(code)
		_, _ = w.Write(body)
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
