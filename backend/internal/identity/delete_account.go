package identity

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/postgres"
)

type deleteNonceRequest struct{}

func (deleteNonceRequest) Validate(*httpapi.Validator) {}

type deleteAccountRequest struct {
	Confirm     *bool   `json:"confirm"`
	Password    *string `json:"current_password"`
	GoogleToken *string `json:"google_id_token"`
	ChallengeID *string `json:"challenge_id"`
}

func (in deleteAccountRequest) Validate(v *httpapi.Validator) {
	v.Required("confirm", in.Confirm != nil && *in.Confirm)
	hasPass := in.Password != nil
	hasGoogle := in.GoogleToken != nil
	hasChallenge := in.ChallengeID != nil
	if hasPass {
		v.String("current_password", in.Password, httpapi.StringRule{Required: true, Min: 1, Max: 128})
	}
	if hasGoogle {
		v.String("google_id_token", in.GoogleToken, httpapi.StringRule{Required: true, Min: 20, Max: 8192})
		v.String("challenge_id", in.ChallengeID, httpapi.StringRule{Required: true, Format: validChallengePart})
	} else if hasChallenge {
		v.String("google_id_token", in.GoogleToken, httpapi.StringRule{Required: true, Min: 20, Max: 8192})
	}
	if (!hasPass && !hasGoogle) || (hasPass && (hasGoogle || hasChallenge)) {
		v.Required("current_password", false)
	}
}

type deletionResponse struct {
	RequestID string    `json:"deletion_request_id"`
	Status    string    `json:"status"`
	DueAt     time.Time `json:"due_at"`
}

type deleteProof struct {
	password *passwordCandidate
	google   *GoogleIdentity
}

func (m *Module) googleDeleteNonce(w http.ResponseWriter, r *http.Request) {
	auth, ok := FromContext(r.Context())
	if !ok || auth.UserID == "" || auth.SessionID == "" || auth.DeviceID == "" {
		httpapi.WriteError(w, r, httpapi.ErrUnauthorized)
		return
	}
	if !m.googleReady(w, r) {
		return
	}
	if _, err := httpapi.DecodeJSON[deleteNonceRequest](r); err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	verifier := m.google.verifier
	c, err := verifier.issueChallenge(r.Context(), verifier.deleteBinding(auth))
	if err != nil {
		httpapi.WriteError(w, r, postgres.ErrUnavailable)
		return
	}
	writeGoogleChallenge(w, r, c)
}

func (m *Module) deleteAccount(w http.ResponseWriter, r *http.Request) {
	auth, ok := FromContext(r.Context())
	if !ok || auth.UserID == "" || auth.SessionID == "" || auth.DeviceID == "" {
		grantError(w, r, httpapi.ErrUnauthorized)
		return
	}
	in, err := httpapi.DecodeJSON[deleteAccountRequest](r)
	if err != nil {
		httpapi.WriteError(w, r, err)
		return
	}
	resp, err := m.verifyAndDeleteAccount(r, auth, in)
	if err != nil {
		m.sessions.log.InfoContext(r.Context(), "account_deletion", "outcome", "denied")
		if errors.Is(err, httpapi.ErrRevoked) || errors.Is(err, httpapi.ErrExpired) || errors.Is(err, ErrSessionExpired) {
			w.Header().Set("WWW-Authenticate", challengeRealm+`, error="invalid_token"`)
		}
		authError(w, r, err)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusAccepted, resp)
}

func (m *Module) verifyAndDeleteAccount(r *http.Request, auth AuthContext, in deleteAccountRequest) (deletionResponse, error) {
	ctx := r.Context()
	var proof deleteProof
	if in.Password != nil {
		if m.passwords == nil {
			return deletionResponse{}, postgres.ErrUnavailable
		}
		user, err := m.sessions.store.UserByID(ctx, auth.UserID)
		if errors.Is(err, ErrUserNotFound) {
			return deletionResponse{}, httpapi.ErrRevoked
		}
		if err != nil {
			return deletionResponse{}, err
		}
		secret := []byte(*in.Password)
		*in.Password = ""
		candidate, err := m.passwords.checkPassword(ctx, httpapi.ClientIP(ctx), user.Email, secret)
		clear(secret)
		if err != nil {
			return deletionResponse{}, err
		}
		if candidate == nil || candidate.id != auth.UserID {
			return deletionResponse{}, ErrInvalidCredentials
		}
		proof.password = candidate
	} else {
		if m.google == nil || m.google.verifier == nil {
			return deletionResponse{}, postgres.ErrUnavailable
		}
		id, err := m.google.verifier.verifyChallenge(ctx, *in.GoogleToken, *in.ChallengeID, m.google.verifier.deleteBinding(auth))
		if errors.Is(err, ErrGoogleToken) {
			return deletionResponse{}, httpapi.ErrInvalidGoogleToken
		}
		if err != nil {
			return deletionResponse{}, postgres.ErrUnavailable
		}
		if !id.freshForLink(m.clock.Now()) {
			return deletionResponse{}, httpapi.ErrInvalidGoogleToken
		}
		proof.google = &id
	}
	return m.sessions.deleteAccount(ctx, auth, proof)
}

func (s *SessionService) deleteAccount(ctx context.Context, auth AuthContext, proof deleteProof) (deletionResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var resp deletionResponse
	var at time.Time
	err := pgx.BeginFunc(ctx, s.store.db, func(tx pgx.Tx) error {
		var blocked, verified, deleted bool
		err := tx.QueryRow(ctx, `SELECT status='blocked' OR blocked_at IS NOT NULL, email_verified,
  status='deleted' OR deleted_at IS NOT NULL
  FROM users WHERE id=$1 FOR UPDATE`, auth.UserID).Scan(&blocked, &verified, &deleted)
		switch {
		case errors.Is(err, pgx.ErrNoRows) || deleted:
			return httpapi.ErrRevoked
		case err != nil:
			return err
		case blocked:
			return ErrAccountBlocked
		case !verified:
			return ErrEmailNotVerified
		}

		var active bool
		err = tx.QueryRow(ctx, `SELECT is_active AND revoked_at IS NULL FROM devices
  WHERE id=$1 AND user_id=$2 FOR SHARE`, auth.DeviceID, auth.UserID).Scan(&active)
		if errors.Is(err, pgx.ErrNoRows) || !active {
			return httpapi.ErrRevoked
		}
		if err != nil {
			return err
		}

		var created, deadline time.Time
		err = tx.QueryRow(ctx, `SELECT created_at,expires_at FROM user_sessions
  WHERE id=$1 AND user_id=$2 AND device_id=$3 AND revoked_at IS NULL FOR SHARE`,
			auth.SessionID, auth.UserID, auth.DeviceID).Scan(&created, &deadline)
		if errors.Is(err, pgx.ErrNoRows) {
			return httpapi.ErrRevoked
		}
		if err != nil {
			return err
		}
		if err = s.checkSessionTime(created, deadline, auth.IssuedAt, auth.ExpiresAt); err != nil {
			return err
		}

		if proof.password != nil {
			a, err := lockAccount(ctx, tx, auth.UserID, "password")
			if err != nil {
				return err
			}
			if !a.eligible || !proof.password.updated.Equal(a.revision) {
				return ErrInvalidCredentials
			}
			phc, err := proof.password.digest.PHC()
			if err != nil {
				return ErrInvalidCredentials
			}
			expected := credentialProof(auth.UserID, phc)
			if !hmac.Equal(expected[:], a.proof[:]) {
				return ErrInvalidCredentials
			}
		} else if proof.google != nil {
			var linked bool
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM oauth_identities
  WHERE user_id=$1 AND provider='google' AND provider_subject=$2)`, auth.UserID, proof.google.Subject).Scan(&linked)
			if err != nil {
				return err
			}
			if !linked {
				return httpapi.ErrInvalidGoogleToken
			}
		} else {
			return ErrInvalidCredentials
		}

		for _, stmt := range []string{
			`DELETE FROM user_credentials WHERE user_id=$1`,
			`DELETE FROM oauth_identities WHERE user_id=$1`,
			`DELETE FROM email_action_tokens WHERE user_id=$1`,
			`DELETE FROM devices WHERE user_id=$1`,
		} {
			if _, err = tx.Exec(ctx, stmt, auth.UserID); err != nil {
				return err
			}
		}

		at = s.now()
		if _, err = tx.Exec(ctx, `UPDATE users
  SET email=NULL, email_verified=FALSE, email_verified_at=NULL,
      status='deleted', deleted_at=$2, updated_at=$2
  WHERE id=$1 AND deleted_at IS NULL`, auth.UserID, at); err != nil {
			return err
		}

		mac := hmac.New(sha256.New, s.deviceKey)
		mac.Write([]byte(auth.UserID))
		userHash := mac.Sum(nil)

		dueAt := at.Add(30 * 24 * time.Hour)
		if err = tx.QueryRow(ctx, `INSERT INTO deletion_requests(user_id,user_id_hash,source,status,requested_at,due_at)
  VALUES($1,$2,'in_app','queued',$3,$4)
  RETURNING id,status,due_at`, auth.UserID, userHash, at, dueAt).Scan(&resp.RequestID, &resp.Status, &resp.DueAt); err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `INSERT INTO security_audit_logs
  (actor_type,actor_id,target_user_id,device_id,session_id,event_type,outcome)
  VALUES('user',$1,$1,$2,$3,'account_deletion_requested','success')`,
			auth.UserID, auth.DeviceID, auth.SessionID)
		return err
	})
	switch {
	case err == nil:
		if err := s.client.MarkRevokedBefore(ctx, uuid.MustParse(auth.UserID), at); err != nil {
			s.log.WarnContext(ctx, "revocation_cache_write_failed")
		}
		return resp, nil
	case errors.Is(err, pgx.ErrNoRows):
		return deletionResponse{}, httpapi.ErrRevoked
	case errors.Is(err, httpapi.ErrRevoked), errors.Is(err, httpapi.ErrExpired), errors.Is(err, httpapi.ErrUnauthorized),
		errors.Is(err, ErrSessionExpired), errors.Is(err, ErrAccountBlocked), errors.Is(err, ErrEmailNotVerified),
		errors.Is(err, ErrInvalidCredentials), errors.Is(err, httpapi.ErrInvalidGoogleToken):
		return deletionResponse{}, err
	default:
		return deletionResponse{}, storeError(err)
	}
}
