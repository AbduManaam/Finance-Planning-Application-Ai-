package identity

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestGoogleKeyRotation(t *testing.T) {
	v, clk, a := googleFixture(t, nil)
	b := testGoogleKey(t)
	first, next := testJWKS(t, a, "first"), testJWKS(t, b, "next")
	var calls atomic.Int32
	v.keys.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != googleCerts {
			t.Error("unexpected Google endpoint")
		}
		switch calls.Add(1) {
		case 1:
			return googleReply(200, first), nil
		case 2:
			if r.Header.Get("If-None-Match") != `"version"` {
				t.Error("missing conditional request")
			}
			return googleReply(200, next), nil
		case 3:
			return googleReply(304, ""), nil
		default:
			return googleReply(503, ""), nil
		}
	})
	claims := googleClaims(clk, randomChallengePart())
	old := signGoogle(t, a, "first", claims)
	rotated := signGoogle(t, b, "next", claims)
	for range 2 {
		if _, _, err := v.verifyID(t.Context(), old); err != nil {
			t.Fatal(err)
		}
	}
	if calls.Load() != 1 {
		t.Fatal("fresh key missed cache")
	}
	var wg sync.WaitGroup
	for range 32 {
		wg.Go(func() {
			if _, _, err := v.verifyID(t.Context(), rotated); err != nil {
				t.Error("new key rejected")
			}
		})
	}
	wg.Wait()
	if _, _, err := v.verifyID(t.Context(), old); !errors.Is(err, ErrGoogleToken) {
		t.Fatal("retired key accepted")
	}
	if calls.Load() != 2 {
		t.Fatal("unbounded key refresh")
	}
	clk.seconds.Add(60)
	if _, _, err := v.verifyID(t.Context(), rotated); err != nil || calls.Load() != 3 {
		t.Fatal("ETag revalidation failed")
	}
	clk.seconds.Add(60)
	for range 3 {
		if _, _, err := v.verifyID(t.Context(), rotated); !errors.Is(err, ErrGoogleUnavailable) {
			t.Fatal("stale key accepted")
		}
	}
	if calls.Load() != 4 {
		t.Fatal("failure cooldown ignored")
	}
}

func TestGoogleKeyFailures(t *testing.T) {
	v, clk, key := googleFixture(t, nil)
	token := signGoogle(t, key, "first", googleClaims(clk, randomChallengePart()))
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, _, err := v.verifyID(ctx, token); !errors.Is(err, ErrGoogleUnavailable) {
		t.Fatal("cancelled request accepted")
	}
	for _, status := range []int{200, 302, 304, 503} {
		keys := newGoogleKeys(clk)
		keys.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
			if _, ok := r.Context().Deadline(); !ok {
				t.Error("unbounded key retrieval")
			}
			resp := googleReply(status, "malformed")
			if status == 302 {
				resp.Header.Set("Location", "https://example.org/forbidden")
			}
			return resp, nil
		})
		if _, err := keys.lookup(t.Context(), "first"); !errors.Is(err, ErrGoogleUnavailable) {
			t.Fatal("bad key response accepted")
		}
	}
	v.keys.client.Timeout = 25 * time.Millisecond
	v.keys.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
		<-r.Context().Done()
		return nil, r.Context().Err()
	})
	if _, _, err := v.verifyID(t.Context(), token); !errors.Is(err, ErrGoogleUnavailable) {
		t.Fatal("timeout admitted")
	}
	clk.seconds.Add(3)
	v.keys.client.Transport = roundTrip(func(*http.Request) (*http.Response, error) {
		return googleReply(200, strings.Repeat("x", googleMaxBody+1)), nil
	})
	if _, _, err := v.verifyID(t.Context(), token); !errors.Is(err, ErrGoogleUnavailable) {
		t.Fatal("oversized JWKS accepted")
	}
}

func TestGoogleCachePolicy(t *testing.T) {
	for _, tc := range []struct {
		control, age string
		ttl          time.Duration
	}{
		{"", "", time.Hour}, {"public, max-age=86400", "", 6 * time.Hour}, {"max-age=60", "50", 10 * time.Second},
		{"max-age=60", "60", 0}, {"max-age=60, no-store", "", 0}, {"no-cache", "", 0},
		{"max-age=invalid", "", 0}, {"max-age=50,max-age=1", "", 0}, {"max-age=0", "", 0},
	} {
		h := http.Header{"Cache-Control": {tc.control}, "Age": {tc.age}}
		if googleTTL(h) != tc.ttl {
			t.Fatal("incorrect signing key lifetime")
		}
	}
}

func TestGoogleKeyProfile(t *testing.T) {
	key := testGoogleKey(t)
	doc := testJWKS(t, key, "first")
	for _, bad := range []string{
		`{"keys":[]}`, strings.Replace(doc, "RS256", "RS512", 1),
		strings.Replace(doc, `"sig"`, `"enc"`, 1), strings.Replace(doc, "first", "../../key", 1),
		strings.Replace(doc, `"keys":`, `"keys":[],"keys":`, 1),
	} {
		if _, err := decodeGoogleKeys([]byte(bad)); !errors.Is(err, ErrGoogleUnavailable) {
			t.Fatal("unexpected JWKS accepted")
		}
	}
}
