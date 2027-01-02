package admin

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestOperationPermissions(t *testing.T) {
	for _, a := range []string{"block", "unblock", "force-logout", "retry", "rollout", "flags", "overview", "health", "audit.read"} {
		if !permitted("super_admin", a) || permitted("support", a) || permitted("content", a) {
			t.Fatal(a)
		}
	}
	for _, a := range []string{"save", "publish", "withdraw", "content"} {
		if !permitted("content", a) || permitted("support", a) {
			t.Fatal(a)
		}
	}
	for _, a := range []string{"open", "claim", "resolve", "tickets", "requests", "lookup"} {
		if permitted("content", a) || !permitted("support", a) {
			t.Fatal(a)
		}
	}
}

func testOperations(t *testing.T, db *pgxpool.Pool, m *Module, cookie *http.Cookie, call func(string, string, *http.Cookie, func(*http.Request)) *httptest.ResponseRecorder) {
	t.Helper()
	ctx := t.Context()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	send := func(action string, c *command, status int) string {
		t.Helper()
		var body []byte
		if c != nil {
			body, _ = json.Marshal(c)
		}
		r := call(action, string(body), cookie, nil)
		if r.Code != status {
			t.Fatalf("%s returned %d, want %d", action, r.Code, status)
		}
		return r.Body.String()
	}
	readID := func(s string) string {
		var v struct{ ID string }
		if json.Unmarshal([]byte(s), &v) != nil || v.ID == "" {
			t.Fatal("id missing")
		}
		return v.ID
	}
	user := uuid.NewString()
	exec("INSERT INTO users(id,email) VALUES($1,'sample@demo.test')", user)
	exec(`WITH d AS (INSERT INTO devices(user_id,device_fingerprint_hash,app_version) VALUES($1,decode(repeat('ab',32),'hex'),'2.0') RETURNING id)
 INSERT INTO user_sessions(user_id,device_id,auth_method) SELECT $1,id,'password' FROM d`, user)
	for _, a := range []string{"overview", "health", "tickets", "requests", "flags", "content"} {
		send(a, nil, 200)
	}
	u := send("lookup", &command{ID: "sample@demo.test"}, 200)
	if readID(u) != user || strings.Contains(u, "sample@") {
		t.Fatal("projection")
	}
	send("block", &command{ID: user}, 422)
	op := func(a, id string, status int) string { return send(a, &command{ID: id, Confirm: a}, status) }
	exec("ALTER TABLE admin_audit ADD CONSTRAINT fail_block CHECK(action <> 'block') NOT VALID")
	op("block", user, 503)
	exec("ALTER TABLE admin_audit DROP CONSTRAINT fail_block")
	var active bool
	if err := db.QueryRow(ctx, "SELECT EXISTS(SELECT FROM user_sessions WHERE user_id=$1 AND revoked_at IS NULL)", user).Scan(&active); err != nil || !active {
		t.Fatal("revocation did not roll back")
	}
	op("block", user, 200)
	op("block", user, 409)
	auditBody := send("audit", nil, 200)
	if !strings.Contains(auditBody, user) || !strings.Contains(auditBody, "block") {
		t.Fatal("missing audit target")
	}
	op("unblock", user, 200)
	var revoked bool
	if err := db.QueryRow(ctx, "SELECT revoked_reason='force_logout' FROM user_sessions WHERE user_id=$1", user).Scan(&revoked); err != nil || !revoked {
		t.Fatal("session restored")
	}
	exec("INSERT INTO user_sessions(user_id,device_id,auth_method) SELECT user_id,id,'password' FROM devices WHERE user_id=$1", user)
	op("force-logout", user, 200)
	var count int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM user_sessions WHERE user_id=$1 AND revoked_at IS NULL", user).Scan(&count); err != nil || count != 0 {
		t.Fatal("logout failed")
	}
	ticket := readID(send("open", &command{ID: user, Kind: "access", Confirm: "open"}, 200))
	op("resolve", ticket, 409)
	op("claim", ticket, 200)
	op("resolve", ticket, 200)
	exec("INSERT INTO support_tickets(category,state) SELECT 'feedback','resolved' FROM generate_series(1,100)")
	for _, path := range []string{"tickets", "tickets?offset=50", "tickets?offset=100"} {
		var rows []struct{ ID string }
		if json.Unmarshal([]byte(send(path, nil, 200)), &rows) != nil || len(rows) == 0 || len(rows) > 51 {
			t.Fatal("missing ticket page", path)
		}
	}
	send("tickets?offset=-1", nil, 422)
	req := uuid.NewString()
	exec("INSERT INTO deletion_requests(id,user_id,user_id_hash,source,status) VALUES($1,$2,decode(repeat('cd',32),'hex'),'in_app','failed')", req, user)
	op("retry", req, 409)
	exec("UPDATE users SET status='deleted',deleted_at=now(),email=NULL WHERE id=$1", user)
	op("retry", req, 200)
	op("retry", req, 409)
	c := command{Kind: "announcement", Name: "release", Locale: "ml", Body: "hello"}
	id := readID(send("save", &c, 200))
	public := func() string {
		r := httptest.NewRecorder()
		m.Updates(r, httptest.NewRequest("GET", "/v1/updates", nil))
		if r.Code != 200 {
			t.Fatal(r.Code)
		}
		return r.Body.String()
	}
	if public() != "[]" {
		t.Fatal("draft visible")
	}
	c.ID = id
	c.Revision = 1
	c.Confirm = "publish"
	send("publish", &c, 200)
	send("publish", &c, 409)
	c.Revision = 2
	c.Body = "draft"
	send("save", &c, 200)
	if !strings.Contains(public(), "hello") || strings.Contains(public(), "draft") {
		t.Fatal("draft replaced publication")
	}
	send("withdraw", &command{ID: id, Revision: 3, Confirm: "withdraw"}, 200)
	if public() != "[]" {
		t.Fatal("withdrawal failed")
	}
	c = command{Kind: "flag", Name: "pilot", Locale: "en", Body: "101", Confirm: "rollout"}
	send("rollout", &c, 422)
	c.Body = "10"
	send("rollout", &c, 200)
	if !strings.Contains(public(), "pilot") {
		t.Fatal("missing rollout")
	}
}
