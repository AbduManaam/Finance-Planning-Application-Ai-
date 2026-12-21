// Package identity owns PayPlan user account and session boundaries.
//
// Internal sub-layers (domain, service, ports, persistence, HTTP handlers)
// are added in subsequent backend milestones with strict inward dependencies.
package identity

import (
	"context"
	"errors"

	"github.com/go-chi/chi/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/clock"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/tokens"
)

// Dependencies lists the collaborators required to construct the identity module.
type Dependencies struct {
	Clock                        clock.Clock
	RequireHTTPS                 bool
	Registration                 Registration
	AccessTokens                 *tokens.Service
	Sessions                     *SessionService
	Passwords                    *PasswordAuthenticator
	RefreshSubnet, RefreshFamily httpapi.RateLimiter
}

// Module encapsulates the identity module's wired components and HTTP mount point.
type Module struct {
	clock                        clock.Clock
	requireHTTPS                 bool
	registration                 Registration
	accessTokens                 *tokens.Service
	sessions                     *SessionService
	passwords                    *PasswordAuthenticator
	refreshSubnet, refreshFamily httpapi.RateLimiter
	hash                         func(context.Context, []byte) (password.Digest, error)
}

// NewModule validates dependencies and constructs an identity Module.
func NewModule(deps Dependencies) (*Module, error) {
	if deps.Clock == nil {
		return nil, errors.New("identity: clock is required")
	}
	return &Module{clock: deps.Clock, requireHTTPS: deps.RequireHTTPS, registration: deps.Registration,
		accessTokens: deps.AccessTokens, sessions: deps.Sessions, passwords: deps.Passwords,
		refreshSubnet: deps.RefreshSubnet, refreshFamily: deps.RefreshFamily, hash: password.Hash}, nil
}

// MountRoutes attaches identity route groups under the versioned API router.
func (m *Module) MountRoutes(r chi.Router) {
	r.Route("/auth", func(auth chi.Router) {
		auth.Post("/register", m.register)
		auth.Post("/login", m.login)
		auth.Post("/refresh", m.refresh)
	})
	r.Route("/account", func(account chi.Router) { account.Use(m.UserAuth) })
}
