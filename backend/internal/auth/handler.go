package auth

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"google.golang.org/api/idtoken"
)

// Config is deliberately separate from public server settings. Keys are base64-encoded 32-byte secrets.
type Config struct{ DatabaseURL, RedisURL, JWTKey, HMACKey, GoogleClientID, MSG91Key, MSG91Template string }

// Handler shares durable sessions and ephemeral security counters across API instances.
type Handler struct {
	db        sessionDB
	ephemeral ephemeral
	sender    otpSender
	google    googleVerifier
}

// Open validates configuration and connectivity. It never applies migrations or falls back to fake authentication.
func Open(ctx context.Context, c Config) (*Handler, error) {
	jwtKey, e1 := base64.StdEncoding.DecodeString(c.JWTKey)
	hmacKey, e2 := base64.StdEncoding.DecodeString(c.HMACKey)
	if e1 != nil || e2 != nil || len(jwtKey) != 32 || len(hmacKey) != 32 || c.JWTKey == c.HMACKey {
		return nil, errors.New("auth requires independent base64 32-byte JWT and HMAC keys")
	}
	if c.DatabaseURL == "" || c.RedisURL == "" {
		return nil, errors.New("auth requires database and Redis URLs")
	}
	pool, err := pgxpool.New(ctx, c.DatabaseURL)
	if err != nil {
		return nil, errors.New("invalid auth database configuration")
	}
	if err = pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, errors.New("auth database unavailable")
	}
	options, err := redis.ParseURL(c.RedisURL)
	if err != nil {
		pool.Close()
		return nil, errors.New("invalid auth Redis configuration")
	}
	r := redis.NewClient(options)
	if err = r.Ping(ctx).Err(); err != nil {
		pool.Close()
		_ = r.Close()
		return nil, errors.New("auth Redis unavailable")
	}
	h := &Handler{db: sessionDB{pool, jwtKey}, ephemeral: ephemeral{r, hmacKey}}
	if (c.MSG91Key == "") != (c.MSG91Template == "") {
		h.Close()
		return nil, errors.New("configure both MSG91 key and template")
	}
	if c.MSG91Key != "" {
		h.sender = msg91{c.MSG91Key, c.MSG91Template, &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}}
	}
	if c.GoogleClientID != "" {
		v, err := idtoken.NewValidator(ctx)
		if err != nil {
			h.Close()
			return nil, errors.New("cannot initialise Google verifier")
		}
		h.google = googleID{c.GoogleClientID, v}
	}
	return h, nil
}

// Close releases only connections owned by this handler.
func (h *Handler) Close() { h.db.pool.Close(); _ = h.ephemeral.redis.Close() }

// Routes mounts the additive /v1/auth API. A nil handler refuses every auth request.
func (h *Handler) Routes(r chi.Router) {
	r.Route("/v1/auth", func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
				defer cancel()
				r = r.WithContext(ctx)
				if h == nil {
					failure(w, 503, "unavailable", 0, 0)
					return
				}
				// Never trust arbitrary X-Forwarded-For headers; proxy configuration belongs at deployment.
				ip, _, err := net.SplitHostPort(r.RemoteAddr)
				if err != nil {
					failure(w, 400, "invalid_request", 0, 0)
					return
				}
				retry, err := h.ephemeral.limit(r.Context(), "ip:"+h.ephemeral.hash("ip", ip), 60, time.Minute)
				if err != nil {
					failure(w, 503, "unavailable", 0, 0)
					return
				}
				if retry > 0 {
					failure(w, 429, "rate_limited", retry, 0)
					return
				}
				next.ServeHTTP(w, r)
			})
		})
		r.Post("/otp", h.requestOTP)
		r.Post("/verify", h.verifyOTP)
		r.Post("/google/challenge", h.challenge)
		r.Post("/google", h.signInGoogle)
		r.Post("/refresh", h.refresh)
		r.Post("/logout", h.logout)
		r.Get("/me", h.me)
	})
}

type request struct {
	Phone        string `json:"phone"`
	Code         string `json:"code"`
	Device       string `json:"device_id"`
	IDToken      string `json:"id_token"`
	Nonce        string `json:"nonce"`
	RefreshToken string `json:"refresh_token"`
}

var phonePattern = regexp.MustCompile(`^\+91[6-9][0-9]{9}$`)
var codePattern = regexp.MustCompile(`^[0-9]{6}$`)
var devicePattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,128}$`)

func (h *Handler) read(w http.ResponseWriter, r *http.Request) (request, bool) {
	var q request
	r.Body = http.MaxBytesReader(w, r.Body, 16384)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if d.Decode(&q) != nil || d.Decode(new(any)) != io.EOF || !devicePattern.MatchString(q.Device) {
		failure(w, 400, "invalid_request", 0, 0)
		return q, false
	}
	q.Device = h.ephemeral.hash("device", q.Device)
	retry, err := h.ephemeral.limit(r.Context(), "device:"+q.Device, 30, time.Minute)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return q, false
	}
	if retry > 0 {
		failure(w, 429, "rate_limited", retry, 0)
		return q, false
	}
	return q, true
}

func (h *Handler) requestOTP(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if !phonePattern.MatchString(q.Phone) {
		failure(w, 400, "invalid_request", 0, 0)
		return
	}
	if h.sender == nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	phone := h.ephemeral.hash("phone", q.Phone)
	for _, limit := range []struct {
		key    string
		count  int
		window time.Duration
	}{
		{"send-phone-minute:" + phone, 1, time.Minute}, {"send-phone-hour:" + phone, 5, time.Hour},
		{"send-device-hour:" + q.Device, 5, time.Hour},
	} {
		retry, err := h.ephemeral.limit(r.Context(), limit.key, limit.count, limit.window)
		if err != nil {
			failure(w, 503, "unavailable", 0, 0)
			return
		}
		if retry > 0 {
			failure(w, 429, "rate_limited", retry, 0)
			return
		}
	}
	// A separate hourly IP cap prevents spreading SMS sends across generated device IDs.
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	retry, err := h.ephemeral.limit(r.Context(), "send-ip-hour:"+h.ephemeral.hash("ip", ip), 20, time.Hour)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if retry > 0 {
		failure(w, 429, "rate_limited", retry, 0)
		return
	}
	code, err := otpCode()
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	retry, err = h.ephemeral.saveOTP(r.Context(), phone, q.Device, code)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if retry > 0 {
		failure(w, 429, "locked", retry, 0)
		return
	}
	if err = h.sender.Send(r.Context(), q.Phone, code); err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	respond(w, 200, map[string]int{"retry_after": 60})
}

func (h *Handler) verifyOTP(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if !phonePattern.MatchString(q.Phone) || !codePattern.MatchString(q.Code) {
		failure(w, 400, "invalid_request", 0, 0)
		return
	}
	phone := h.ephemeral.hash("phone", q.Phone)
	status, n, err := h.ephemeral.verifyOTP(r.Context(), phone, q.Device, q.Code)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if status == 2 {
		failure(w, 429, "locked", n, 0)
		return
	}
	if status != 1 {
		failure(w, 401, "wrong_code", 0, n)
		return
	}
	s, err := h.db.create(r.Context(), "phone", phone, q.Device)
	sessionResult(w, s, err)
}

func (h *Handler) challenge(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if h.google == nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	n, err := h.ephemeral.nonce(r.Context(), q.Device)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	respond(w, 200, map[string]string{"nonce": n})
}

func (h *Handler) signInGoogle(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if h.google == nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if len(q.IDToken) > 12000 || len(q.Nonce) != 43 {
		failure(w, 400, "invalid_request", 0, 0)
		return
	}
	sub, err := h.google.Verify(r.Context(), q.IDToken, q.Nonce)
	if err != nil {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	ok, err = h.ephemeral.consumeNonce(r.Context(), q.Nonce, q.Device)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if !ok {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	s, err := h.db.create(r.Context(), "google", h.ephemeral.hash("google", sub), q.Device)
	sessionResult(w, s, err)
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if len(q.RefreshToken) != 43 {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	s, err := h.db.refresh(r.Context(), q.RefreshToken, q.Device)
	sessionResult(w, s, err)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	q, ok := h.read(w, r)
	if !ok {
		return
	}
	if err := h.db.logout(r.Context(), q.RefreshToken, q.Device); err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	raw := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	c, err := verifyAccess(h.db.key, raw, time.Now())
	if err != nil {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	ok, err := h.db.active(r.Context(), c)
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	if !ok {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	respond(w, 200, map[string]string{"user_id": c.Subject})
}

func sessionResult(w http.ResponseWriter, s SessionResponse, err error) {
	if errors.Is(err, errUnauthorized) {
		failure(w, 401, "unauthorised", 0, 0)
		return
	}
	if err != nil {
		failure(w, 503, "unavailable", 0, 0)
		return
	}
	respond(w, 200, s)
}
func failure(w http.ResponseWriter, status int, code string, retry, tries int) {
	respond(w, status, map[string]any{"error": code, "retry_after": retry, "tries_left": tries})
}
func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
