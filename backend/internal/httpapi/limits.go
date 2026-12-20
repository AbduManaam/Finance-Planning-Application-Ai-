package httpapi

import (
	"context"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"

	"payplan/backend/internal/platform/redis"
)

// RateLimiter consumes a single request for the resolved client address.
type RateLimiter interface {
	Allow(context.Context, string) (redis.RateDecision, error)
}

type clientIPKey struct{}

// ClientIP returns the validated address for downstream policies. Do not log it.
func ClientIP(ctx context.Context) netip.Addr {
	ip, _ := ctx.Value(clientIPKey{}).(netip.Addr)
	return ip
}

func resolveIP(r *http.Request, trusted []netip.Prefix) (netip.Addr, bool) {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return netip.Addr{}, false
	}
	ip := peer.Addr().Unmap()
	isTrusted := func(addr netip.Addr) bool {
		return slices.ContainsFunc(trusted, func(p netip.Prefix) bool { return p.Contains(addr) })
	}
	if !isTrusted(ip) {
		return ip, true
	}
	// Only the trusted suffix may identify the preceding hop. Ignore any
	// client-supplied prefix to the left of the first untrusted address.
	values := r.Header.Values("X-Forwarded-For")
	if len(values) == 0 {
		return ip, true
	}
	if len(values) != 1 || len(values[0]) > 1024 {
		return netip.Addr{}, false
	}
	chain := strings.Split(values[0], ",")
	if len(chain) > 16 {
		return netip.Addr{}, false
	}
	for i := len(chain) - 1; i >= 0 && isTrusted(ip); i-- {
		hop, err := netip.ParseAddr(strings.TrimSpace(chain[i]))
		if err != nil || hop.Zone() != "" {
			return netip.Addr{}, false
		}
		ip = hop.Unmap()
	}
	return ip, true
}

func rateLimit(limiter RateLimiter, trusted []netip.Prefix) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip, ok := resolveIP(r, trusted)
			if !ok {
				WriteError(w, r, errClientAddress)
				return
			}
			r.Header.Del("Forwarded")
			r.Header.Del("X-Forwarded-For")
			r.Header.Del("X-Real-IP")
			r = r.WithContext(context.WithValue(r.Context(), clientIPKey{}, ip))
			if AllowRequest(w, r, limiter, ip.String()) {
				next.ServeHTTP(w, r)
			}
		})
	}
}

// AllowRequest charges one quota and writes the standard failure response
// on denial. Callers must stop processing when it returns false.
func AllowRequest(w http.ResponseWriter, r *http.Request, limiter RateLimiter, subject string) bool {
	if limiter == nil {
		WriteError(w, r, errUnavailable)
		return false
	}
	d, err := limiter.Allow(r.Context(), subject)
	if err != nil {
		WriteError(w, r, errUnavailable)
		return false
	}
	if !d.Allowed {
		seconds := max(1, (d.RetryAfter-1)/time.Second+1)
		w.Header().Set("Retry-After", strconv.FormatInt(int64(seconds), 10))
		WriteError(w, r, errRateLimited)
		return false
	}
	return true
}
