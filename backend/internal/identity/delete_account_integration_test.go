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

func TestIntegrationDeleteAccountGoogleOnly(t *testing.T) {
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

	// Request delete-account Google nonce
	nonceReq := httptest.NewRequest(http.MethodPost, "/v1/account/delete/nonce", strings.NewReader(`{}`))
	nonceReq.Header.Set("Authorization", "Bearer "+pair.Access)
	nonceReq.Header.Set("Content-Type", "application/json")
	nonceRec := httptest.NewRecorder()
	f.handler.ServeHTTP(nonceRec, nonceReq)
	if nonceRec.Code != http.StatusOK {
		t.Fatalf("delete nonce failed: %d %s", nonceRec.Code, nonceRec.Body.String())
	}
	var challenge struct {
		ID    string `json:"challenge_id"`
		Nonce string `json:"nonce"`
	}
	if err := json.Unmarshal(nonceRec.Body.Bytes(), &challenge); err != nil {
		t.Fatal(err)
	}

	// Wrong subject must be rejected
	otherSub := "google-other-subject-999"
	wrongClaims := googleClaims(f.clk, challenge.Nonce)
	wrongClaims["sub"], wrongClaims["email"] = otherSub, "other@gmail.com"
	wrongToken := signGoogle(t, f.key, "first", wrongClaims)
	badReq := httptest.NewRequest(http.MethodDelete, "/v1/account", strings.NewReader(
		`{"confirm":true,"google_id_token":"`+wrongToken+`","challenge_id":"`+challenge.ID+`"}`))
	badReq.Header.Set("Authorization", "Bearer "+pair.Access)
	badReq.Header.Set("Content-Type", "application/json")
	badRec := httptest.NewRecorder()
	f.handler.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("wrong Google subject should fail with 401, got %d", badRec.Code)
	}

	// Re-issue nonce for real subject and delete
	nonceReq2 := httptest.NewRequest(http.MethodPost, "/v1/account/delete/nonce", strings.NewReader(`{}`))
	nonceReq2.Header.Set("Authorization", "Bearer "+pair.Access)
	nonceReq2.Header.Set("Content-Type", "application/json")
	nonceRec2 := httptest.NewRecorder()
	f.handler.ServeHTTP(nonceRec2, nonceReq2)
	if nonceRec2.Code != http.StatusOK {
		t.Fatalf("delete nonce 2 failed: %d", nonceRec2.Code)
	}
	if err := json.Unmarshal(nonceRec2.Body.Bytes(), &challenge); err != nil {
		t.Fatal(err)
	}

	goodClaims := googleClaims(f.clk, challenge.Nonce)
	goodClaims["sub"], goodClaims["email"] = testSubject, "member@gmail.com"
	goodToken := signGoogle(t, f.key, "first", goodClaims)
	delReq := httptest.NewRequest(http.MethodDelete, "/v1/account", strings.NewReader(
		`{"confirm":true,"google_id_token":"`+goodToken+`","challenge_id":"`+challenge.ID+`"}`))
	delReq.Header.Set("Authorization", "Bearer "+pair.Access)
	delReq.Header.Set("Content-Type", "application/json")
	delRec := httptest.NewRecorder()
	f.handler.ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusAccepted {
		t.Fatalf("Google-only account deletion failed: %d %s", delRec.Code, delRec.Body.String())
	}

	f.count(t, "SELECT count(*) FROM oauth_identities", 0)
	f.count(t, "SELECT count(*) FROM devices", 0)
	f.count(t, "SELECT count(*) FROM deletion_requests WHERE status='queued'", 1)
	f.count(t, "SELECT count(*) FROM security_audit_logs WHERE event_type='account_deletion_requested'", 1)

	// Subsequent Google sign-in creates a brand-new user ID without resurrecting the deleted one.
	nextInput := f.input(t, testSubject, "member@gmail.com")
	nextPair := googleStatus(t, f.post(googlePath, nextInput), 200, "")
	if nextPair.User.ID == pair.User.ID {
		t.Fatal("Google sign-in resurrected deleted user ID")
	}

	for _, secret := range []string{testSubject, otherSub, goodToken, wrongToken, pair.Access, pair.User.Email} {
		if strings.Contains(f.logs.String(), secret) {
			t.Fatal("Google deletion data leaked in logs")
		}
	}
}
