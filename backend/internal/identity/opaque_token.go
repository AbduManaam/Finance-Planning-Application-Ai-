package identity

import (
	"crypto/sha256"
	"encoding/base64"
	"io"
)

// Refresh and email actions share the wire encoding, never a lookup table.
func newOpaqueToken(source io.Reader) (string, error) {
	var secret [32]byte
	defer clear(secret[:])
	if _, err := io.ReadFull(source, secret[:]); err != nil {
		return "", ErrStore
	}
	return base64.RawURLEncoding.EncodeToString(secret[:]), nil
}

func opaqueTokenHash(raw string) ([32]byte, bool) {
	if len(raw) != 43 {
		return [32]byte{}, false
	}
	buf, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	defer clear(buf)
	if err != nil || len(buf) != 32 {
		return [32]byte{}, false
	}
	return sha256.Sum256([]byte(raw)), true
}
