package main

import (
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIntegrationAdminBoundary(t *testing.T) {
	f := newRegisterFixture(t)
	for _, key := range []string{"PAYPLAN_ADMIN_ORIGIN", "PAYPLAN_ADMIN_CIDRS", "PAYPLAN_ADMIN_KEY"} {
		t.Setenv(key, "")
	}
	const origin = "https://admin.example.test"
	status := func(h http.Handler) int {
		req := httptest.NewRequest("GET", origin+"/admin/v1/session", nil)
		req.RemoteAddr = "198.51.100.5:5231"
		req.Header.Set("X-PayPlan-Admin", "1")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	if got := status(f.server(t)); got != 404 {
		t.Fatalf("disabled status %d", got)
	}
	key := make([]byte, 32)
	rand.Read(key)
	t.Setenv("PAYPLAN_ADMIN_ORIGIN", origin)
	t.Setenv("PAYPLAN_ADMIN_CIDRS", "198.51.100.5/32")
	t.Setenv("PAYPLAN_ADMIN_KEY", base64.StdEncoding.EncodeToString(key))
	h := f.server(t)
	for i := 1; i <= 30; i++ {
		if got := status(h); got != 401 {
			t.Fatalf("request %d status %d", i, got)
		}
	}
	if got := status(h); got != 429 {
		t.Fatalf("missing admin quota, status %d", got)
	}
	if err := f.client.Close(); err != nil {
		t.Fatal(err)
	}
	if got := status(h); got != 503 {
		t.Fatalf("Redis unavailable status %d", got)
	}
}
