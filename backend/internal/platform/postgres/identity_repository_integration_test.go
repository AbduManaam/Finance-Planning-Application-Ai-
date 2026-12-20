package postgres_test

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"payplan/backend/internal/httpapi"
	"payplan/backend/internal/identity"
	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
)

func repository(t *testing.T) (*identity.Store, *postgres.Pool) {
	t.Helper()
	pool, _ := openMigratedIdentitySchema(t)
	store, err := identity.NewStore(pool)
	if err != nil {
		t.Fatal(err)
	}
	return store, pool
}

func testDigest(t *testing.T) ([]byte, password.Digest) {
	t.Helper()
	input := []byte(rand.Text())
	t.Cleanup(func() { clear(input) })
	d, err := password.Hash(t.Context(), input)
	if err != nil {
		t.Fatal(err)
	}
	return input, d
}

func TestIntegrationRepositoryPassword(t *testing.T) {
	store, pool := repository(t)
	ctx := t.Context()
	p, d := testDigest(t)
	user, err := store.CreateWithPassword(ctx, " Ａlice@Example.Org ", "ml", d)
	if err != nil {
		t.Fatal(err)
	}
	if user.ID == "" || user.Email != "alice@example.org" || user.EmailVerified || user.Status != "active" || user.PreferredLocale != "ml" {
		t.Fatal("unexpected stored account")
	}
	byID, err := store.UserByID(ctx, user.ID)
	if err != nil || byID != user {
		t.Fatal("ID lookup failed")
	}
	byEmail, err := store.UserByEmail(ctx, " ALICE@example.ORG ")
	if err != nil || byEmail != user {
		t.Fatal("canonical lookup failed")
	}
	if _, err := store.UserByEmail(ctx, "x' OR '1'='1@example.org"); !errors.Is(err, identity.ErrUserNotFound) {
		t.Fatal("unexpected query match")
	}
	cred, err := store.Password(ctx, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := cred.Verify(ctx, p); err != nil || !ok {
		t.Fatal("persisted password did not verify")
	}
	phc, err := d.PHC()
	if err != nil {
		t.Fatal(err)
	}
	var stored string
	err = pool.Pool().QueryRow(ctx, `SELECT password_hash FROM user_credentials WHERE user_id=$1`, user.ID).Scan(&stored)
	if err != nil || stored != phc || strings.Contains(stored, string(p)) {
		t.Fatal("expected only PHC data")
	}
	_, err = store.CreateWithPassword(ctx, user.Email, "", d)
	if !errors.Is(err, identity.ErrEmailExists) {
		t.Fatal("duplicate account admitted")
	}
	rec := httptest.NewRecorder()
	httpapi.WriteError(rec, httptest.NewRequest("POST", "/", nil), err)
	if rec.Code != 500 || !strings.Contains(rec.Body.String(), "INTERNAL_ERROR") {
		t.Fatal("account existence exposed")
	}
	data, marshalErr := json.Marshal([]any{user, cred, err})
	if marshalErr != nil {
		t.Fatal("could not check serialisation")
	}
	output := fmt.Sprintf("%v %#v %v %#v %v %s %s", user, user, cred, cred, err, data, rec.Body.String())
	for _, secret := range []string{string(p), user.Email, stored, "23505", "uq_users_active_email"} {
		if strings.Contains(output, secret) {
			t.Fatal("sensitive repository data exposed")
		}
	}
	// The database CHECK validates only a prefix. Refuse a corrupt stored hash.
	if _, err = pool.Pool().Exec(ctx, `UPDATE user_credentials SET password_hash=$1 WHERE user_id=$2`, strings.Replace(stored, "65536", "99999", 1), user.ID); err != nil {
		t.Fatal("fixture update failed")
	}
	if _, err = store.Password(ctx, user.ID); !errors.Is(err, password.ErrInvalidHash) {
		t.Fatal("unsafe stored cost accepted")
	}
}

func TestIntegrationRepositoryAccountState(t *testing.T) {
	store, pool := repository(t)
	ctx := t.Context()
	_, d := testDigest(t)
	user, err := store.CreateWithPassword(ctx, "state@example.org", "", d)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Pool().Exec(ctx, `UPDATE users SET status='blocked', blocked_at=now() WHERE id=$1`, user.ID); err != nil {
		t.Fatal("blocked fixture failed")
	}
	if u, err := store.UserByEmail(ctx, user.Email); err != nil || u.Status != "blocked" {
		t.Fatal("blocked status lost")
	}
	// Even a leftover credential must be inaccessible once the user is deleted.
	if _, err := pool.Pool().Exec(ctx, `UPDATE users SET status='deleted', deleted_at=now(), email=NULL WHERE id=$1`, user.ID); err != nil {
		t.Fatal("deleted fixture failed")
	}
	if _, err := store.UserByID(ctx, user.ID); !errors.Is(err, identity.ErrUserNotFound) {
		t.Fatal("deleted account returned")
	}
	if _, err := store.Password(ctx, user.ID); !errors.Is(err, identity.ErrNoPassword) {
		t.Fatal("deleted account credential returned")
	}
	pool.Close()
	if _, err := store.UserByEmail(ctx, user.Email); !errors.Is(err, postgres.ErrUnavailable) {
		t.Fatal("closed pool was not classified as unavailable")
	}
}

func TestIntegrationRepositoryConcurrentDuplicate(t *testing.T) {
	store, pool := repository(t)
	_, d := testDigest(t)
	ctx := t.Context()
	errs := make(chan error, 6)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range cap(errs) {
		wg.Go(func() {
			<-start
			email := "duplicate@example.org"
			if i%2 == 0 {
				email = " DUPLICATE@Example.org "
			}
			_, err := store.CreateWithPassword(ctx, email, "", d)
			errs <- err
		})
	}
	close(start)
	wg.Wait()
	close(errs)
	var wins int
	for err := range errs {
		if err == nil {
			wins++
		} else if !errors.Is(err, identity.ErrEmailExists) {
			t.Fatal("unexpected duplicate result")
		}
	}
	var users, credentials int
	err := pool.Pool().QueryRow(ctx, `SELECT (SELECT count(*) FROM users),(SELECT count(*) FROM user_credentials)`).Scan(&users, &credentials)
	if err != nil || wins != 1 || users != 1 || credentials != 1 {
		t.Fatal("non-atomic duplicate handling")
	}
}

func TestIntegrationRepositoryRollback(t *testing.T) {
	store, pool := repository(t)
	ctx := t.Context()
	_, d := testDigest(t)
	first, err := store.CreateWithPassword(ctx, "first@example.org", "", d)
	if err != nil || first.PreferredLocale != "en" {
		t.Fatal("initial insert failed")
	}
	// Inject a second-insert failure in this test's disposable schema only.
	// The unrelated unique violation must not be classified as a duplicate email.
	if _, err := pool.Pool().Exec(ctx, `CREATE UNIQUE INDEX test_one_credential ON user_credentials ((true))`); err != nil {
		t.Fatal("fault injection failed")
	}
	user, err := store.CreateWithPassword(ctx, "rollback@example.org", "", d)
	if !errors.Is(err, identity.ErrStore) || user.ID != "" {
		t.Fatal("credential failure did not abort creation")
	}
	if _, err = store.UserByEmail(ctx, "rollback@example.org"); !errors.Is(err, identity.ErrUserNotFound) {
		t.Fatal("orphaned user")
	}
	if _, err = store.Password(ctx, first.ID); err != nil {
		t.Fatal("existing credential lost")
	}
	if _, err = store.CreateWithPassword(ctx, "empty@example.org", "", password.Digest{}); !errors.Is(err, password.ErrInvalidHash) {
		t.Fatal("uninitialised digest accepted")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err = store.UserByID(cancelled, first.ID); !errors.Is(err, context.Canceled) {
		t.Fatal("cancelled lookup continued")
	}
}

func TestIntegrationRepositoryGoogleOnly(t *testing.T) {
	store, pool := repository(t)
	ctx := t.Context()
	// Seed an already linked identity directly. No provider or linking code.
	var id string
	err := pool.Pool().QueryRow(ctx, `WITH account AS (
		INSERT INTO users(email,email_verified,email_verified_at) VALUES ($1,true,now()) RETURNING id
	) INSERT INTO oauth_identities(user_id,provider,provider_subject)
	SELECT id,'google',$2 FROM account RETURNING user_id`, "google@example.org", rand.Text()).Scan(&id)
	if err != nil {
		t.Fatal("could not seed Google-only fixture")
	}
	user, err := store.UserByEmail(ctx, "google@example.org")
	if err != nil || user.ID != id || !user.EmailVerified {
		t.Fatal("Google-only lookup failed")
	}
	if _, err = store.Password(ctx, id); !errors.Is(err, identity.ErrNoPassword) {
		t.Fatal("unexpected credential")
	}
	_, d := testDigest(t)
	if _, err = store.CreateWithPassword(ctx, user.Email, "", d); !errors.Is(err, identity.ErrEmailExists) {
		t.Fatal("implicit account linking")
	}
	if _, err = store.Password(ctx, id); !errors.Is(err, identity.ErrNoPassword) {
		t.Fatal("credential added to Google-only account")
	}
}
