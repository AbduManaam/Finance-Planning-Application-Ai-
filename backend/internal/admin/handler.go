package admin

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/password"
)

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Code     string `json:"code"`
}

func (in loginRequest) Validate(v *httpapi.Validator) {
	v.Required("email", len(in.Email) <= 320 && httpapi.EmailFormat(in.Email))
	v.Required("password", password.ValidLoginInput([]byte(in.Password)))
	v.Required("code", len(in.Code) == 6 && strings.Trim(in.Code, "0123456789") == "")
}

type session struct {
	Role    string    `json:"role"`
	Expires time.Time `json:"expiresAt"`
}

type event struct {
	At      time.Time  `json:"at"`
	Actor   *uuid.UUID `json:"actorId"`
	Action  string     `json:"action"`
	Target  *uuid.UUID `json:"targetId"`
	Source  *string    `json:"source"`
	Outcome string     `json:"outcome"`
}

// MountRoutes registers the administrative routes and their access checks.
func (m *Module) MountRoutes(r chi.Router) {
	r.Use(m.boundary)
	for _, action := range []string{"overview", "health", "tickets", "requests", "content", "flags"} {
		r.Get("/"+action, m.authorize(action))
	}
	for _, action := range []string{"directory", "lookup", "block", "unblock", "force-logout", "retry", "open", "claim", "resolve", "save", "publish", "withdraw", "rollout"} {
		r.Post("/"+action, m.authorize(action))
	}
	r.Post("/login", m.login)
	r.Get("/session", m.authorize("session"))
	r.Post("/logout", m.authorize("logout"))
	r.Get("/audit", m.authorize("audit.read"))
}

func (m *Module) boundary(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := httpapi.ClientIP(r.Context())
		// Same-origin only. GET requests may omit Origin. Cross-origin scripts
		// cannot supply the custom header without a successful CORS preflight.
		origins := r.Header.Values("Origin")
		same := len(origins) == 1 && origins[0] == m.origin || len(origins) == 0 && r.Method == http.MethodGet
		if !httpapi.SecureOrigin(r) || r.Host != m.host || !same || r.Header.Get("X-PayPlan-Admin") != "1" ||
			!slices.ContainsFunc(m.networks, func(n netip.Prefix) bool { return n.Contains(ip) }) {
			m.deny(w, r, "access", httpapi.ErrAdminDenied)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (m *Module) deny(w http.ResponseWriter, r *http.Request, action string, reason error) {
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
		return audit(ctx, tx, nil, action, "denied", m.fingerprint(httpapi.ClientIP(ctx)))
	})
	if err != nil {
		reason = httpapi.ErrAdminUnavailable
	}
	httpapi.WriteError(w, r, reason)
}

func setSession(w http.ResponseWriter, value string, ttl int) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: value, Path: "/", MaxAge: ttl, HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode})
}

func (m *Module) login(w http.ResponseWriter, r *http.Request) {
	in, err := httpapi.DecodeJSON[loginRequest](r)
	if err != nil {
		m.deny(w, r, "login", err)
		return
	}
	ctx := r.Context()
	ip := m.fingerprint(httpapi.ClientIP(ctx))
	email := strings.ToLower(in.Email)
	var id uuid.UUID
	var phc string
	var sealed []byte
	err = m.db.QueryRow(ctx, "SELECT id,password_phc,totp_ciphertext FROM admin_accounts WHERE email=$1", email).Scan(&id, &phc, &sealed)
	pass := []byte(in.Password)
	defer clear(pass)
	if errors.Is(err, pgx.ErrNoRows) {
		if password.VerifyDummy(ctx, pass) != nil {
			httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
			return
		}
		m.deny(w, r, "login", httpapi.ErrCredentials)
		return
	}
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	digest, err := password.Parse(phc)
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	valid, err := digest.Verify(ctx, pass)
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	secret, err := m.box.Open(nil, nil, sealed, id[:])
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	defer clear(secret)
	var view session
	var token string
	// Verify expensive credentials outside the transaction, then lock and
	// recheck the exact credential version before consuming the one-time code.
	err = pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
		var current string
		var cipher []byte
		var enabled, locked bool
		var last int64
		err := tx.QueryRow(ctx, `SELECT role,password_phc,totp_ciphertext,enabled,
    coalesce(locked_until>now(),false),last_step FROM admin_accounts WHERE id=$1 AND email=$2 FOR UPDATE`, id, email).
			Scan(&view.Role, &current, &cipher, &enabled, &locked, &last)
		if errors.Is(err, pgx.ErrNoRows) {
			return audit(ctx, tx, &id, "login", "denied", ip)
		}
		if err != nil {
			return err
		}
		if locked || !enabled || phc != current || !bytes.Equal(sealed, cipher) || !permitted(view.Role, "session") {
			return audit(ctx, tx, &id, "login", "denied", ip)
		}
		step := matchStep(string(secret), in.Code, m.now())
		if !valid || step <= last {
			_, err = tx.Exec(ctx, `UPDATE admin_accounts SET failures=(failures+1)%5,
    locked_until=CASE WHEN failures>=4 THEN now()+interval '15 minutes' ELSE NULL END WHERE id=$1`, id)
			if err != nil {
				return err
			}
			return audit(ctx, tx, &id, "login", "denied", ip)
		}
		if _, err = tx.Exec(ctx, "UPDATE admin_accounts SET last_step=$2,failures=0,locked_until=NULL WHERE id=$1", id, step); err != nil {
			return err
		}
		var b [32]byte
		rand.Read(b[:])
		token = base64.RawURLEncoding.EncodeToString(b[:])
		hash := sha256.Sum256([]byte(token))
		err = tx.QueryRow(ctx, `INSERT INTO admin_sessions(admin_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '30 minutes')
    ON CONFLICT(admin_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at RETURNING expires_at`, id, hash[:]).Scan(&view.Expires)
		if err != nil {
			return err
		}
		return audit(ctx, tx, &id, "login", "success", ip)
	})
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	if token == "" {
		httpapi.WriteError(w, r, httpapi.ErrCredentials)
		return
	}
	setSession(w, token, int(sessionTTL.Seconds()))
	httpapi.WriteJSON(w, r, http.StatusOK, view)
}

func (m *Module) authorize(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()
		ip := m.fingerprint(httpapi.ClientIP(ctx))
		cookies := r.CookiesNamed(cookieName)
		if len(cookies) != 1 || len(cookies[0].Value) != 43 {
			if len(cookies) == 0 && action == "session" {
				httpapi.WriteError(w, r, httpapi.ErrUnauthorized)
				return
			}
			m.deny(w, r, action, httpapi.ErrUnauthorized)
			return
		}
		var input command
		if action == "tickets" || action == "requests" {
			if raw := r.URL.Query().Get("offset"); raw != "" {
				n, err := strconv.ParseUint(raw, 10, 31)
				if err != nil || n%50 != 0 {
					m.deny(w, r, action, httpapi.ErrAdminInput)
					return
				}
				input.offset = int(n)
			}
		}
		if r.Method == http.MethodPost && action != "logout" {
			var err error
			if action == "directory" {
				input.directory, err = httpapi.DecodeJSON[directoryRequest](r)
			} else {
				input, err = httpapi.DecodeJSON[command](r)
			}
			if err != nil {
				m.deny(w, r, action, err)
				return
			}
		}
		hash := sha256.Sum256([]byte(cookies[0].Value))
		var response any
		var denial error
		err := pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
			var view session
			var id uuid.UUID
			err := tx.QueryRow(ctx, `SELECT a.id,a.role,s.expires_at FROM admin_sessions s
     JOIN admin_accounts a ON a.id=s.admin_id WHERE s.token_hash=$1 AND a.enabled AND s.expires_at>now()
     FOR SHARE OF a FOR UPDATE OF s`, hash[:]).Scan(&id, &view.Role, &view.Expires)
			if errors.Is(err, pgx.ErrNoRows) {
				denial = httpapi.ErrUnauthorized
				return audit(ctx, tx, nil, action, "denied", ip)
			}
			if err != nil {
				return err
			}
			if !permitted(view.Role, action) {
				denial = httpapi.ErrAdminDenied
				return audit(ctx, tx, &id, action, "denied", ip)
			}
			switch action {
			case "session":
				response = view
			case "logout":
				if _, err = tx.Exec(ctx, "DELETE FROM admin_sessions WHERE token_hash=$1", hash[:]); err != nil {
					return err
				}
			case "audit.read":
				response, err = recent(ctx, tx)
				if err != nil {
					return err
				}
			default:
				var target *uuid.UUID
				response, target, err = operate(ctx, tx, id, action, input)
				outcome := "success"
				if err != nil {
					// Only exact business denials may commit an audit entry. Wrapped failures must roll back.
					denials := []error{httpapi.ErrAdminInput, httpapi.ErrAdminConflict, httpapi.ErrAdminMissing}
					if !slices.Contains(denials, err) {
						return err
					}
					denial, outcome = err, "denied"
				}
				_, err = tx.Exec(ctx, "INSERT INTO admin_audit(actor_id,action,outcome,ip_hash,target_id) VALUES($1,$2,$3,$4,$5)", id, action, outcome, ip, target)
				return err
			}
			return audit(ctx, tx, &id, action, "success", ip)
		})
		if err != nil {
			httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
			return
		}
		if denial != nil {
			httpapi.WriteError(w, r, denial)
			return
		}
		if action == "logout" {
			setSession(w, "", -1)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		httpapi.WriteJSON(w, r, http.StatusOK, response)
	}
}

func recent(ctx context.Context, tx pgx.Tx) ([]event, error) {
	rows, err := tx.Query(ctx, "SELECT created_at,actor_id,action,target_id,left(encode(ip_hash,'hex'),12),outcome FROM admin_audit ORDER BY id DESC LIMIT 50")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[event])
}
