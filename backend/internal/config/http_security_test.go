package config

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"strings"
	"testing"
)

func TestHTTPTrustAndOriginConfig(t *testing.T) {
	for _, bad := range []map[string]string{
		{"PAYPLAN_TRUST_PROXY_HEADERS": "true"},
		{"PAYPLAN_TRUST_PROXY_HEADERS": "true", "PAYPLAN_TRUSTED_PROXY_CIDRS": "0.0.0.0/0"},
		{"PAYPLAN_TRUST_PROXY_HEADERS": "true", "PAYPLAN_TRUSTED_PROXY_CIDRS": "::/0"},
		{"PAYPLAN_TRUST_PROXY_HEADERS": "true", "PAYPLAN_TRUSTED_PROXY_CIDRS": "10.1.2.3/8"},
		{"PAYPLAN_TRUST_PROXY_HEADERS": "true", "PAYPLAN_TRUSTED_PROXY_CIDRS": "not-a-network"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "*"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "https://*.example.org"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "https://example.org/path"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "https://user@example.org"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "https://example.org?value=private"},
		{"PAYPLAN_CORS_ALLOWED_ORIGINS": "http://example.org"},
		{"PAYPLAN_API_REQUESTS_PER_MINUTE": "0"},
		{"PAYPLAN_API_REQUESTS_PER_MINUTE": "1001"},
	} {
		if _, err := load(env(bad)); err == nil || strings.Contains(err.Error(), "private") {
			t.Fatal("unsafe HTTP configuration accepted or disclosed")
		}
	}
	m := validProdEnv()
	m["PAYPLAN_CORS_ALLOWED_ORIGINS"] = "http://localhost:3000"
	if _, err := load(env(m)); err == nil {
		t.Fatal("production enabled cleartext CORS")
	}
	cfg, err := load(env(map[string]string{
		"PAYPLAN_TRUST_PROXY_HEADERS":     "true",
		"PAYPLAN_TRUSTED_PROXY_CIDRS":     "10.0.0.0/8, 2001:db8::/32",
		"PAYPLAN_CORS_ALLOWED_ORIGINS":    "https://admin.example.org, http://localhost:3000",
		"PAYPLAN_API_REQUESTS_PER_MINUTE": "75",
	}))
	if err != nil || len(cfg.Security.TrustedProxies) != 2 || len(cfg.Security.AllowedOrigins) != 2 || cfg.Security.APIRequestsPerMinute != 75 {
		t.Fatal("HTTP security settings did not load")
	}
}

func TestRateLimitKey(t *testing.T) {
	for _, raw := range []string{"", "private-sentinel", base64.StdEncoding.EncodeToString(make([]byte, 32))} {
		t.Setenv("PAYPLAN_RATE_LIMIT_KEY", raw)
		if _, err := LoadRateLimitKey(EnvProduction); err == nil || strings.Contains(err.Error(), "private-sentinel") {
			t.Fatal("missing or unsafe production key")
		}
	}
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", "")
	if k, err := LoadRateLimitKey(EnvTesting); err != nil || len(k) != 32 {
		t.Fatal("missing ephemeral test key")
	}
	key := make([]byte, 32)
	rand.Read(key)
	t.Setenv("PAYPLAN_RATE_LIMIT_KEY", base64.StdEncoding.EncodeToString(key))
	if got, err := LoadRateLimitKey(EnvProduction); err != nil || !bytes.Equal(key, got) {
		t.Fatal("deployment key mismatch")
	}
}
