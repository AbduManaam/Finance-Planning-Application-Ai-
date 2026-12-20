// Package identity owns PayPlan user account and session boundaries.
//
// Internal sub-layers (domain, service, ports, persistence, HTTP handlers)
// are added in subsequent backend milestones with strict inward dependencies.
package identity

import (
	"context"
	"errors"

	"github.com/go-chi/chi/v5"

	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/password"
)

// Dependencies lists the collaborators required to construct the identity module.
type Dependencies struct {
	Clock        clock.Clock
	Registration Registration
}

// Module encapsulates the identity module's wired components and HTTP mount point.
type Module struct {
	clock        clock.Clock
	registration Registration
	hash         func(context.Context, []byte) (password.Digest, error)
}

// NewModule validates dependencies and constructs an identity Module.
func NewModule(deps Dependencies) (*Module, error) {
	if deps.Clock == nil {
		return nil, errors.New("identity: clock is required")
	}
	return &Module{clock: deps.Clock, registration: deps.Registration, hash: password.Hash}, nil
}

// MountRoutes attaches identity route groups under the versioned API router.
func (m *Module) MountRoutes(r chi.Router) {
	r.Route("/auth", func(auth chi.Router) {
		auth.Post("/register", m.register)
	})
	r.Route("/account", func(chi.Router) {})
}
