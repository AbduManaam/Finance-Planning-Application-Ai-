package identity

import (
	"context"
	"crypto/sha256"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/password"
)

type passwordCandidate struct {
	id      string
	digest  password.Digest
	updated time.Time
}

// A single indexed lookup covers missing, deleted and passwordless accounts.
// Never expose the stored PHC string to the caller.
func (s *Store) passwordCandidate(ctx context.Context, email string) (*passwordCandidate, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var c passwordCandidate
	var phc string
	err := s.db.QueryRow(ctx, `SELECT u.id,c.password_hash,c.password_updated_at FROM users u
		JOIN user_credentials c ON c.user_id=u.id
		WHERE u.email=$1 AND u.status <> 'deleted'`, email).Scan(&c.id, &phc, &c.updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, storeError(err)
	}
	c.digest, err = password.Parse(phc)
	if err != nil {
		// A corrupt credential must never authenticate or select the hash cost.
		return nil, nil
	}
	return &c, nil
}

// Only a password match can reach the status check. Revalidate under row
// locks after hashing, then commit the decision and its audit event together.
func (s *Store) finishAuthentication(ctx context.Context, email string, matched *passwordCandidate) (AuthenticatedIdentity, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var identity AuthenticatedIdentity
	decision := ErrInvalidCredentials
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		event, outcome := "login_failed", "denied"
		var target *string
		if matched != nil {
			phc, err := matched.digest.PHC()
			if err != nil {
				return err
			}
			var status string
			var verified bool
			var updated time.Time
			err = tx.QueryRow(ctx, `SELECT u.status,u.email_verified,c.password_updated_at
				FROM users u JOIN user_credentials c ON c.user_id=u.id
				WHERE u.id=$1 AND u.email=$2 AND c.password_hash=$3 AND u.status <> 'deleted'
				FOR UPDATE OF u,c`, matched.id, email, phc).Scan(&status, &verified, &updated)
			switch {
			case errors.Is(err, pgx.ErrNoRows):
				// Credential, address or account changed while verification ran.
			case err != nil:
				return err
			case status != "active":
				decision = ErrAccountBlocked
			case !verified:
				decision = ErrEmailNotVerified
			default:
				identity = AuthenticatedIdentity{UserID: matched.id, PasswordUpdatedAt: updated,
					credentialProof: credentialProof(matched.id, phc)}
				decision = nil
				event, outcome = "login_success", "success"
				target = &matched.id
			}
		}
		return auditAccount(ctx, tx, event, outcome, target)
	})
	if err != nil {
		return AuthenticatedIdentity{}, storeError(err)
	}
	return identity, decision
}

func auditAccount(ctx context.Context, tx pgx.Tx, event, outcome string, target *string) error {
	_, err := tx.Exec(ctx, `INSERT INTO security_audit_logs
			(actor_type,event_type,outcome,target_user_id) VALUES ('system',$1,$2,$3)`, event, outcome, target)
	return err
}

// Bind the internal proof to the exact verified credential, including when
// a writer accidentally replaces a password without advancing its revision.
func credentialProof(id, phc string) [32]byte {
	return sha256.Sum256([]byte(id + "\x00" + phc))
}
