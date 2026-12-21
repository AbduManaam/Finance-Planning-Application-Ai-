package identity

import (
	"context"
	"crypto/rsa"
	"encoding/json"
	jsonv2 "encoding/json/v2"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-jose/go-jose/v4"
	"golang.org/x/sync/singleflight"

	"payplan/backend/internal/platform/clock"
)

const (
	googleCerts   = "https://www.googleapis.com/oauth2/v3/certs"
	googleTimeout = 3 * time.Second
	googleMaxBody = 64 << 10
)

var googleKeyID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)

type googleKeySnapshot struct {
	public map[string]*rsa.PublicKey
	expiry time.Time
	etag   string
}

// Only Google's pinned HTTPS origin supplies signing keys. A shared Redis
// writer must not be able to introduce a provider signing key.
type googleKeys struct {
	clock      clock.Clock
	client     *http.Client
	flight     singleflight.Group
	mu         sync.Mutex
	current    googleKeySnapshot
	retryAfter time.Time
	missAfter  time.Time
}

func newGoogleKeys(clk clock.Clock) *googleKeys {
	return &googleKeys{clock: clk, client: &http.Client{Timeout: googleTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func (g *googleKeys) lookup(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	if ctx.Err() != nil {
		return nil, ErrGoogleUnavailable
	}
	g.mu.Lock()
	current := g.current
	g.mu.Unlock()
	if key := current.public[kid]; key != nil && g.clock.Now().Before(current.expiry) {
		return key, nil
	}

	// A disconnected caller stops waiting without cancelling the bounded fetch
	// for other callers. All key IDs share one flight, including unknown IDs.
	result := g.flight.DoChan("google", func() (any, error) {
		return g.update(kid)
	})
	select {
	case <-ctx.Done():
		return nil, ErrGoogleUnavailable
	case res := <-result:
		if res.Err != nil {
			return nil, ErrGoogleUnavailable
		}
		set := res.Val.(googleKeySnapshot)
		key := set.public[kid]
		if key == nil {
			return nil, ErrGoogleToken
		}
		return key, nil
	}
}

func (g *googleKeys) update(kid string) (googleKeySnapshot, error) {
	g.mu.Lock()
	now := g.clock.Now()
	old := g.current
	fresh := now.Before(old.expiry)
	if fresh && (old.public[kid] != nil || now.Before(g.missAfter)) {
		g.mu.Unlock()
		return old, nil
	}
	if now.Before(g.retryAfter) {
		g.mu.Unlock()
		return googleKeySnapshot{}, ErrGoogleUnavailable
	}
	g.mu.Unlock()
	next, err := g.fetch(old)
	g.mu.Lock()
	defer g.mu.Unlock()
	if err != nil {
		g.retryAfter = g.clock.Now().Add(2 * time.Second)
		return googleKeySnapshot{}, ErrGoogleUnavailable
	}
	// Allow an immediate rotation after initial load, then bound unknown-kid
	// refreshes regardless of how many different IDs an attacker submits.
	if fresh || next.public[kid] == nil {
		g.missAfter = g.clock.Now().Add(10 * time.Second)
	}
	if next.expiry.IsZero() {
		g.current = googleKeySnapshot{}
	} else {
		g.current = next
	}
	return next, nil
}

func (g *googleKeys) fetch(old googleKeySnapshot) (googleKeySnapshot, error) {
	var zero googleKeySnapshot
	ctx, cancel := context.WithTimeout(context.Background(), googleTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, googleCerts, nil)
	if err != nil {
		return zero, ErrGoogleUnavailable
	}
	if old.etag != "" {
		req.Header.Set("If-None-Match", old.etag)
	}
	resp, err := g.client.Do(req)
	if err != nil {
		return zero, ErrGoogleUnavailable
	}
	defer func() { _ = resp.Body.Close() }()
	var next googleKeySnapshot
	switch resp.StatusCode {
	case http.StatusNotModified:
		if old.etag == "" || len(old.public) == 0 {
			return zero, ErrGoogleUnavailable
		}
		next = old
	case http.StatusOK:
		data, err := io.ReadAll(io.LimitReader(resp.Body, googleMaxBody+1))
		if err != nil || len(data) > googleMaxBody {
			return zero, ErrGoogleUnavailable
		}
		next.public, err = decodeGoogleKeys(data)
		if err != nil {
			return zero, err
		}
	default:
		return zero, ErrGoogleUnavailable
	}
	if etag := resp.Header.Get("ETag"); etag != "" && len(etag) <= 256 {
		next.etag = etag
	}
	ttl := googleTTL(resp.Header)
	if ttl == 0 {
		next.expiry = time.Time{}
	} else {
		next.expiry = g.clock.Now().Add(ttl)
	}
	return next, nil
}

func decodeGoogleKeys(data []byte) (map[string]*rsa.PublicKey, error) {
	var set struct {
		Keys []json.RawMessage `json:"keys"`
	}
	if jsonv2.Unmarshal(data, &set) != nil || len(set.Keys) == 0 || len(set.Keys) > 32 {
		return nil, ErrGoogleUnavailable
	}
	keys := make(map[string]*rsa.PublicKey, len(set.Keys))
	for _, item := range set.Keys {
		var key jose.JSONWebKey
		if json.Unmarshal(item, &key) != nil || !key.Valid() || !key.IsPublic() || key.Algorithm != "RS256" ||
			key.Use != "sig" || !googleKeyID.MatchString(key.KeyID) || keys[key.KeyID] != nil {
			return nil, ErrGoogleUnavailable
		}
		pub, ok := key.Key.(*rsa.PublicKey)
		if !ok || pub.N.BitLen() < 2048 || pub.N.BitLen() > 8192 {
			return nil, ErrGoogleUnavailable
		}
		keys[key.KeyID] = pub
	}
	return keys, nil
}

// Apply the response age before capping retention at the design's six hours.
// Malformed freshness directives permit no reuse.
func googleTTL(h http.Header) time.Duration {
	seconds := int64(3600)
	seen := false
	for _, line := range h.Values("Cache-Control") {
		for _, part := range strings.Split(line, ",") {
			name, value, _ := strings.Cut(strings.TrimSpace(part), "=")
			switch strings.ToLower(strings.TrimSpace(name)) {
			case "no-store", "no-cache":
				return 0
			case "max-age":
				n, err := strconv.ParseInt(strings.Trim(strings.TrimSpace(value), `"`), 10, 32)
				if seen || err != nil || n < 0 {
					return 0
				}
				seconds, seen = n, true
			}
		}
	}
	if raw := h.Get("Age"); raw != "" {
		age, err := strconv.ParseInt(raw, 10, 32)
		if err != nil || age < 0 {
			return 0
		}
		seconds -= age
	}
	return time.Duration(max(0, min(seconds, 21600))) * time.Second
}
