package admin

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"payplan/backend/internal/httpapi"
)

type directoryRequest struct {
	Search   string `json:"search"`
	Status   string `json:"status"`
	Verified *bool  `json:"verified"`
	Sort     string `json:"sort"`
	Desc     bool   `json:"desc"`
	Offset   int    `json:"offset"`
}

// Only these server-defined identifiers may be used in ORDER BY.
var directoryFields = map[string]string{
	"": "created", "created": "created", "email": "email", "id": "id", "status": "status",
	"verified": "verified", "seen": "seen", "version": "version", "sessions": "sessions",
}

func (q directoryRequest) Validate(v *httpapi.Validator) {
	v.Required("search", utf8.RuneCountInString(q.Search) <= 320 && !strings.ContainsRune(q.Search, 0))
	v.Required("status", q.Status == "" || q.Status == "active" || q.Status == "blocked")
	v.Required("sort", directoryFields[q.Sort] != "")
	v.Required("offset", q.Offset >= 0 && q.Offset <= 2147483647 && q.Offset%50 == 0)
}

func listAccounts(ctx context.Context, tx pgx.Tx, q directoryRequest) (any, error) {
	order := directoryFields[q.Sort]
	if q.Desc {
		order += " DESC"
	}
	// Count and page use the same snapshot. UUID resolves ties, even for identical creation times.
	// strpos treats literal % and _ in email fragments as ordinary characters.
	const query = `WITH matched AS (
 SELECT id,email,status,email_verified AS verified,created_at AS created FROM users
 WHERE deleted_at IS NULL AND status IN ('active','blocked')
 AND ($1::text='' OR strpos(lower(email),lower($1))>0 OR strpos(id::text,lower($1))>0)
 AND ($2::text='' OR status=$2) AND ($3::boolean IS NULL OR email_verified=$3)
 ), details AS (
 SELECT m.*,d.app_version AS version,d.last_seen_at AS seen,
 (SELECT count(*) FROM user_sessions s WHERE s.user_id=m.id AND s.revoked_at IS NULL AND s.expires_at>now()) AS sessions
 FROM matched m LEFT JOIN LATERAL (SELECT app_version,last_seen_at FROM devices
 WHERE user_id=m.id ORDER BY last_seen_at DESC,id LIMIT 1) d ON true
 )
 SELECT json_build_object('total',(SELECT count(*) FROM matched),'rows',
 coalesce((SELECT json_agg(page) FROM (SELECT * FROM details ORDER BY `
	return result(ctx, tx, query+order+` NULLS LAST,id LIMIT 50 OFFSET $4) page),'[]'))`,
		strings.TrimSpace(q.Search), q.Status, q.Verified, q.Offset)
}
