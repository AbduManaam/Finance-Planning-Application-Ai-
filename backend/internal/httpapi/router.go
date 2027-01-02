// Package httpapi wires the HTTP routes for /v1 and /admin/v1.
package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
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
	Identity       RouteRegistrar
	Admin          RouteRegistrar
	AdminLimiter   RateLimiter
	Updates        http.HandlerFunc
	Database       ReadinessChecker
	Migrations     MigrationChecker
	Redis          ReadinessChecker
	Logger         *slog.Logger
	Limiter        RateLimiter
	TrustedProxies []netip.Prefix
	AllowedOrigins []string
	MaxBodyBytes   int64
}

// NewRouter returns the API handler. Routes are added per milestone; the
// admin API must never expose a single user's money data (FR-72).
func NewRouter(deps Dependencies) http.Handler {
	r := chi.NewRouter()
	r.Use(securityHeaders)
	r.Use(requestLog(deps.Logger))
	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		WriteError(w, req, errNotFound)
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, req *http.Request) {
		// Chi keeps its default Allow list private. Match against the root
		// router with fresh contexts so the logged route stays untouched.
		path := req.URL.RawPath
		if path == "" {
			path = req.URL.Path
		}
		var allowed []string
		for _, method := range []string{"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "CONNECT", "TRACE"} {
			if r.Match(chi.NewRouteContext(), method, path) {
				allowed = append(allowed, method)
			}
		}
		if len(allowed) > 0 {
			w.Header().Set("Allow", strings.Join(allowed, ", "))
		}
		WriteError(w, req, errMethod)
	})

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})

	r.Get("/readyz", readyHandler(deps))

	r.Route("/v1", func(v1 chi.Router) {
		v1.Use(cors(deps.AllowedOrigins))
		v1.Use(rateLimit(deps.Limiter, deps.TrustedProxies))
		v1.Use(limitBody(deps.MaxBodyBytes))
		if deps.Updates != nil {
			v1.Get("/updates", deps.Updates)
		}
		if deps.Identity != nil {
			deps.Identity.MountRoutes(v1)
		}
	})
	if deps.Admin != nil {
		r.Route("/admin/v1", func(a chi.Router) {
			a.Use(rateLimit(deps.AdminLimiter, deps.TrustedProxies))
			a.Use(limitBody(4096))
			deps.Admin.MountRoutes(a)
		})
	}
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
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Cache-Control", "no-store")
		h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		next.ServeHTTP(w, r)
	})
}
