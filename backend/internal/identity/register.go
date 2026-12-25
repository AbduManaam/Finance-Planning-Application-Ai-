package identity

import (
	"context"
	"errors"
	"net/http"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
)

// Registration holds the shared, process-lifetime registration dependencies.
type Registration struct {
	Store                   *Store
	Subnet, Cooldown, Daily httpapi.RateLimiter

	// B09 may persist a verification challenge for a new account in this
	// transaction. No delivery or other external side effects before commit.
	// Nil leaves the account unverified without creating a token.
	PrepareVerification func(context.Context, pgx.Tx, User) error
}

type registerInput struct {
	Email    *string `json:"email"`
	Password *string `json:"password"`
	Locale   *string `json:"preferred_locale"`
}

func validatedEmail(raw string) (string, error) {
	if len(raw) > 320*utf8.UTFMax || utf8.RuneCountInString(raw) > 320 {
		return "", ErrInvalidEmail
	}
	email, err := CanonicalEmail(raw)
	if err != nil || !httpapi.EmailFormat(email) {
		return "", ErrInvalidEmail
	}
	return email, nil
}

func validateEmailField(v *httpapi.Validator, field *string) {
	v.String("email", field, httpapi.StringRule{
		Required: true, Min: 3, Max: 320,
		Format: func(raw string) bool {
			email, err := validatedEmail(raw)
			if err != nil {
				return false
			}
			// Quotas and persistence must use exactly the same canonical address.
			*field = email
			return true
		},
	})
}

func (in registerInput) Validate(v *httpapi.Validator) {
	validateEmailField(v, in.Email)
	v.String("password", in.Password, httpapi.StringRule{Required: true, Min: 10, Max: 128})
	v.String("preferred_locale", in.Locale, httpapi.StringRule{OneOf: []string{"en", "ml", "hi"}})
}

func (m *Module) register(w http.ResponseWriter, r *http.Request) {
	in, err := httpapi.DecodeJSON[registerInput](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	reg := m.registration
	ip := httpapi.ClientIP(r.Context())
	if reg.Store == nil || !ip.IsValid() {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	email := *in.Email
	if !httpapi.AllowRequest(w, r, reg.Subnet, ip.String()) ||
		!httpapi.AllowRequest(w, r, reg.Cooldown, email) ||
		!httpapi.AllowRequest(w, r, reg.Daily, email) {
		return
	}

	// Always do the same expensive work before learning if the email exists.
	// Duplicate accounts (including Google-only) must never be changed.
	plaintext := []byte(*in.Password)
	*in.Password = ""
	digest, err := m.hash(r.Context(), plaintext)
	clear(plaintext)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	locale := "en"
	if in.Locale != nil {
		locale = *in.Locale
	}
	var pending EmailActionToken
	if m.Email != nil {
		prepare := reg.PrepareVerification
		reg.PrepareVerification = func(ctx context.Context, tx pgx.Tx, user User) error {
			if prepare != nil {
				if err := prepare(ctx, tx, user); err != nil {
					return err
				}
			}
			var issueErr error
			pending, issueErr = m.Email.actions.issueTx(ctx, tx, EmailVerification, user)
			return issueErr
		}
	}
	_, err = reg.Store.createWithPassword(r.Context(), email, locale, digest, reg.finish)
	if err == nil && pending.raw != "" {
		m.sendVerification(r.Context(), pending)
	}
	if err != nil && !errors.Is(err, ErrEmailExists) {
		httpapi.WriteError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusAccepted, struct {
		Message string `json:"message"`
	}{"Registration request accepted."})
}

func (reg Registration) finish(ctx context.Context, tx pgx.Tx, created *User) error {
	// Anonymous attempts never include the email, IP, headers or submitted data.
	var target *string
	outcome := "denied"
	if created != nil {
		if reg.PrepareVerification != nil {
			if err := reg.PrepareVerification(ctx, tx, *created); err != nil {
				return err
			}
		}
		target = &created.ID
		outcome = "success"
	}
	_, err := tx.Exec(ctx, `INSERT INTO security_audit_logs
		(actor_type,event_type,outcome,target_user_id) VALUES ('system','register',$1,$2)`, outcome, target)
	return err
}
