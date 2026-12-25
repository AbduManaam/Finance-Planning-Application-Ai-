package identity

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"payplan/backend/internal/config"
	"payplan/backend/internal/platform/redis"
)

func TestIntegrationProfileGoogleOnly(t *testing.T) {
	f := newGoogleAPIWith(t, func(deps *Dependencies, c *redis.Client, key []byte) {
		cfg := config.Config{Env: config.EnvTesting}
		cfg.Security.RateLimitFailClosed = true
		lim, err := redis.NewRateLimiter(c, cfg, redis.RateLimitPolicy{Name: "sessions", Scope: redis.LimitID, Limit: 60, Window: time.Minute}, key, nil)
		if err != nil {
			t.Fatal(err)
		}
		deps.SessionLimit = lim
	})
	input := f.input(t, testSubject, "Member@gmail.com")
	pair := googleStatus(t, f.post(googlePath, input), 200, "")
	for _, method := range []string{http.MethodGet, http.MethodPatch} {
		lang, body := "ml", ""
		if method == http.MethodPatch {
			lang, body = "hi", `{"preferred_locale":"hi"}`
		}
		req := httptest.NewRequest(method, "/v1/account/profile", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+pair.Access)
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		f.handler.ServeHTTP(w, req)
		var p loginProfile
		d := json.NewDecoder(w.Body)
		d.DisallowUnknownFields()
		if w.Code != 200 || d.Decode(&p) != nil || p.ID != pair.User.ID || p.Email != pair.User.Email || !p.Verified || p.Locale != lang || p.Methods.Password || !p.Methods.Google {
			t.Fatalf("incorrect Google-only profile, status %d", w.Code)
		}
	}
	f.count(t, "SELECT count(*) FROM user_credentials", 0)
	f.count(t, "SELECT count(*) FROM oauth_identities", 1)
	for _, secret := range []string{testSubject, input["id_token"], pair.Access, pair.User.Email} {
		if strings.Contains(f.logs.String(), secret) {
			t.Fatal("Google identity data leaked")
		}
	}
}
