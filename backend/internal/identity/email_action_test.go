package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func TestEmailActionToken(t *testing.T) {
	if EmailVerification.lifetime() != 24*time.Hour || PasswordRecovery.lifetime() != 20*time.Minute || EmailAction("unknown").lifetime() != 0 {
		t.Fatal("unexpected action policy")
	}
	seen := map[[32]byte]bool{}
	for range 128 {
		raw, err := newOpaqueToken(rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		b, err := base64.RawURLEncoding.Strict().DecodeString(raw)
		hash, ok := opaqueTokenHash(raw)
		if err != nil || len(b) != 32 || !ok || seen[hash] || hash != sha256.Sum256([]byte(raw)) {
			t.Fatal("invalid or repeated secret")
		}
		seen[hash] = true
	}
}

func TestEmailActionRedaction(t *testing.T) {
	raw, err := newOpaqueToken(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	result := EmailActionToken{target: "private@example.org", raw: raw}
	var log bytes.Buffer
	fmt.Fprintf(&log, "%v %+v %#v", result, result, result)
	slog.New(slog.NewJSONHandler(&log, nil)).Info("check", "delivery", result)
	if err := json.NewEncoder(&log).Encode(result); err == nil {
		t.Fatal("delivery could be serialised")
	} else {
		log.WriteString(err.Error())
	}
	if strings.Contains(log.String(), raw) || strings.Contains(log.String(), result.target) {
		t.Fatal("secret or recipient exposed")
	}
}

func TestEmailActionMalformed(t *testing.T) {
	s := &EmailActionService{}
	apply := func(context.Context, pgx.Tx, User) error { t.Fatal("unexpected callback"); return nil }
	raw, err := newOpaqueToken(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"", raw + "=", raw[:42], raw[:42] + "B", raw[:42] + "!", raw[:42] + "\n", strings.Repeat("a", 8192)} {
		if err := s.Consume(t.Context(), EmailVerification, bad, nil, apply); !errors.Is(err, ErrInvalidEmailAction) {
			t.Fatal("invalid encoding accepted")
		}
	}
	if err := s.Consume(t.Context(), EmailAction("unknown"), raw, nil, apply); !errors.Is(err, ErrInvalidEmailAction) {
		t.Fatal("unknown purpose accepted")
	}
	if err := s.Consume(t.Context(), PasswordRecovery, raw, nil, nil); !errors.Is(err, ErrInvalidEmailAction) {
		t.Fatal("missing transaction callback accepted")
	}
}
