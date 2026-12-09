package auth

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var testSchema string

// Only scripts/test_auth.py supplies this URL; never point it at an existing database.
func TestSessionDatabase(t *testing.T) {
	url := os.Getenv("PAYPLAN_AUTH_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("run python scripts/test_auth.py for disposable PostgreSQL integration tests")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var name string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil {
		t.Fatal(err)
	}
	if name != "payplan_auth_test" {
		t.Fatal("refusing non-fixture database")
	}
	if _, err = pool.Exec(ctx, testSchema); err != nil {
		t.Fatal(err)
	}
	s := sessionDB{pool, []byte(strings.Repeat("k", 32))}
	beforeLogin := time.Now()
	first, err := s.create(ctx, "google", "subject", "device")
	if err != nil {
		t.Fatal(err)
	}
	if first.RefreshExpiresAt < beforeLogin.Add(7*24*time.Hour).Unix() ||
		first.RefreshExpiresAt > time.Now().Add(7*24*time.Hour).Unix() {
		t.Fatal("refresh session must expire seven days after login")
	}
	second, err := s.create(ctx, "google", "subject", "device")
	if err != nil {
		t.Fatal(err)
	}
	if first.UserID != second.UserID {
		t.Fatal("same identity created different users")
	}
	phone, err := s.create(ctx, "phone", "subject", "device")
	if err != nil {
		t.Fatal(err)
	}
	if first.UserID == phone.UserID {
		t.Fatal("providers implicitly linked")
	}
	c, err := verifyAccess(s.key, first.AccessToken, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := s.active(ctx, c); err != nil || !ok {
		t.Fatal("new access token inactive")
	}
	rotated, err := s.refresh(ctx, first.RefreshToken, "device")
	if err != nil {
		t.Fatal(err)
	}
	if rotated.RefreshToken == first.RefreshToken {
		t.Fatal("refresh token not rotated")
	}
	if rotated.RefreshExpiresAt != first.RefreshExpiresAt {
		t.Fatal("rotation must preserve the original session expiry")
	}
	if _, err = s.refresh(ctx, first.RefreshToken, "device"); !errors.Is(err, errUnauthorized) {
		t.Fatal("reused token accepted")
	}
	if _, err = s.refresh(ctx, rotated.RefreshToken, "device"); !errors.Is(err, errUnauthorized) {
		t.Fatal("reuse did not revoke family")
	}
	if ok, _ := s.active(ctx, c); ok {
		t.Fatal("revoked family retained access")
	}
	if err = s.logout(ctx, second.RefreshToken, "device"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.refresh(ctx, second.RefreshToken, "device"); !errors.Is(err, errUnauthorized) {
		t.Fatal("logged-out token accepted")
	}
	if _, err = s.refresh(ctx, phone.RefreshToken, "other"); !errors.Is(err, errUnauthorized) {
		t.Fatal("wrong device accepted")
	}
	if _, err = s.refresh(ctx, phone.RefreshToken, "device"); !errors.Is(err, errUnauthorized) {
		t.Fatal("device mismatch did not revoke family")
	}
	concurrent, err := s.create(ctx, "google", "concurrent", "device")
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := s.refresh(ctx, concurrent.RefreshToken, "device"); results <- err }()
	}
	wg.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		} else if !errors.Is(err, errUnauthorized) {
			t.Fatal(err)
		}
	}
	if successes != 1 {
		t.Fatal("concurrent rotation must succeed exactly once")
	}
	expired, err := s.create(ctx, "google", "expired", "device")
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `UPDATE auth_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1`, expired.UserID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.refresh(ctx, expired.RefreshToken, "device"); !errors.Is(err, errUnauthorized) {
		t.Fatal("expired refresh accepted")
	}
	t.Run("HTTP contracts", func(t *testing.T) { testHTTPFlow(t, s) })
}

type captureOTP struct{ code string }

func (s *captureOTP) Send(_ context.Context, _ string, code string) error { s.code = code; return nil }

type verifiedGoogle struct{}

func (verifiedGoogle) Verify(_ context.Context, token, nonce string) (string, error) {
	if token != "provider-test-token" || nonce == "" {
		return "", errUnauthorized
	}
	return "http-google-user", nil
}

func testHTTPFlow(t *testing.T, db sessionDB) {
	t.Helper()
	e, _ := testEphemeral(t)
	sender := &captureOTP{}
	h := &Handler{db: db, ephemeral: e, sender: sender, google: verifiedGoogle{}}
	router := chi.NewRouter()
	h.Routes(router)
	post := func(path string, fields map[string]string, status int) map[string]any {
		t.Helper()
		fields["device_id"] = "installation-test-1234"
		body, err := json.Marshal(fields)
		if err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/v1/auth/"+path, strings.NewReader(string(body))))
		if w.Code != status {
			t.Fatalf("%s: got %d want %d", path, w.Code, status)
		}
		var response map[string]any
		if status != 204 {
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
				t.Fatal(err)
			}
		}
		return response
	}
	post("otp", map[string]string{"phone": "+919876543210"}, 200)
	wrong := "000000"
	if sender.code == wrong {
		wrong = "111111"
	}
	post("verify", map[string]string{"phone": "+919876543210", "code": wrong}, 401)
	phone := post("verify", map[string]string{"phone": "+919876543210", "code": sender.code}, 200)
	if phone["provider"] != "phone" {
		t.Fatal("wrong OTP provider")
	}
	challenge := post("google/challenge", map[string]string{}, 200)["nonce"].(string)
	google := post("google", map[string]string{"id_token": "provider-test-token", "nonce": challenge}, 200)
	post("google", map[string]string{"id_token": "provider-test-token", "nonce": challenge}, 401)
	access := google["access_token"].(string)
	me := func(want int) {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/v1/auth/me", nil)
		req.Header.Set("Authorization", "Bearer "+access)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("me: got %d want %d", w.Code, want)
		}
	}
	me(200)
	next := post("refresh", map[string]string{"refresh_token": google["refresh_token"].(string)}, 200)
	post("logout", map[string]string{"refresh_token": next["refresh_token"].(string)}, 204)
	me(401)
}
