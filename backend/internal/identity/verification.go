package identity

import (
	"context"
	"crypto/hmac"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Keep challenges for verification separate from login and linking. Only the
// hash of the entire binding plus the random handle reaches Redis.
func (v *GoogleVerifier) verificationBinding(device, raw string) string {
	hash := challengeHash(raw)
	return "google/verify-email/android/v1\x00" + v.audience + "\x00" + strings.ToLower(device) + "\x00" + string(hash[:])
}

// Discover only the password lookup key. Consume checks the complete action
// again after Argon2id and after locking the current account.
func (s *EmailActionService) verificationTarget(ctx context.Context, raw string) (User, error) {
	hash, ok := opaqueTokenHash(raw)
	if !ok {
		return User{}, ErrInvalidEmailAction
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var owner User
	err := s.store.db.QueryRow(ctx, `SELECT user_id,target_email FROM email_action_tokens
 WHERE token_hash=$1 AND purpose='email_verify' AND used_at IS NULL AND revoked_at IS NULL
 AND created_at <= $2 AND expires_at > $2`, hash[:], s.now()).Scan(&owner.ID, &owner.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrInvalidEmailAction
	}
	if err != nil {
		return User{}, storeError(err)
	}
	return owner, nil
}

type registrationProof struct {
	password *passwordCandidate
	google   *GoogleIdentity
}

// Consume already holds the user and action locks. Only single-method pending
// registrations are supported. Never activate a second, unproven credential.
func (p registrationProof) check(ctx context.Context, tx pgx.Tx, owner User, now time.Time) error {
	if c := p.password; c != nil && p.google == nil && c.id == owner.ID {
		account, err := lockAccount(ctx, tx, owner.ID, "password")
		if err != nil {
			return err
		}
		phc, err := c.digest.PHC()
		if err != nil {
			return err
		}
		proof := credentialProof(c.id, phc)
		if !account.revision.Equal(c.updated) || !hmac.Equal(proof[:], account.proof[:]) {
			return ErrInvalidEmailAction
		}
		var linked bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM oauth_identities WHERE user_id=$1)`, owner.ID).Scan(&linked); err != nil {
			return err
		}
		if linked {
			return ErrInvalidEmailAction
		}
		return nil
	}
	if g := p.google; g != nil && p.password == nil && g.Email == owner.Email && g.freshForLink(now) {
		var matched bool
		err := tx.QueryRow(ctx, `SELECT true FROM oauth_identities
   WHERE user_id=$1 AND provider='google' AND provider_subject=$2 AND provider_email=$3
   AND provider_email_verified AND NOT EXISTS(SELECT 1 FROM user_credentials WHERE user_id=$1)
   FOR SHARE`, owner.ID, g.Subject, owner.Email).Scan(&matched)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidEmailAction
		}
		return err
	}
	return ErrInvalidEmailAction
}

func (s *EmailActionService) confirm(ctx context.Context, raw string, proof registrationProof) error {
	return s.Consume(ctx, EmailVerification, raw, nil, func(ctx context.Context, tx pgx.Tx, owner User) error {
		if err := proof.check(ctx, tx, owner, s.now()); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `UPDATE users SET email_verified=true,email_verified_at=$3,updated_at=$3
   WHERE id=$1 AND email=$2 AND NOT email_verified`, owner.ID, owner.Email, s.now())
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ErrInvalidEmailAction
		}
		return auditAccount(ctx, tx, "email_verified", "success", &owner.ID)
	})
}
