package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"payplan/backend/internal/httpapi"
)

const deleteAccountPath = "/v1/account"

type deletionResult struct {
	ID     string    `json:"deletion_request_id"`
	Status string    `json:"status"`
	DueAt  time.Time `json:"due_at"`
}

func deleteRequest(h http.Handler, access, body, media string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodDelete, "https://api.example.org"+deleteAccountPath, strings.NewReader(body))
	req.RemoteAddr = "192.0.2.37:3456"
	if access != "" {
		req.Header.Set("Authorization", "Bearer "+access)
	}
	if media != "" {
		req.Header.Set("Content-Type", media)
	}
	r := httptest.NewRecorder()
	h.ServeHTTP(r, req)
	return r
}

func checkDeletedResponse(t *testing.T, r *httptest.ResponseRecorder) deletionResult {
	t.Helper()
	var out deletionResult
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if r.Code != http.StatusAccepted || r.Header().Get("Content-Type") != "application/json" ||
		r.Header().Get("Cache-Control") != "no-store" || r.Header().Get("Pragma") != "no-cache" ||
		d.Decode(&out) != nil || uuid.Validate(out.ID) != nil || out.Status != "queued" || out.DueAt.IsZero() {
		t.Fatalf("unexpected deletion response status=%d body=%s", r.Code, r.Body.String())
	}
	return out
}

func TestIntegrationDeleteAccountPasswordAndLinked(t *testing.T) {
	for _, linked := range []bool{false, true} {
		name := "password_only"
		if linked {
			name = "linked"
		}
		t.Run(name, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			subject := uuid.NewString()
			if linked {
				f.change(t, `INSERT INTO oauth_identities(user_id,provider,provider_subject,provider_email_verified)
 VALUES ($1,'google',$2,true)`, f.user, subject)
			}
			body := `{"confirm":true,"current_password":"` + f.pass + `"}`
			res := checkDeletedResponse(t, deleteRequest(f.handler, pair.Access, body, "application/json"))

			var emailNull, verified, statusDeleted, deletedSet bool
			if err := f.pool.Pool().QueryRow(t.Context(), `SELECT email IS NULL, email_verified, status='deleted', deleted_at IS NOT NULL
 FROM users WHERE id=$1`, f.user).Scan(&emailNull, &verified, &statusDeleted, &deletedSet); err != nil || !emailNull || verified || !statusDeleted || !deletedSet {
				t.Fatal("users row PII not scrubbed")
			}

			for _, query := range []string{
				`SELECT count(*) FROM user_credentials WHERE user_id=$1`,
				`SELECT count(*) FROM oauth_identities WHERE user_id=$1`,
				`SELECT count(*) FROM email_action_tokens WHERE user_id=$1`,
				`SELECT count(*) FROM devices WHERE user_id=$1`,
				`SELECT count(*) FROM user_sessions WHERE user_id=$1`,
			} {
				var n int
				if err := f.pool.Pool().QueryRow(t.Context(), query, f.user).Scan(&n); err != nil || n != 0 {
					t.Fatalf("remaining records for %s: %d (%v)", query, n, err)
				}
			}

			var reqStatus string
			var dueOK bool
			if err := f.pool.Pool().QueryRow(t.Context(), `SELECT status, due_at >= requested_at + interval '29 days'
 FROM deletion_requests WHERE id=$1 AND user_id=$2 AND source='in_app'`, res.ID, f.user).Scan(&reqStatus, &dueOK); err != nil || reqStatus != "queued" || !dueOK {
				t.Fatal("missing deletion_requests row")
			}

			var audits int
			if err := f.pool.Pool().QueryRow(t.Context(), `SELECT count(*) FROM security_audit_logs
 WHERE event_type='account_deletion_requested' AND outcome='success' AND target_user_id=$1 AND metadata='{}'`, f.user).Scan(&audits); err != nil || audits != 1 {
				t.Fatal("missing deletion audit row")
			}

			// Old Bearer, refresh, and password login must all fail.
			authFailure(t, manage(f.handler, "GET", profilePath, pair.Access), 401, "TOKEN_REVOKED")
			authFailure(t, authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh)), 401, "INVALID_REFRESH_TOKEN")
			authFailure(t, authPost(f.handler, loginPath, f.loginInput()), 401, "INVALID_CREDENTIALS")

			// Freed email can register as a brand-new account with a distinct user ID.
			reg := authPost(f.handler, "/v1/auth/register", map[string]string{"email": f.email, "password": f.pass + "New!"})
			if reg.Code != http.StatusAccepted {
				t.Fatalf("re-registration failed: %d", reg.Code)
			}
			var newID string
			if err := f.pool.Pool().QueryRow(t.Context(), `SELECT id FROM users WHERE email=$1 AND deleted_at IS NULL`, f.email).Scan(&newID); err != nil || newID == f.user {
				t.Fatal("re-registration did not create a distinct account")
			}

			for _, secret := range []string{f.email, f.user, f.pass, pair.Access, pair.Refresh, subject, "argon2id"} {
				if strings.Contains(f.logs.String(), secret) {
					t.Fatal("sensitive deletion data leaked in logs")
				}
			}
		})
	}
}

func TestIntegrationDeleteAccountValidationAndProofs(t *testing.T) {
	f := newAuthFixture(t)
	pair := f.login(t)

	// Wrong password
	authFailure(t, deleteRequest(f.handler, pair.Access, `{"confirm":true,"current_password":"WrongPassword123!"}`, "application/json"), 401, "INVALID_CREDENTIALS")

	// Missing/false confirm or missing/ambiguous proof -> 422
	for _, body := range []string{
		`{}`,
		`{"confirm":false,"current_password":"` + f.pass + `"}`,
		`{"current_password":"` + f.pass + `"}`,
		`{"confirm":true}`,
		`{"confirm":true,"current_password":""}`,
		`{"confirm":true,"google_id_token":"` + strings.Repeat("a", 30) + `"}`,
		`{"confirm":true,"current_password":"` + f.pass + `","google_id_token":"` + strings.Repeat("a", 30) + `","challenge_id":"` + strings.Repeat("a", 32) + `"}`,
	} {
		authFailure(t, deleteRequest(f.handler, pair.Access, body, "application/json"), 422, "VALIDATION_ERROR")
	}

	// Malformed JSON and unknown fields -> 400
	secret := uuid.NewString()
	for _, body := range []string{
		"", `{`, `[]`, `{"confirm":"yes"}`, `{"confirm":true,"current_password":"` + f.pass + `","extra":"` + secret + `"}`,
	} {
		r := deleteRequest(f.handler, pair.Access, body, "application/json")
		authFailure(t, r, 400, "MALFORMED_JSON")
		if strings.Contains(r.Body.String(), secret) {
			t.Fatal("reflected unknown field value")
		}
	}
	if strings.Contains(f.logs.String(), secret) {
		t.Fatal("logged unknown field value")
	}

	authFailure(t, deleteRequest(f.handler, pair.Access, `{}`, "text/plain"), 415, "UNSUPPORTED_MEDIA_TYPE")
	authFailure(t, deleteRequest(f.handler, pair.Access, strings.Repeat(" ", 1<<20)+`{}`, "application/json"), 413, "PAYLOAD_TOO_LARGE")

	// Unauthorised & revoked session -> 401
	authFailure(t, deleteRequest(f.handler, "", `{"confirm":true,"current_password":"`+f.pass+`"}`, "application/json"), 401, httpapi.ErrUnauthorized.Error())
	checkEnded(t, manage(f.handler, "POST", logoutPath, pair.Access))
	authFailure(t, deleteRequest(f.handler, pair.Access, `{"confirm":true,"current_password":"`+f.pass+`"}`, "application/json"), 401, "TOKEN_REVOKED")
}

func TestIntegrationDeleteAccountConcurrentLockContention(t *testing.T) {
	for _, op := range []string{"profile", "refresh"} {
		t.Run(op, func(t *testing.T) {
			f := newAuthFixture(t)
			pair := f.login(t)
			ctx := t.Context()
			pool := f.pool.Pool()
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal("lock setup")
			}
			defer func() { _ = tx.Rollback(ctx) }()
			var pid int
			if err = tx.QueryRow(ctx, `SELECT pg_backend_pid() FROM users WHERE id=$1 FOR UPDATE`, f.user).Scan(&pid); err != nil {
				t.Fatal("lock setup")
			}

			replies := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				if op == "profile" {
					replies <- patchLocale(f.handler, pair.Access, "ml")
				} else {
					replies <- authPost(f.handler, refreshPath, f.refreshInput(pair.Refresh))
				}
			}()

			waiting := false
			for start := time.Now(); time.Since(start) < 3*time.Second; time.Sleep(10 * time.Millisecond) {
				if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)))`, pid).Scan(&waiting); err != nil {
					t.Fatal("cannot inspect lock")
				}
				if waiting {
					break
				}
			}
			if !waiting {
				t.Fatal("concurrent operation did not wait on user lock")
			}

			// Mark account deleted under lock and commit before releasing waiter.
			if _, err = tx.Exec(ctx, `DELETE FROM devices WHERE user_id=$1`, f.user); err != nil {
				t.Fatal(err)
			}
			if _, err = tx.Exec(ctx, `UPDATE users SET email=NULL,email_verified=false,email_verified_at=NULL,status='deleted',deleted_at=now() WHERE id=$1`, f.user); err != nil {
				t.Fatal(err)
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}

			r := <-replies
			if op == "profile" {
				authFailure(t, r, 401, "TOKEN_REVOKED")
			} else {
				authFailure(t, r, 401, "INVALID_REFRESH_TOKEN")
			}
		})
	}
}

func TestIntegrationDeleteAccountFailures(t *testing.T) {
	t.Run("audit_rollback", func(t *testing.T) {
		f := newAuthFixture(t)
		pair := f.login(t)
		f.change(t, `ALTER TABLE security_audit_logs ADD CONSTRAINT stop_delete CHECK(event_type<>'account_deletion_requested')`)
		authFailure(t, deleteRequest(f.handler, pair.Access, `{"confirm":true,"current_password":"`+f.pass+`"}`, "application/json"), 500, "INTERNAL_ERROR")
		checkProfile(t, manage(f.handler, "GET", profilePath, pair.Access), pair, "en", false)
	})

	t.Run("postgres_unavailable", func(t *testing.T) {
		f := newAuthFixture(t)
		pair := f.login(t)
		f.pool.Close()
		authFailure(t, deleteRequest(f.handler, pair.Access, `{"confirm":true,"current_password":"`+f.pass+`"}`, "application/json"), 503, "SERVICE_UNAVAILABLE")
	})

	t.Run("redis_unavailable_on_limiter", func(t *testing.T) {
		f := newAuthFixture(t)
		pair := f.login(t)
		if err := f.client.Close(); err != nil {
			t.Fatal(err)
		}
		authFailure(t, deleteRequest(f.handler, pair.Access, `{"confirm":true,"current_password":"`+f.pass+`"}`, "application/json"), 503, "SERVICE_UNAVAILABLE")
	})
}
