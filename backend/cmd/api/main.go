// Command api runs the PayPlan backend HTTP server and explicit CLI tasks.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/postgres"
	"payplan/backend/internal/platform/redis"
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
	return fmt.Errorf("unknown command %q (usage: api [serve | migrate <up|status>])", args[0])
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

	var redisCheck httpapi.ReadinessChecker
	if cfg.Redis.URL != "" {
		client, err := redis.New(cfg.Redis, cfg.Env)
		if err != nil {
			return err
		}
		defer func() {
			if err := client.Close(); err != nil {
				log.Warn("redis shutdown failed", "err", err)
			}
		}()
		redisCheck = client
		if err := client.Ping(context.Background()); err != nil {
			log.Warn("redis unavailable, readiness degraded", "err", err)
		} else {
			log.Info("redis connected", "redis", cfg.Redis)
		}
	}

	srv, err := buildServer(cfg, dbPool, migChecker, redisCheck)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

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
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	log.Info("shutting down")
	return srv.Shutdown(shutdownCtx)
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

func buildServer(cfg config.Config, db httpapi.ReadinessChecker, mig httpapi.MigrationChecker, redisCheck httpapi.ReadinessChecker) (*http.Server, error) {
	if (cfg.Env == config.EnvProduction || cfg.Redis.URL != "") && redisCheck == nil {
		return nil, errors.New("redis readiness check required")
	}
	clk := clock.System{}
	identityMod, err := identity.NewModule(identity.Dependencies{Clock: clk})
	if err != nil {
		return nil, err
	}

	handler := httpapi.NewRouter(httpapi.Dependencies{
		Identity:   identityMod,
		Database:   db,
		Migrations: mig,
		Redis:      redisCheck,
	})

	return &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: cfg.ReadHeaderTimeout,
		ReadTimeout:       cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
		IdleTimeout:       cfg.IdleTimeout,
	}, nil
}
