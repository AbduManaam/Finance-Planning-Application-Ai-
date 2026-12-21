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
	Verification                 *VerificationLimits
	Email                        *EmailDelivery
	Clock                        clock.Clock
	RequireHTTPS                 bool
	Registration                 Registration
	AccessTokens                 *tokens.Service
	Sessions                     *SessionService
	Passwords                    *PasswordAuthenticator
	Google                       *GoogleAuthentication
	RefreshSubnet, RefreshFamily httpapi.RateLimiter
}

// Module encapsulates the identity module's wired components and HTTP mount point.
type Module struct {
	verification                 *VerificationLimits
	Email                        *EmailDelivery
	clock                        clock.Clock
	requireHTTPS                 bool
	registration                 Registration
	accessTokens                 *tokens.Service
	sessions                     *SessionService
	passwords                    *PasswordAuthenticator
	google                       *GoogleAuthentication
	refreshSubnet, refreshFamily httpapi.RateLimiter
	hash                         func(context.Context, []byte) (password.Digest, error)
}

// NewModule validates dependencies and constructs an identity Module.
func NewModule(deps Dependencies) (*Module, error) {
	if deps.Clock == nil {
		return nil, errors.New("identity: clock is required")
	}
	return &Module{Email: deps.Email, verification: deps.Verification, clock: deps.Clock, requireHTTPS: deps.RequireHTTPS, registration: deps.Registration,
		accessTokens: deps.AccessTokens, sessions: deps.Sessions, passwords: deps.Passwords, google: deps.Google,
		refreshSubnet: deps.RefreshSubnet, refreshFamily: deps.RefreshFamily, hash: password.Hash}, nil
}

// MountRoutes attaches identity route groups under the versioned API router.
func (m *Module) MountRoutes(r chi.Router) {
	r.Route("/auth", func(auth chi.Router) {
		auth.Post("/register", m.register)
		auth.Post("/verify-email", m.verifyEmail)
		auth.Post("/resend-verification", m.resendVerification)
		auth.Post("/forgot-password", m.forgotPassword)
		auth.Post("/reset-password", m.resetPassword)
		auth.Post("/login", m.login)
		auth.Post("/google/nonce", m.googleNonce)
		auth.Post("/google", m.googleLogin)
		auth.Post("/refresh", m.refresh)
	})
	r.Route("/account", func(account chi.Router) {
		account.Use(m.UserAuth)
		account.Post("/link-google/nonce", m.googleLinkNonce)
		account.Post("/link-google", m.googleLink)
	})
}
