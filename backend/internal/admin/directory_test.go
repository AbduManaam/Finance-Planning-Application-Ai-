package admin

import (
	"encoding/json"
	"strings"
	"testing"
)

func testDirectory(t *testing.T, exec func(string), send func(string, int) string) {
	t.Helper()
	exec(`INSERT INTO users(email,email_verified,email_verified_at,status,blocked_at)
 SELECT 'demo'||lpad(i::text,2,'0')||'@example.test',i%2=0,CASE WHEN i%2=0 THEN now() END,
 CASE WHEN i<=2 THEN 'blocked' ELSE 'active' END,CASE WHEN i<=2 THEN now() END FROM generate_series(1,36)i`)
	type page struct {
		Total int
		Rows  []map[string]any
	}
	read := func(q string, total, size int) page {
		t.Helper()
		var p page
		if err := json.Unmarshal([]byte(send(q, 200)), &p); err != nil || p.Total != total || len(p.Rows) != size {
			t.Fatalf("query %s got total=%d size=%d err=%v", q, p.Total, len(p.Rows), err)
		}
		for _, row := range p.Rows {
			if len(row) != 8 {
				t.Fatal("unexpected directory fields")
			}
			for _, key := range []string{"id", "email", "verified", "created", "status", "seen", "version", "sessions"} {
				if _, ok := row[key]; !ok {
					t.Fatal(key)
				}
			}
		}
		return p
	}
	p := read(`{"sort":"email"}`, 36, 36)
	if p.Rows[0]["email"] != "demo01@example.test" || read(`{"sort":"email","desc":true}`, 36, 36).Rows[0]["email"] != "demo36@example.test" {
		t.Fatal("email order")
	}
	read(`{"search":"DEMO0"}`, 9, 9)
	id := p.Rows[0]["id"].(string)
	read(`{"search":"`+strings.ToUpper(id[:18])+`"}`, 1, 1)
	read(`{"search":"%"}`, 0, 0)
	read(`{"status":"blocked","verified":false}`, 1, 1)
	read(`{"status":"active","verified":true}`, 17, 17)
	for _, sort := range []string{"status", "seen", "created", "sessions", "id", "verified", "version"} {
		read(`{"sort":"`+sort+`"}`, 36, 36)
	}
	for _, bad := range []string{`{"offset":-1}`, `{"sort":"password"}`, `{"status":"deleted"}`} {
		send(bad, 422)
	}
	exec(`INSERT INTO users(email) SELECT 'extra'||i||'@example.test' FROM generate_series(1,18)i`)
	first := read("{}", 54, 50)
	second := read(`{"offset":50}`, 54, 4)
	seen := map[any]bool{}
	for _, r := range append(first.Rows, second.Rows...) {
		if seen[r["id"]] {
			t.Fatal("duplicate across pages")
		}
		seen[r["id"]] = true
	}
}
