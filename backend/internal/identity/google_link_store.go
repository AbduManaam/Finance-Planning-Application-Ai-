package identity

import (
	"context"
	"crypto/hmac"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
)

// Link and sign-in take the same subject lock. Serialise competing subjects
// for one account on the user row before touching any credential or session.
func (s *SessionService) linkGoogle(ctx context.Context, auth AuthContext, id GoogleIdentity, email string, match *passwordCandidate) (loginProfile, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var profile loginProfile
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		if err := lockGoogleSubject(ctx, tx, id.Subject); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `SELECT id,email,email_verified,preferred_locale,created_at FROM users
    WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, auth.UserID).
			Scan(&profile.ID, &profile.Email, &profile.Verified, &profile.Locale, &profile.Created)
		if err != nil {
			return err
		}
		if profile.Email != email {
			return ErrInvalidCredentials
		}
		if err := s.lockLinkGrant(ctx, tx, auth, match); err != nil {
			return err
		}

		// Neither an email match nor a Google assertion can verify the local
		// account. The password account must already have independent inbox proof.
		var occupied bool
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM oauth_identities
   WHERE provider='google' AND (user_id=$1 OR provider_subject=$2))`, auth.UserID, id.Subject).Scan(&occupied)
		if err != nil {
			return err
		}
		if occupied {
			return httpapi.ErrGoogleAlreadyLinked
		}
		if profile.Email != id.Email {
			return httpapi.ErrEmailMismatch
		}
		now := s.now()
		if !id.freshForLink(now) {
			return httpapi.ErrInvalidGoogleToken
		}
		tag, err := tx.Exec(ctx, `INSERT INTO oauth_identities
    (user_id,provider,provider_subject,provider_email,provider_email_verified,linked_at)
    VALUES($1,'google',$2,$3,true,$4) ON CONFLICT DO NOTHING`, auth.UserID, id.Subject, id.Email, now)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return httpapi.ErrGoogleAlreadyLinked
		}
		f := family{user: auth.UserID, device: auth.DeviceID, id: auth.SessionID}
		return f.audit(ctx, tx, "google_linked", "success")
	})
	switch {
	case err == nil:
		profile.Methods.Password = true
		profile.Methods.Google = true
		return profile, nil
	case errors.Is(err, pgx.ErrNoRows):
		err = httpapi.ErrRevoked
	case errors.Is(err, ErrInvalidCredentials), errors.Is(err, ErrAccountBlocked), errors.Is(err, ErrEmailNotVerified),
		errors.Is(err, ErrSessionExpired), errors.Is(err, httpapi.ErrExpired), errors.Is(err, httpapi.ErrRevoked),
		errors.Is(err, httpapi.ErrUnauthorized), errors.Is(err, httpapi.ErrGoogleAlreadyLinked),
		errors.Is(err, httpapi.ErrEmailMismatch), errors.Is(err, httpapi.ErrInvalidGoogleToken):
	default:
		err = storeError(err)
	}
	return loginProfile{}, err
}

// The bearer middleware ran before Google verification and Argon2id. Repeat
// the grant checks under locks in B07 order, including the exact PHC proof.
func (s *SessionService) lockLinkGrant(ctx context.Context, tx pgx.Tx, auth AuthContext, match *passwordCandidate) error {
	a, err := lockAccount(ctx, tx, auth.UserID, "password")
	if err != nil {
		return err
	}
	if a.blocked {
		return ErrAccountBlocked
	}
	if a.unverified {
		return ErrEmailNotVerified
	}
	if !a.eligible || match == nil || match.id != auth.UserID || !match.updated.Equal(a.revision) {
		return ErrInvalidCredentials
	}
	phc, err := match.digest.PHC()
	if err != nil {
		return ErrInvalidCredentials
	}
	proof := credentialProof(auth.UserID, phc)
	if !hmac.Equal(proof[:], a.proof[:]) {
		return ErrInvalidCredentials
	}
	var active bool
	err = tx.QueryRow(ctx, `SELECT is_active AND revoked_at IS NULL FROM devices
  WHERE id=$1 AND user_id=$2 FOR SHARE`, auth.DeviceID, auth.UserID).Scan(&active)
	if err != nil {
		return err
	}
	if !active {
		return httpapi.ErrRevoked
	}
	var created, deadline time.Time
	var method string
	err = tx.QueryRow(ctx, `SELECT created_at,expires_at,auth_method FROM user_sessions
  WHERE id=$1 AND user_id=$2 AND device_id=$3 AND revoked_at IS NULL FOR SHARE`,
		auth.SessionID, auth.UserID, auth.DeviceID).Scan(&created, &deadline, &method)
	if err != nil {
		return err
	}
	if err := s.checkSessionTime(created, deadline, auth.IssuedAt, auth.ExpiresAt); err != nil {
		return err
	}
	if method == "google" {
		return httpapi.ErrGoogleAlreadyLinked
	}
	if method != "password" || a.revision.After(created) {
		return httpapi.ErrRevoked
	}
	return nil
}
