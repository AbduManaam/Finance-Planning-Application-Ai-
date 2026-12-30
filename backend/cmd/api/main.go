// Command api runs the PayPlan backend HTTP server and explicit CLI tasks.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	stdlog "log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"payplan/backend/internal/admin"
	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/mailer"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
	"payplan/backend/internal/platform/tokens"
	"payplan/backend/migrations"
)

func main() {
	level := new(slog.LevelVar)
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level}))
	if err := runArgs(os.Args[1:], log, level, os.Stdout); err != nil {
		log.Error("command failed", "err", err)
		os.Exit(1)
	}
}

func runArgs(args []string, log *slog.Logger, level *slog.LevelVar, out io.Writer) error {
	if len(args) == 0 || (len(args) == 1 && args[0] == "serve") {
		return runServe(log, level)
	}
	if args[0] == "migrate" {
		cfg, err := config.Load()
		if err != nil {
			return err
		}
		if level != nil {
			level.Set(cfg.Security.LogLevel)
		}
		return runMigrate(context.Background(), args[1:], cfg, migrations.FS, out)
	}
	if args[0] == "maintain" {
		cfg, err := config.Load()
		if err != nil {
			return err
		}
		if level != nil {
			level.Set(cfg.Security.LogLevel)
		}
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		return runMaintain(ctx, args[1:], cfg, log, out)
	}
	return fmt.Errorf("unknown command %q (usage: api [serve | migrate <up|status> | maintain <once|worker>])", args[0])
}

func runServe(log *slog.Logger, level *slog.LevelVar) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if level != nil {
		level.Set(cfg.Security.LogLevel)
	}

	var dbPool *postgres.Pool
	var migChecker httpapi.MigrationChecker
	if cfg.Postgres.URL != "" {
		requireTLS := cfg.Env == config.EnvProduction
		dbPool, err = postgres.Open(context.Background(), cfg.Postgres, requireTLS)
		if err != nil {
			return err
		}
		defer dbPool.Close()
		migrator, migErr := postgres.NewMigrator(dbPool, migrations.FS)
		if migErr != nil {
			return migErr
		}
		migChecker = migrator
		log.Info("postgres connected", "postgres", cfg.Postgres)
	} else {
		log.Warn("database not configured; running in liveness-only mode", "env", cfg.Env)
	}

	var client *redis.Client
	if cfg.Redis.URL != "" {
		client, err = redis.New(cfg.Redis, cfg.Env)
		if err != nil {
			return err
		}
		defer func() {
			if err := client.Close(); err != nil {
				log.Warn("redis shutdown failed", "err", err)
			}
		}()
		if err := client.Ping(context.Background()); err != nil {
			log.Warn("redis unavailable, readiness degraded", "err", err)
		} else {
			log.Info("redis connected", "redis", cfg.Redis)
		}
	}

	srv, err := buildServer(cfg, dbPool, migChecker, client, log)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var maintDone chan struct{}
	if dbPool != nil && os.Getenv("PAYPLAN_MAINTENANCE_ENABLED") == "true" {
		svc, merr := identity.NewMaintenanceService(dbPool, clock.System{}, log)
		if merr != nil {
			return merr
		}
		interval, ierr := maintenanceInterval()
		if ierr != nil {
			return ierr
		}
		maintDone = make(chan struct{})
		go func() {
			defer close(maintDone)
			runMaintenanceLoop(ctx, svc, interval, log)
		}()
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.Addr, "env", cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		stop()
		if maintDone != nil {
			<-maintDone
		}
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	log.Info("shutting down")
	err = srv.Shutdown(shutdownCtx)
	if maintDone != nil {
		<-maintDone
	}
	return err
}

func runMaintain(ctx context.Context, args []string, cfg config.Config, log *slog.Logger, out io.Writer) error {
	if len(args) != 1 || (args[0] != "once" && args[0] != "worker") {
		return errors.New("usage: api maintain <once|worker>")
	}
	if cfg.Postgres.URL == "" {
		return errors.New("DATABASE_URL is required to run maintenance")
	}
	requireTLS := cfg.Env == config.EnvProduction
	dbPool, err := postgres.Open(ctx, cfg.Postgres, requireTLS)
	if err != nil {
		return err
	}
	defer dbPool.Close()

	svc, err := identity.NewMaintenanceService(dbPool, clock.System{}, log)
	if err != nil {
		return err
	}
	if args[0] == "once" {
		rep, err := svc.RunAll(ctx)
		if err != nil {
			return err
		}
		enc := json.NewEncoder(out)
		enc.SetIndent("", "  ")
		return enc.Encode(rep)
	}
	interval, err := maintenanceInterval()
	if err != nil {
		return err
	}
	runMaintenanceLoop(ctx, svc, interval, log)
	return nil
}

func maintenanceInterval() (time.Duration, error) {
	raw := os.Getenv("PAYPLAN_MAINTENANCE_INTERVAL")
	if raw == "" {
		return time.Hour, nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d < time.Second {
		return 0, errors.New("PAYPLAN_MAINTENANCE_INTERVAL must be a duration >= 1s")
	}
	return d, nil
}

func runMaintenanceLoop(ctx context.Context, svc *identity.MaintenanceService, interval time.Duration, log *slog.Logger) {
	runOnce := func() {
		if _, err := svc.RunAll(ctx); err != nil && !errors.Is(err, context.Canceled) {
			log.Error("maintenance cycle failed", "err", err)
		}
	}
	runOnce()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			runOnce()
		}
	}
}

func runMigrate(ctx context.Context, args []string, cfg config.Config, fsys fs.FS, out io.Writer) error {
	if len(args) != 1 || (args[0] != "up" && args[0] != "status") {
		return errors.New("usage: api migrate <up|status>")
	}
	if cfg.Postgres.URL == "" {
		return errors.New("DATABASE_URL is required to run migrations")
	}

	requireTLS := cfg.Env == config.EnvProduction
	dbPool, err := postgres.Open(ctx, cfg.Postgres, requireTLS)
	if err != nil {
		return err
	}
	defer dbPool.Close()

	migrator, err := postgres.NewMigrator(dbPool, fsys)
	if err != nil {
		return err
	}

	enc := json.NewEncoder(out)
	enc.SetIndent("", "  ")

	switch args[0] {
	case "up":
		res, upErr := migrator.Up(ctx)
		if upErr != nil {
			return upErr
		}
		return enc.Encode(res)
	case "status":
		report, stErr := migrator.Status(ctx)
		_ = enc.Encode(report)
		return stErr
	default:
		return errors.New("usage: api migrate <up|status>")
	}
}

// Simulation renders and discards messages. No recipient or secret leaves the process.
type simulatedDelivery struct{}

func (simulatedDelivery) Send(ctx context.Context, _ mailer.Message) error { return ctx.Err() }

func buildServer(cfg config.Config, db httpapi.ReadinessChecker, mig httpapi.MigrationChecker, client *redis.Client, log *slog.Logger) (*http.Server, error) {
	if (cfg.Env == config.EnvProduction || cfg.Redis.URL != "") && client == nil {
		return nil, errors.New("redis readiness check required")
	}
	key, err := config.LoadRateLimitKey(cfg.Env)
	if err != nil {
		return nil, err
	}
	limiter, err := redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "api", Scope: redis.LimitSubnet, Limit: cfg.Security.APIRequestsPerMinute, Window: time.Minute,
	}, key, log)
	if err != nil {
		return nil, err
	}
	reg, err := registrationDependencies(cfg, db, client, key, log)
	if err != nil {
		return nil, err
	}
	clk := clock.System{}
	access, err := tokens.Load(cfg.Env, clk)
	if err != nil {
		return nil, err
	}
	depsIdentity := identity.Dependencies{Clock: clk, Registration: reg, AccessTokens: access, RequireHTTPS: cfg.Env == config.EnvProduction}
	if reg.Store != nil {
		depsIdentity.Sessions, err = identity.NewSessionService(reg.Store, access, clk, client, log, cfg.Env)
		if err != nil {
			return nil, err
		}
		// No live provider may be attached during the residency hold.
		mail, err := mailer.Load(cfg.Env)
		if err != nil {
			return nil, err
		}
		if cfg.Env == config.EnvDevelopment || cfg.Env == config.EnvTesting {
			if mail == nil {
				mail, err = mailer.New(simulatedDelivery{}, "https://payplan.test")
				if err != nil {
					return nil, err
				}
			}
			actions, err := identity.NewEmailActionService(reg.Store, clk)
			if err != nil {
				return nil, err
			}
			depsIdentity.Email, err = identity.NewEmailDelivery(actions, mail)
			if err != nil {
				return nil, err
			}
		}
		if client != nil {
			if err := configureAuthentication(&depsIdentity, cfg, client, key, log); err != nil {
				return nil, err
			}
		}
	}
	identityMod, err := identity.NewModule(depsIdentity)
	if err != nil {
		return nil, err
	}

	deps := httpapi.Dependencies{
		Identity:       identityMod,
		Database:       db,
		Migrations:     mig,
		Logger:         log,
		Limiter:        limiter,
		AllowedOrigins: cfg.Security.AllowedOrigins,
		MaxBodyBytes:   cfg.MaxBodyBytes,
	}
	var adminDB *pgxpool.Pool
	if pool, ok := db.(*postgres.Pool); ok && pool != nil {
		adminDB = pool.Pool()
	}
	operators, err := admin.Load(adminDB)
	if err != nil {
		return nil, err
	}
	if operators != nil {
		if cfg.Security.TrustProxyHeaders {
			if err := operators.ValidateProxies(cfg.Security.TrustedProxies); err != nil {
				return nil, err
			}
		}
		if client == nil {
			return nil, errors.New("admin requires Redis")
		}
		adminCfg := cfg
		adminCfg.Security.RateLimitFailClosed = true
		deps.AdminLimiter, err = redis.NewRateLimiter(client, adminCfg, redis.RateLimitPolicy{
			Name: "admin", Scope: redis.LimitSubnet, Limit: 30, Window: time.Minute,
		}, key, log)
		if err != nil {
			return nil, err
		}
		deps.Admin = operators
		deps.Updates = operators.Updates
	}
	if client != nil {
		deps.Redis = client
	}
	if cfg.Security.TrustProxyHeaders {
		deps.TrustedProxies = cfg.Security.TrustedProxies
	}

	return &http.Server{
		Addr:    cfg.Addr,
		Handler: httpapi.NewRouter(deps),
		// net/http diagnostics can include raw peer addresses and transport input.
		ErrorLog:          stdlog.New(transportLog{log}, "", 0),
		ReadHeaderTimeout: cfg.ReadHeaderTimeout,
		ReadTimeout:       cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
		IdleTimeout:       cfg.IdleTimeout,
	}, nil
}

func configureAuthentication(deps *identity.Dependencies, cfg config.Config, client *redis.Client, key []byte, log *slog.Logger) error {
	cfg.Security.RateLimitFailClosed = true
	var err error
	deps.Passwords, err = identity.NewPasswordAuthenticator(deps.Registration.Store, client, cfg, key, log)
	if err != nil {
		return err
	}
	deps.Verification, err = identity.NewVerificationLimits(cfg, client, key, log)
	if err != nil {
		return err
	}
	deps.RefreshSubnet, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "refresh", Scope: redis.LimitSubnet, Limit: 60, Window: 5 * time.Minute,
	}, key, log)
	if err != nil {
		return err
	}
	deps.RefreshFamily, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "refresh", Scope: redis.LimitID, Limit: 30, Window: 5 * time.Minute,
	}, key, log)
	if err != nil {
		return err
	}
	deps.SessionLimit, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "sessions", Scope: redis.LimitID, Limit: 60, Window: time.Minute,
	}, key, log)
	if err != nil {
		return err
	}
	deps.Google, err = identity.NewGoogleAuthentication(cfg, client, deps.Clock, key, log)
	return err
}

func registrationDependencies(cfg config.Config, db httpapi.ReadinessChecker, client *redis.Client,
	key []byte, log *slog.Logger) (identity.Registration, error) {
	var reg identity.Registration
	pool, ok := db.(*postgres.Pool)
	if !ok || pool == nil {
		// Liveness-only servers have no writable identity store.
		return reg, nil
	}
	store, err := identity.NewStore(pool)
	if err != nil {
		return reg, err
	}
	reg.Store = store
	// Registration must not fall back to independent per-replica quotas.
	cfg.Security.RateLimitFailClosed = true
	reg.Subnet, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "register", Scope: redis.LimitSubnet, Limit: 5, Window: time.Hour,
	}, key, log)
	if err != nil {
		return reg, err
	}
	reg.Cooldown, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "register_cooldown", Scope: redis.LimitEmail, Limit: 1, Window: time.Minute,
	}, key, log)
	if err != nil {
		return reg, err
	}
	reg.Daily, err = redis.NewRateLimiter(client, cfg, redis.RateLimitPolicy{
		Name: "register", Scope: redis.LimitEmail, Limit: 3, Window: 24 * time.Hour,
	}, key, log)
	return reg, err
}

type transportLog struct{ logger *slog.Logger }

func (l transportLog) Write(p []byte) (int, error) {
	if l.logger != nil {
		l.logger.Warn("HTTP transport error")
	}
	return len(p), nil
}
