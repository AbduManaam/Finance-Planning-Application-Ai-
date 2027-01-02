// Package admin owns operator access. No mobile credentials, customer data or backup keys.
package admin

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base32"
	"encoding/base64"
	"errors"
	"net/netip"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/pquerna/otp/hotp"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/platform/password"
)

// Module holds the dependencies for the administrative API.
type Module struct {
	db       *pgxpool.Pool
	origin   string
	host     string
	networks []netip.Prefix
	box      cipher.AEAD
	ipKey    []byte
	now      func() time.Time
}

const (
	sessionTTL = 30 * time.Minute
	cookieName = "__Host-payplan-admin"
)

var errConfig = errors.New("invalid admin configuration")

// Load is opt-in. Partial configuration fails startup rather than weakening a control.
func Load(db *pgxpool.Pool) (*Module, error) {
	origin, ranges, key := os.Getenv("PAYPLAN_ADMIN_ORIGIN"), os.Getenv("PAYPLAN_ADMIN_CIDRS"), os.Getenv("PAYPLAN_ADMIN_KEY")
	if origin == "" && ranges == "" && key == "" {
		return nil, nil
	}
	return newModule(db, origin, ranges, key)
}

func newModule(db *pgxpool.Pool, origin, ranges, key string) (*Module, error) {
	u, err := url.Parse(origin)
	if db == nil || err != nil || u.Scheme != "https" || u.Hostname() == "" || origin != "https://"+u.Host {
		return nil, errConfig
	}
	m := &Module{db: db, origin: origin, host: u.Host, now: time.Now}
	for _, s := range strings.Split(ranges, ",") {
		prefix, err := netip.ParsePrefix(strings.TrimSpace(s))
		if err != nil || prefix.Bits() == 0 || prefix != prefix.Masked() {
			return nil, errConfig
		}
		m.networks = append(m.networks, prefix)
	}
	raw, err := base64.StdEncoding.Strict().DecodeString(key)
	if err != nil || len(raw) != 32 || bytes.Equal(raw, make([]byte, 32)) {
		return nil, errConfig
	}
	defer clear(raw)
	derive := func(label string) []byte { h := hmac.New(sha256.New, raw); h.Write([]byte(label)); return h.Sum(nil) }
	block, err := aes.NewCipher(derive("payplan/admin/totp/v1"))
	if err != nil {
		return nil, errConfig
	}
	m.box, err = cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, errConfig
	}
	m.ipKey = derive("payplan/admin/ip/v1")
	return m, nil
}

// ValidateProxies prevents a missing forwarded client address from granting
// access solely because the ingress server is inside an allowed network.
func (m *Module) ValidateProxies(proxies []netip.Prefix) error {
	for _, proxy := range proxies {
		for _, allowed := range m.networks {
			if proxy.Overlaps(allowed) {
				return errConfig
			}
		}
	}
	return nil
}

func (m *Module) fingerprint(ip netip.Addr) []byte {
	h := hmac.New(sha256.New, m.ipKey)
	h.Write(ip.AsSlice())
	return h.Sum(nil)
}

func permitted(role, action string) bool {
	switch role {
	case "super_admin", "support", "content":
		switch action {
		case "session", "logout":
			return true
		case "directory", "lookup", "tickets", "open", "claim", "resolve", "requests":
			return role == "support" || role == "super_admin"
		case "content", "save", "publish", "withdraw":
			return role == "content" || role == "super_admin"
		case "overview", "health", "block", "unblock", "force-logout", "retry", "flags", "rollout", "audit.read":
			return role == "super_admin"
		}
	}
	return false
}

// The authenticator uses six digits with a 30 second period. Store the matched
// moving factor, so two simultaneous attempts cannot both spend the same code.
func matchStep(secret, code string, now time.Time) int64 {
	step := now.Unix() / 30
	for _, n := range []int64{step, step - 1, step + 1} {
		if n >= 0 && hotp.Validate(code, uint64(n), secret) {
			return n
		}
	}
	return -1
}

// Enrollment supplies the credentials and role for offline administrator provisioning.
type Enrollment struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Role     string `json:"role"`
	Secret   string `json:"secret"`
	Code     string `json:"code"`
}

// Provision is reachable only from the operator CLI. The authenticator must
// already hold the generated seed. No default password or HTTP signup exists.
func (m *Module) Provision(ctx context.Context, e Enrollment) error {
	email := strings.ToLower(strings.TrimSpace(e.Email))
	raw, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(e.Secret)
	defer clear(raw)
	if !httpapi.EmailFormat(email) || !permitted(e.Role, "session") || utf8.RuneCountInString(e.Password) < 15 ||
		err != nil || len(raw) < 20 || len(raw) > 64 || strings.ContainsAny(e.Secret, "\r\n") {
		return errors.New("invalid enrollment")
	}
	step := matchStep(e.Secret, e.Code, m.now())
	if step < 0 {
		return errors.New("authenticator verification failed")
	}
	pass := []byte(e.Password)
	defer clear(pass)
	digest, err := password.Hash(ctx, pass)
	if err != nil {
		return err
	}
	phc, err := digest.PHC()
	if err != nil {
		return err
	}
	id := uuid.New()
	encrypted := m.box.Seal(nil, nil, []byte(e.Secret), id[:]) // #nosec G407 -- NewGCMWithRandomNonce requires nil and generates a fresh nonce internally.
	return pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "INSERT INTO admin_accounts(id,email,role,password_phc,totp_ciphertext,last_step) VALUES ($1,$2,$3,$4,$5,$6)", id, email, e.Role, phc, encrypted, step)
		if err != nil {
			return err
		}
		return audit(ctx, tx, &id, "provision", "success", nil)
	})
}

func audit(ctx context.Context, tx pgx.Tx, id *uuid.UUID, action, outcome string, ip []byte) error {
	_, err := tx.Exec(ctx, "INSERT INTO admin_audit(actor_id,action,outcome,ip_hash) VALUES ($1,$2,$3,$4)", id, action, outcome, ip)
	return err
}
