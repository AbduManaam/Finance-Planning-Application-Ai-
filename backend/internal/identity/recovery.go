package identity

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/platform/password"
)

// A recoverable account already has a password. Never activate a second
// credential while reclaiming an unverified registration.
const recoverableAccount = `u.status='active' AND u.blocked_at IS NULL AND u.deleted_at IS NULL
 AND (u.email_verified OR NOT EXISTS (SELECT 1 FROM oauth_identities o WHERE o.user_id=u.id))`

func (s *EmailActionService) issueRecovery(ctx context.Context, email string) (EmailActionToken, error) {
	var pending EmailActionToken
	err := s.transact(ctx, func(ctx context.Context, tx pgx.Tx) error {
		var user User
		err := tx.QueryRow(ctx, `SELECT u.id,u.email FROM users u JOIN user_credentials c ON c.user_id=u.id
   WHERE u.email=$1 AND `+recoverableAccount+` FOR UPDATE OF u`, email).Scan(&user.ID, &user.Email)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidEmailAction
		}
		if err != nil {
			return err
		}
		pending, err = s.issueTx(ctx, tx, PasswordRecovery, user)
		if err != nil {
			return err
		}
		return auditAccount(ctx, tx, "password_reset_requested", "success", &user.ID)
	})
	if err != nil {
		return EmailActionToken{}, err
	}
	return pending, nil
}

type recoveryTarget struct {
	owner      User
	event      uuid.UUID
	credential password.Digest
	revision   time.Time
}

// Filter invalid actions before spending Argon2 capacity. No connection is
// held during password work. Consume repeats the binding checks under locks.
func (s *EmailActionService) recoveryTarget(ctx context.Context, raw string) (recoveryTarget, error) {
	hash, ok := opaqueTokenHash(raw)
	if !ok {
		return recoveryTarget{}, ErrInvalidEmailAction
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var t recoveryTarget
	var phc string
	err := s.store.db.QueryRow(ctx, `SELECT a.id,u.id,u.email,c.password_hash,c.password_updated_at
 FROM email_action_tokens a JOIN users u ON u.id=a.user_id AND u.email=a.target_email
 JOIN user_credentials c ON c.user_id=u.id
 WHERE a.token_hash=$1 AND a.purpose='password_reset' AND a.used_at IS NULL AND a.revoked_at IS NULL
 AND a.created_at <= $2 AND a.expires_at > $2 AND c.password_updated_at <= a.created_at
 AND `+recoverableAccount, hash[:], s.now()).Scan(&t.event, &t.owner.ID, &t.owner.Email, &phc, &t.revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return recoveryTarget{}, ErrInvalidEmailAction
	}
	if err != nil {
		return recoveryTarget{}, storeError(err)
	}
	t.credential, err = password.Parse(phc)
	if err != nil {
		return recoveryTarget{}, ErrInvalidEmailAction
	}
	return t, nil
}

// Consume locks the user first, serialising with login, Google linking and
// refresh. Retain refresh lineage. Every descendant requires a live family.
func (s *EmailActionService) replacePassword(ctx context.Context, raw string, t recoveryTarget, next password.Digest) (time.Time, error) {
	old, err := t.credential.PHC()
	if err != nil {
		return time.Time{}, err
	}
	phc, err := next.PHC()
	if err != nil {
		return time.Time{}, err
	}
	var now time.Time
	err = s.Consume(ctx, PasswordRecovery, raw, &t.owner, func(ctx context.Context, tx pgx.Tx, owner User) error {
		now = s.now()
		tag, err := tx.Exec(ctx, `UPDATE user_credentials c SET password_hash=$2,password_updated_at=$3
    FROM users u WHERE u.id=$1 AND c.user_id=u.id AND c.password_updated_at=$4
    AND c.password_hash=$5 AND `+recoverableAccount, owner.ID, phc, now, t.revision, old)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ErrInvalidEmailAction
		}
		if _, err = tx.Exec(ctx, `UPDATE users SET email_verified=true,
    email_verified_at=COALESCE(email_verified_at,$2),updated_at=$2 WHERE id=$1`, owner.ID, now); err != nil {
			return err
		}
		if err = revokePending(ctx, tx, owner.ID, EmailVerification, now); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE user_sessions SET revoked_at=$2,revoked_reason='password_reset'
   WHERE user_id=$1 AND revoked_at IS NULL`, owner.ID, now); err != nil {
			return err
		}
		if !owner.EmailVerified {
			if err = auditAccount(ctx, tx, "email_verified", "success", &owner.ID); err != nil {
				return err
			}
		}
		return auditAccount(ctx, tx, "password_reset_completed", "success", &owner.ID)
	})
	if err != nil {
		return time.Time{}, err
	}
	return now, nil
}
