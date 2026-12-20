package config

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
)

// LoadRateLimitKey is serve-only. Keep the secret out of printable config
// values and avoid requiring an HTTP secret for the migration CLI.
func LoadRateLimitKey(env Environment) ([]byte, error) {
	raw := os.Getenv("PAYPLAN_RATE_LIMIT_KEY")
	if raw == "" && (env == EnvDevelopment || env == EnvTesting) {
		key := make([]byte, 32)
		rand.Read(key)
		return key, nil
	}
	key, err := base64.StdEncoding.Strict().DecodeString(raw)
	if err != nil || len(key) != 32 || bytes.Equal(key, make([]byte, 32)) {
		return nil, errors.New("PAYPLAN_RATE_LIMIT_KEY must encode a nonzero 32-byte secret in base64")
	}
	return key, nil
}

func (cfg *SecurityConfig) loadHTTPPolicy(getenv func(string) string, env Environment) error {
	if raw := strings.TrimSpace(getenv("PAYPLAN_API_REQUESTS_PER_MINUTE")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 1000 {
			return errors.New("PAYPLAN_API_REQUESTS_PER_MINUTE must be 1-1000")
		}
		cfg.APIRequestsPerMinute = n
	}
	if cfg.TrustProxyHeaders {
		for _, entry := range strings.Split(getenv("PAYPLAN_TRUSTED_PROXY_CIDRS"), ",") {
			prefix, err := netip.ParsePrefix(strings.TrimSpace(entry))
			if err != nil || prefix.Bits() == 0 || prefix != prefix.Masked() || prefix.Addr().Is4In6() {
				return errors.New("PAYPLAN_TRUSTED_PROXY_CIDRS requires explicit, aligned proxy networks")
			}
			cfg.TrustedProxies = append(cfg.TrustedProxies, prefix)
		}
	}
	if raw := strings.TrimSpace(getenv("PAYPLAN_CORS_ALLOWED_ORIGINS")); raw != "" {
		for _, item := range strings.Split(raw, ",") {
			origin := strings.TrimSpace(item)
			if !validOrigin(origin, env) {
				return errors.New("PAYPLAN_CORS_ALLOWED_ORIGINS must contain exact web origins")
			}
			cfg.AllowedOrigins = append(cfg.AllowedOrigins, origin)
		}
	}
	return nil
}

func validOrigin(origin string, env Environment) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Hostname() == "" || u.User != nil || origin != u.Scheme+"://"+u.Host ||
		strings.ContainsAny(origin, "*%") || strings.HasSuffix(origin, ":") {
		return false
	}
	if port := u.Port(); port != "" {
		if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
			return false
		}
	}
	ip, _ := netip.ParseAddr(u.Hostname())
	return u.Scheme == "https" || (u.Scheme == "http" && env != EnvProduction &&
		(u.Hostname() == "localhost" || ip.IsLoopback()))
}
