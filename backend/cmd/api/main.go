// Command api runs the PayPlan backend HTTP server.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"payplan/backend/internal/auth"
	"payplan/backend/internal/config"
	"payplan/backend/internal/httpapi"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(log); err != nil {
		log.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	var authentication *auth.Handler
	if os.Getenv("PAYPLAN_AUTH_ENABLED") == "true" {
		startup, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		authentication, err = auth.Open(startup, auth.Config{
			DatabaseURL: os.Getenv("PAYPLAN_DATABASE_URL"), RedisURL: os.Getenv("PAYPLAN_REDIS_URL"),
			JWTKey: os.Getenv("PAYPLAN_JWT_KEY"), HMACKey: os.Getenv("PAYPLAN_PHONE_HMAC_KEY"),
			GoogleClientID: os.Getenv("PAYPLAN_GOOGLE_CLIENT_ID"),
			MSG91Key:       os.Getenv("PAYPLAN_MSG91_AUTH_KEY"), MSG91Template: os.Getenv("PAYPLAN_MSG91_TEMPLATE_ID"),
		})
		if err != nil {
			return err
		}
		defer authentication.Close()
	}
	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           httpapi.NewRouter(authentication),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.Addr)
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
