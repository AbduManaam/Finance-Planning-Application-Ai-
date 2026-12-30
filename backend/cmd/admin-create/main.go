// Command admin-create provisions a separate operator from a private stdin pipe.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"payplan/backend/internal/admin"
	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/postgres"
)

func main() {
	if run() != nil {
		fmt.Fprintln(os.Stderr, "Admin provisioning failed. Check configuration, input and authenticator code.")
		os.Exit(1)
	}
	fmt.Println("Admin provisioned. Sign in with the next authenticator code.")
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	data, err := io.ReadAll(io.LimitReader(os.Stdin, 4097))
	defer clear(data)
	if err != nil || len(data) > 4096 {
		return errors.New("invalid input")
	}
	var e admin.Enrollment
	if err = json.Unmarshal(data, &e); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	db, err := postgres.Open(ctx, cfg.Postgres, cfg.Env == config.EnvProduction)
	if err != nil {
		return err
	}
	defer db.Close()
	m, err := admin.Load(db.Pool())
	if err != nil || m == nil {
		return errors.New("admin disabled")
	}
	return m.Provision(ctx, e)
}
