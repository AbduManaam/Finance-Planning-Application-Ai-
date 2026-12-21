package identity

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// Lock even a first-time subject across instances. A hash collision can
// only delay unrelated work. Identity lookup always uses the exact sub.
func lockGoogleSubject(ctx context.Context, tx pgx.Tx, subject string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "google:"+subject)
	return err
}

func googleUser(ctx context.Context, tx pgx.Tx, id GoogleIdentity, locale *string, now time.Time, allowPending bool) (string, bool, error) {
	if err := lockGoogleSubject(ctx, tx, id.Subject); err != nil {
		return "", false, err
	}
	var user string
	err := tx.QueryRow(ctx, `SELECT user_id FROM oauth_identities
 WHERE provider='google' AND provider_subject=$1`, id.Subject).Scan(&user)
	if !errors.Is(err, pgx.ErrNoRows) {
		return user, false, err
	}

	// No link exists. Email can veto registration but can never select a user.
	if !id.AuthoritativeEmail && !allowPending {
		var conflict bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE email=$1)`, id.Email).Scan(&conflict); err != nil {
			return "", false, err
		}
		if conflict {
			return "", false, ErrEmailExists
		}
		return "", false, ErrEmailNotVerified
	}
	err = tx.QueryRow(ctx, `INSERT INTO users(email,email_verified,email_verified_at,preferred_locale)
 VALUES($1,$2,CASE WHEN $2 THEN $3::timestamptz END,COALESCE($4,'en')) ON CONFLICT(email) WHERE email IS NOT NULL
 DO NOTHING RETURNING id`, id.Email, id.AuthoritativeEmail, now, locale).Scan(&user)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, ErrEmailExists
	}
	if err != nil {
		return "", false, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO oauth_identities(user_id,provider,provider_subject,provider_email,provider_email_verified,linked_at)
 VALUES($1,'google',$2,$3,true,$4)`, user, id.Subject, id.Email, now)
	return user, true, err
}

// Called only after the verifier consumes the bound nonce. No network calls
// to Redis or Google hold database locks, and rollback never restores a nonce.
func (m *Module) createGoogle(ctx context.Context, id GoogleIdentity, device string, version, locale *string) (SessionTokens, loginProfile, error) {
	s := m.sessions
	fingerprint := s.fingerprint(device)
	if fingerprint == nil || id.Subject == "" || id.Email == "" {
		return SessionTokens{}, loginProfile{}, ErrInvalidCredentials
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var result SessionTokens
	var p loginProfile
	var pending EmailActionToken
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		user, created, err := googleUser(ctx, tx, id, locale, s.now(), m.Email != nil)
		if err != nil {
			return err
		}
		// Google's verified claim is recorded on the provider row. The local
		// address remains unverified until both independent proofs succeed.
		if created && !id.AuthoritativeEmail {
			pending, err = m.Email.actions.issueTx(ctx, tx, EmailVerification, User{ID: user, Email: id.Email})
			if err != nil {
				return err
			}
			return auditAccount(ctx, tx, "register", "success", &user)
		}
		a, err := lockUser(ctx, tx, user)
		if err != nil {
			return err
		}
		switch {
		case a.blocked:
			return ErrAccountBlocked
		case a.unverified:
			return ErrEmailNotVerified
		case !a.eligible:
			return ErrInvalidCredentials
		}
		// Recheck the exact binding under lock after discovery. Preserve both
		// email snapshots and the local profile even if Google's address changed.
		err = tx.QueryRow(ctx, `UPDATE oauth_identities SET last_login_at=$3
   WHERE user_id=$1 AND provider='google' AND provider_subject=$2 AND provider_email_verified
   RETURNING linked_at`, user, id.Subject, s.now()).Scan(&a.revision)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `SELECT id,email,email_verified,preferred_locale,created_at,
    EXISTS(SELECT 1 FROM user_credentials WHERE user_id=users.id) FROM users WHERE id=$1`, user).
			Scan(&p.ID, &p.Email, &p.Verified, &p.Locale, &p.Created, &p.Methods.Password)
		if err != nil {
			return err
		}
		p.Methods.Google = true
		f := family{user: user, method: "google"}
		result, err = s.startSession(ctx, tx, &f, fingerprint, version, a.revision)
		if err != nil {
			return err
		}
		if created {
			if err := f.audit(ctx, tx, "register", "success"); err != nil {
				return err
			}
		}
		return f.audit(ctx, tx, "google_login", "success")
	})
	if err == nil {
		if pending.raw != "" {
			m.sendVerification(ctx, pending)
			return SessionTokens{}, loginProfile{}, ErrEmailNotVerified
		}
		return result, p, nil
	}
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		err = ErrInvalidCredentials
	case errors.Is(err, ErrInvalidCredentials), errors.Is(err, ErrAccountBlocked), errors.Is(err, ErrEmailNotVerified), errors.Is(err, ErrEmailExists):
	default:
		s.log.WarnContext(ctx, "google_login", "outcome", "error")
		return SessionTokens{}, loginProfile{}, storeError(err)
	}
	// Record denials independently of the rolled-back transaction.
	if _, auditErr := s.store.db.Exec(ctx, `INSERT INTO security_audit_logs(actor_type,event_type,outcome)
 VALUES ('system','google_login','denied')`); auditErr != nil {
		return SessionTokens{}, loginProfile{}, storeError(auditErr)
	}
	return SessionTokens{}, loginProfile{}, err
}
