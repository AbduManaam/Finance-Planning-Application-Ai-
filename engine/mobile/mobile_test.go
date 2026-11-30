package mobile

import (
	"bytes"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

var update = flag.Bool("update", false, "rewrite golden responses (review the diff: money numbers need founder approval)")

// golden is one bridge contract case. The same files are meant to be replayed
// against the Android binding (engine-bridge, M2).
type golden struct {
	Method   string          `json:"method"`
	Request  json.RawMessage `json:"request"`
	Response json.RawMessage `json:"response"`
}

func TestGoldenContract(t *testing.T) {
	files, err := filepath.Glob(filepath.Join("testdata", "golden", "*.json"))
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatal("no golden files")
	}
	for _, path := range files {
		t.Run(strings.TrimSuffix(filepath.Base(path), ".json"), func(t *testing.T) {
			raw, err := os.ReadFile(path) //nolint:gosec // G304: test fixture path from Glob
			if err != nil {
				t.Fatal(err)
			}
			var g golden
			if err := json.Unmarshal(raw, &g); err != nil {
				t.Fatal(err)
			}
			got := Call(g.Method, string(g.Request))
			if *update {
				g.Response = json.RawMessage(got)
				writeGolden(t, path, g)
				return
			}
			if !jsonEqual(t, got, string(g.Response)) {
				t.Fatalf("response mismatch\n got: %s\nwant: %s", got, g.Response)
			}
		})
	}
}

func writeGolden(t *testing.T, path string, g golden) {
	t.Helper()
	b, err := json.MarshalIndent(g, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, append(b, '\n'), 0o600); err != nil {
		t.Fatal(err)
	}
}

func jsonEqual(t *testing.T, a, b string) bool {
	t.Helper()
	var x, y any
	if err := json.Unmarshal([]byte(a), &x); err != nil {
		t.Fatalf("response is not JSON: %v: %s", err, a)
	}
	if err := json.Unmarshal([]byte(b), &y); err != nil {
		t.Fatalf("golden is not JSON: %v", err)
	}
	xb, _ := json.Marshal(x)
	yb, _ := json.Marshal(y)
	return bytes.Equal(xb, yb)
}

func TestCallNeverPanicsOnGarbage(t *testing.T) {
	for m := range handlers {
		for _, req := range []string{"", "null", "{", "[]", `{"x":1}`, `{"toPlan":-1}`, `{} {}`} {
			out := Call(m, req)
			if !json.Valid([]byte(out)) {
				t.Fatalf("%s(%q) returned invalid JSON: %s", m, req, out)
			}
		}
	}
	if Version() != ContractVersion {
		t.Fatal("version mismatch")
	}
}

func FuzzCall(f *testing.F) {
	f.Add("split", `{"toPlan":2700000,"rule":{"id":"custom","buckets":[{"name":"Spend","kind":"spend","bp":7500},{"name":"Save","kind":"save","bp":2500}]}}`)
	f.Add("replan", `{"toPlan":2700000}`)
	f.Fuzz(func(t *testing.T, method, req string) {
		out := Call(method, req)
		if !json.Valid([]byte(out)) {
			t.Fatalf("invalid JSON for %q %q: %s", method, req, out)
		}
	})
}
