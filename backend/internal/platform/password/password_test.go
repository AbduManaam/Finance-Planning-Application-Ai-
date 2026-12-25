package password

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"testing"

	"golang.org/x/crypto/argon2"
)

func synthetic(t testing.TB) []byte {
	t.Helper()
	p := []byte(rand.Text())
	t.Cleanup(func() { clear(p) })
	return p
}

func TestHashAndVerify(t *testing.T) {
	ctx := t.Context()
	p := synthetic(t)
	d, err := Hash(ctx, p)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := d.PHC()
	if err != nil {
		t.Fatal(err)
	}
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || strings.Join(parts[:4], "$") != "$argon2id$v=19$m=65536,t=3,p=2" {
		t.Fatal("unexpected PHC profile")
	}
	salt, err := base64.RawStdEncoding.Strict().DecodeString(parts[4])
	if err != nil || len(salt) != 16 {
		t.Fatal("wrong salt")
	}
	key := argon2.IDKey(p, salt, 3, 65536, 2, 32)
	defer clear(key)
	if base64.RawStdEncoding.EncodeToString(key) != parts[5] {
		t.Fatal("Argon2id profile mismatch")
	}
	d2, err := Hash(ctx, p)
	if err != nil || d.salt == d2.salt || d.key == d2.key {
		t.Fatal("salt or key reused")
	}
	parsed, err := Parse(encoded)
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := parsed.Verify(ctx, p); err != nil || !ok {
		t.Fatal("correct password rejected")
	}
	if ok, err := parsed.Verify(ctx, synthetic(t)); err != nil || ok {
		t.Fatal("incorrect password result")
	}
	var out bytes.Buffer
	slog.New(slog.NewJSONHandler(&out, nil)).Info("test", "credential", d)
	fmt.Fprintf(&out, "%v %+v %#v", d, d, d)
	if data, err := json.Marshal(d); err != nil || string(data) != "null" {
		t.Fatal("digest must be redacted in JSON")
	}
	for _, secret := range []string{parts[4], parts[5], string(p), fmt.Sprint(d.key)} {
		if strings.Contains(out.String(), secret) {
			t.Fatal("credential exposed")
		}
	}
}

func TestInvalidPHC(t *testing.T) {
	valid := prefix + strings.Repeat("A", 22) + "$" + strings.Repeat("A", 43)
	for _, raw := range []string{
		"", strings.Repeat("x", 1<<20), valid + "$", valid + "=", valid[1:],
		strings.Replace(valid, "argon2id", "argon2i", 1), strings.Replace(valid, "v=19", "v=16", 1),
		strings.Replace(valid, "65536", "99999", 1), strings.Replace(valid, "65536", "32768", 1),
		strings.Replace(valid, "65536", "4294967295", 1), strings.Replace(valid, "t=3", "t=9", 1),
		strings.Replace(valid, "p=2", "p=0", 1), strings.Replace(valid, "p=2", "p=9", 1),
		strings.Replace(valid, "m=65536,t=3", "t=3,m=65536", 1), strings.Replace(valid, "A$", "B$", 1),
		valid[:len(valid)-1] + "B", valid[:len(valid)-1] + "!", strings.Replace(valid, "A$", "A:", 1),
		strings.Replace(valid, "A", "\n", 1), strings.Replace(valid, "A$", "$A", 1),
	} {
		if _, err := Parse(raw); !errors.Is(err, ErrInvalidHash) {
			t.Fatal("invalid PHC accepted")
		}
	}
	var zero Digest
	if _, err := zero.PHC(); !errors.Is(err, ErrInvalidHash) {
		t.Fatal("uninitialised digest stored")
	}
	if ok, err := zero.Verify(t.Context(), synthetic(t)); ok || !errors.Is(err, ErrInvalidHash) {
		t.Fatal("uninitialised digest verified")
	}
}

func TestPasswordBounds(t *testing.T) {
	p := synthetic(t)
	for _, bad := range [][]byte{nil, p[:9], bytes.Repeat(p, 6), append(bytes.Clone(p), 0xff), bytes.Repeat([]byte("🌱"), 129)} {
		if _, err := Hash(t.Context(), bad); !errors.Is(err, ErrInvalidPassword) {
			t.Fatal("invalid password accepted")
		}
	}
	// Preserve whitespace and count code points rather than bytes.
	for _, value := range [][]byte{append([]byte(" "), p[:9]...), bytes.Repeat([]byte("🌱"), 128)} {
		d, err := Hash(t.Context(), value)
		if err != nil {
			t.Fatal(err)
		}
		if ok, err := d.Verify(t.Context(), value); err != nil || !ok {
			t.Fatal("boundary mismatch")
		}
		clear(value)
	}
}

func TestConcurrentHashAndVerify(t *testing.T) {
	ctx := t.Context()
	p := synthetic(t)
	d, err := Hash(ctx, p)
	if err != nil {
		t.Fatal(err)
	}
	if cap(slots) != 2 {
		t.Fatal("unexpected capacity")
	}
	// Saturate both permits deterministically, including on single-core CI.
	func() {
		slots <- struct{}{}
		slots <- struct{}{}
		defer func() { <-slots; <-slots }()
		if _, err := Hash(ctx, p); !errors.Is(err, ErrBusy) {
			t.Fatal("hash bypassed capacity")
		}
		if ok, err := d.Verify(ctx, p); ok || !errors.Is(err, ErrBusy) {
			t.Fatal("verify bypassed capacity")
		}
		if err := VerifyDummy(ctx, p[:1]); !errors.Is(err, ErrBusy) {
			t.Fatal("dummy verification bypassed capacity")
		}
		if ok, err := d.Verify(ctx, p[:1]); ok || !errors.Is(err, ErrBusy) {
			t.Fatal("short login attempt bypassed capacity")
		}
	}()
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := Hash(cancelled, p); !errors.Is(err, context.Canceled) {
		t.Fatal("cancellation ignored")
	}
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range 2 {
		wg.Go(func() {
			<-start
			if i == 0 {
				if _, err := Hash(ctx, p); err != nil {
					t.Error(err)
				}
			} else if ok, err := d.Verify(ctx, p); err != nil || !ok {
				t.Error("concurrent verification failed")
			}
		})
	}
	close(start)
	wg.Wait()
	if len(slots) != 0 {
		t.Fatal("leaked capacity")
	}
}

func BenchmarkHash(b *testing.B) {
	p := synthetic(b)
	b.ReportAllocs()
	for b.Loop() {
		if _, err := Hash(b.Context(), p); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkVerify(b *testing.B) {
	p := synthetic(b)
	d, err := Hash(b.Context(), p)
	if err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	for b.Loop() {
		if ok, err := d.Verify(b.Context(), p); err != nil || !ok {
			b.Fatal("verification failed")
		}
	}
}

func BenchmarkTwoHashes(b *testing.B) {
	p := synthetic(b)
	b.ReportAllocs()
	for b.Loop() {
		var wg sync.WaitGroup
		for range 2 {
			wg.Go(func() {
				if _, err := Hash(b.Context(), p); err != nil {
					b.Error(err)
				}
			})
		}
		wg.Wait()
	}
}
