// Package password handles PayPlan's fixed Argon2id password profile.
package password

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	memoryKiB   = 64 * 1024
	iterations  = 3
	parallelism = 2
	saltSize    = 16
	keySize     = 32
)

var (
	// ErrInvalidPassword rejects invalid UTF-8 or out-of-policy lengths.
	ErrInvalidPassword = errors.New("password: invalid length or encoding")
	// ErrInvalidHash indicates malformed data or a non-approved PHC profile.
	ErrInvalidHash = errors.New("password: invalid or unsupported hash")
	// ErrBusy indicates that the process has no available Argon2 slots.
	ErrBusy = errors.New("password: capacity exhausted")

	// Share the budget across all callers, including verification. Do not
	// queue plaintext or start background work when both slots are occupied.
	slots    = make(chan struct{}, 2)
	encoding = base64.RawStdEncoding.Strict()
	prefix   = fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$", argon2.Version, memoryKiB, iterations, parallelism)
)

// Digest has no exported fields. PHC is the only storage representation.
type Digest struct {
	salt  [saltSize]byte
	key   [keySize]byte
	valid bool
}

func (Digest) String() string { return "[redacted]" }

// GoString also redacts Go-syntax diagnostic output.
func (d Digest) GoString() string { return d.String() }

// MarshalJSON keeps credentials out of responses even if fields are added later.
func (Digest) MarshalJSON() ([]byte, error) { return []byte("null"), nil }

// PHC returns the credential for database storage only.
func (d Digest) PHC() (string, error) {
	if !d.valid {
		return "", ErrInvalidHash
	}
	return prefix + encoding.EncodeToString(d.salt[:]) + "$" + encoding.EncodeToString(d.key[:]), nil
}

// Parse accepts only the approved canonical PHC profile. Reject other lengths,
// versions and costs before decoding or performing any Argon2 work.
func Parse(phc string) (Digest, error) {
	n := encoding.EncodedLen(saltSize)
	if len(phc) != len(prefix)+n+1+encoding.EncodedLen(keySize) || !strings.HasPrefix(phc, prefix) {
		return Digest{}, ErrInvalidHash
	}
	fields := phc[len(prefix):]
	if fields[n] != '$' || strings.ContainsAny(fields, "\r\n") {
		return Digest{}, ErrInvalidHash
	}
	var d Digest
	if size, err := encoding.Decode(d.salt[:], []byte(fields[:n])); err != nil || size != saltSize {
		return Digest{}, ErrInvalidHash
	}
	if size, err := encoding.Decode(d.key[:], []byte(fields[n+1:])); err != nil || size != keySize {
		return Digest{}, ErrInvalidHash
	}
	d.valid = true
	return d, nil
}

// Hash and Verify borrow the caller's bytes for the duration of the call.
// The caller owns clearing them. Passwords are never trimmed or normalised.
func Hash(ctx context.Context, plaintext []byte) (Digest, error) {
	var d Digest
	if !ValidLoginInput(plaintext) || utf8.RuneCount(plaintext) < 10 {
		return Digest{}, ErrInvalidPassword
	}
	rand.Read(d.salt[:])
	key, err := derive(ctx, plaintext, d.salt[:])
	if err != nil {
		return Digest{}, err
	}
	copy(d.key[:], key)
	clear(key)
	d.valid = true
	return d, nil
}

// ValidLoginInput enforces the LoginRequest bounds. New passwords still
// require at least ten code points in Hash.
func ValidLoginInput(plaintext []byte) bool {
	return len(plaintext) > 0 && len(plaintext) <= 128*utf8.UTFMax && utf8.Valid(plaintext) && utf8.RuneCount(plaintext) <= 128
}

// VerifyDummy spends the same verification budget for an absent credential.
// It never returns a match or a digest that could be persisted.
func VerifyDummy(ctx context.Context, plaintext []byte) error {
	d := Digest{valid: true}
	rand.Read(d.salt[:])
	rand.Read(d.key[:])
	_, err := d.Verify(ctx, plaintext)
	return err
}

// Verify returns false without an error for a well-formed password mismatch.
func (d Digest) Verify(ctx context.Context, plaintext []byte) (bool, error) {
	if !d.valid {
		return false, ErrInvalidHash
	}
	if !ValidLoginInput(plaintext) {
		return false, ErrInvalidPassword
	}
	key, err := derive(ctx, plaintext, d.salt[:])
	if err != nil {
		return false, err
	}
	defer clear(key)
	return subtle.ConstantTimeCompare(key, d.key[:]) == 1, nil
}

func derive(ctx context.Context, plaintext, salt []byte) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	select {
	case slots <- struct{}{}:
		defer func() { <-slots }()
	default:
		return nil, ErrBusy
	}
	// IDKey is synchronous. Hold the slot until it returns even on cancellation.
	key := argon2.IDKey(plaintext, salt, iterations, memoryKiB, parallelism, keySize)
	if err := ctx.Err(); err != nil {
		clear(key)
		return nil, err
	}
	return key, nil
}
