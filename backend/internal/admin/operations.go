package admin

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"payplan/backend/internal/httpapi"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type command struct {
	directory directoryRequest
	offset    int
	ID        string `json:"id"`
	Confirm   string `json:"confirm"`
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	Locale    string `json:"locale"`
	Body      string `json:"body"`
	Revision  int    `json:"revision"`
}

func (c command) Validate(v *httpapi.Validator) {
	v.Required("id", len(c.ID) <= 320)
	v.Required("body", utf8.RuneCountInString(c.Body) <= 600 && !strings.ContainsRune(c.Body, 0))
	v.Required("revision", c.Revision >= 0)
}

var keyName = regexp.MustCompile("^[a-z][a-z0-9_-]{1,47}$")

// Only explicit projections can cross this boundary. No free-form customer notes.
const overviewSQL = `WITH days AS (
 SELECT (now() AT TIME ZONE 'UTC')::date-i AS day FROM generate_series(0,6) i
), counts AS (
 SELECT (created_at AT TIME ZONE 'UTC')::date AS day,count(*) AS n FROM users
 WHERE created_at >= now()-interval '7 days' GROUP BY 1
)
SELECT json_build_object(
 'accounts',(SELECT count(*) FROM users WHERE status <> 'deleted'),
 'blocked',(SELECT count(*) FROM users WHERE status='blocked'),
 'seen',(SELECT count(DISTINCT user_id) FROM devices WHERE last_seen_at>=now()-interval '24 hours'),
 'tickets',(SELECT count(*) FROM support_tickets WHERE state<>'resolved'),
 'pending',(SELECT count(*) FROM deletion_requests WHERE status<>'completed'),
 'days',(SELECT json_agg(json_build_object('day',days.day,'count',coalesce(n,0)) ORDER BY days.day) FROM days LEFT JOIN counts USING(day)))`

const healthSQL = `SELECT json_build_object('at',clock_timestamp(),
 'failed',(SELECT count(*) FROM deletion_requests WHERE status='failed'),
 'overdue',(SELECT count(*) FROM deletion_requests WHERE status<>'completed' AND due_at<now()),
 'denied',(SELECT count(*) FROM admin_audit WHERE outcome='denied' AND created_at>now()-interval '24 hours'),
 'sessions',(SELECT count(*) FROM admin_sessions WHERE expires_at>now()))`

const lookupSQL = `SELECT json_build_object('id',u.id,'status',u.status,'verified',u.email_verified,
 'version',d.app_version,'seen',d.last_seen_at,'created',u.created_at,
 'sessions',(SELECT count(*) FROM user_sessions WHERE user_id=u.id AND revoked_at IS NULL AND expires_at>now()))
 FROM users u LEFT JOIN LATERAL (SELECT app_version,last_seen_at FROM devices WHERE user_id=u.id ORDER BY last_seen_at DESC LIMIT 1) d ON true
 WHERE u.id=$1 AND u.status<>'deleted'`

func result(ctx context.Context, tx pgx.Tx, sql string, args ...any) (any, error) {
	var data json.RawMessage
	err := tx.QueryRow(ctx, sql, args...).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, httpapi.ErrAdminMissing
	}
	return data, err
}

func operate(ctx context.Context, tx pgx.Tx, actor uuid.UUID, action string, c command) (any, *uuid.UUID, error) {
	read := func(sql string, args ...any) (any, *uuid.UUID, error) {
		data, err := result(ctx, tx, sql, args...)
		return data, nil, err
	}
	switch action {
	case "directory":
		data, err := listAccounts(ctx, tx, c.directory)
		return data, nil, err
	case "overview":
		return read(overviewSQL)
	case "health":
		return read(healthSQL)
	case "tickets":
		return read(`SELECT coalesce(json_agg(t),'[]') FROM (
 SELECT id,user_id AS "userId",category,state,owner_id=$1 AS mine,updated_at AS at
 FROM support_tickets ORDER BY state='resolved',updated_at DESC,id LIMIT 51 OFFSET $2) t`, actor, c.offset)
	case "requests":
		return read(`SELECT coalesce(json_agg(t),'[]') FROM (
 SELECT id,status,requested_at AS at,due_at AS due,completed_at AS completed
 FROM deletion_requests ORDER BY status='completed',due_at,id LIMIT 51 OFFSET $1) t`, c.offset)
	case "content", "flags":
		return read(`SELECT coalesce(json_agg(t),'[]') FROM (
 SELECT id,kind,name,locale,body,published,revision FROM admin_content WHERE (kind='flag')=$1 ORDER BY name,locale) t`, action == "flags")
	case "save", "rollout":
		return save(ctx, tx, action, c)
	}
	id, err := uuid.Parse(c.ID)
	if action == "lookup" && err != nil && httpapi.EmailFormat(c.ID) {
		err = tx.QueryRow(ctx, "SELECT id FROM users WHERE email=$1 AND status<>'deleted'", strings.ToLower(c.ID)).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil, httpapi.ErrAdminMissing
		}
		if err != nil {
			return nil, nil, err
		}
	}
	if err != nil || id == uuid.Nil {
		return nil, nil, httpapi.ErrAdminInput
	}
	if action == "lookup" {
		data, err := result(ctx, tx, lookupSQL, id)
		return data, &id, err
	}
	if c.Confirm != action {
		return nil, &id, httpapi.ErrAdminInput
	}
	var sql string
	args := []any{id}
	switch action {
	case "block", "unblock", "force-logout":
		return changeAccount(ctx, tx, id, action)
	case "retry":
		sql = `UPDATE deletion_requests r SET status='queued',failure_reason=NULL WHERE id=$1 AND status='failed'
 AND (user_id IS NULL OR EXISTS(SELECT 1 FROM users u WHERE u.id=r.user_id AND u.status='deleted' AND u.deleted_at IS NOT NULL AND u.email IS NULL)) RETURNING id`
	case "open":
		if !slices.Contains([]string{"access", "subscription", "backup", "privacy", "feedback"}, c.Kind) {
			return nil, &id, httpapi.ErrAdminInput
		}
		sql = `INSERT INTO support_tickets(user_id,category) SELECT id,$2 FROM users WHERE id=$1 AND status<>'deleted' ON CONFLICT DO NOTHING RETURNING id`
		args = append(args, c.Kind)
	case "claim", "resolve":
		sql = `UPDATE support_tickets SET state='assigned',owner_id=$2,updated_at=now() WHERE id=$1 AND state='open' RETURNING id`
		if action == "resolve" {
			sql = `UPDATE support_tickets SET state='resolved',updated_at=now() WHERE id=$1 AND state='assigned' AND owner_id=$2 RETURNING id`
		}
		args = append(args, actor)
	case "publish", "withdraw":
		sql = `UPDATE admin_content SET published=CASE WHEN $3 THEN body ELSE NULL END, revision=revision+1,updated_at=now()
 WHERE id=$1 AND revision=$2 AND kind<>'flag' RETURNING id`
		args = append(args, c.Revision, action == "publish")
	default:
		return nil, nil, httpapi.ErrAdminInput
	}
	return change(ctx, tx, &id, sql, args...)
}

func changeAccount(ctx context.Context, tx pgx.Tx, id uuid.UUID, action string) (any, *uuid.UUID, error) {
	var status string
	err := tx.QueryRow(ctx, "SELECT status FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE", id).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, &id, httpapi.ErrAdminMissing
	}
	if err != nil {
		return nil, &id, err
	}
	if action == "block" && status != "active" || action == "unblock" && status != "blocked" {
		return nil, &id, httpapi.ErrAdminConflict
	}
	if action != "force-logout" {
		_, err = tx.Exec(ctx, `UPDATE users SET status=CASE WHEN $2 THEN 'blocked' ELSE 'active' END,
 blocked_at=CASE WHEN $2 THEN now() END,blocked_reason=CASE WHEN $2 THEN 'admin' END,updated_at=now() WHERE id=$1`, id, action == "block")
		if err != nil {
			return nil, &id, err
		}
	}
	if action != "unblock" {
		_, err = tx.Exec(ctx, `UPDATE user_sessions SET revoked_at=now(),revoked_reason='force_logout' WHERE user_id=$1 AND revoked_at IS NULL`, id)
		if err != nil {
			return nil, &id, err
		}
	}
	data, err := result(ctx, tx, lookupSQL, id)
	return data, &id, err
}

func change(ctx context.Context, tx pgx.Tx, target *uuid.UUID, sql string, args ...any) (any, *uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, sql, args...).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, target, httpapi.ErrAdminConflict
	}
	return map[string]uuid.UUID{"id": id}, &id, err
}

func save(ctx context.Context, tx pgx.Tx, action string, c command) (any, *uuid.UUID, error) {
	c.Body = strings.TrimSpace(c.Body)
	if !keyName.MatchString(c.Name) || c.Body == "" || (c.Locale != "en" && c.Locale != "ml") {
		return nil, nil, httpapi.ErrAdminInput
	}
	if action == "rollout" {
		n, err := strconv.Atoi(c.Body)
		if c.Kind != "flag" || c.Locale != "en" || c.Confirm != action || err != nil || n < 0 || n > 100 || strconv.Itoa(n) != c.Body {
			return nil, nil, httpapi.ErrAdminInput
		}
	} else if !slices.Contains([]string{"announcement", "template", "parser", "preset", "assistant"}, c.Kind) {
		return nil, nil, httpapi.ErrAdminInput
	}
	if c.ID == "" && c.Revision == 0 {
		return change(ctx, tx, nil, `INSERT INTO admin_content(kind,name,locale,body,published)
 VALUES($1,$2,$3,$4,CASE WHEN $1='flag' THEN $4 END) ON CONFLICT DO NOTHING RETURNING id`, c.Kind, c.Name, c.Locale, c.Body)
	}
	id, err := uuid.Parse(c.ID)
	if err != nil {
		return nil, nil, httpapi.ErrAdminInput
	}
	return change(ctx, tx, &id, `UPDATE admin_content SET body=$1,published=CASE WHEN kind='flag' THEN $1 ELSE published END,
 revision=revision+1,updated_at=now() WHERE id=$2 AND revision=$3 AND name=$4 AND kind=$5 AND locale=$6 RETURNING id`, c.Body, id, c.Revision, c.Name, c.Kind, c.Locale)
}

// Updates exposes only published app configuration. Never send private prompts or drafts.
func (m *Module) Updates(w http.ResponseWriter, r *http.Request) {
	var data json.RawMessage
	err := m.db.QueryRow(r.Context(), `SELECT coalesce(json_agg(t),'[]') FROM (
 SELECT kind,name,locale,published AS value,revision FROM admin_content
 WHERE published IS NOT NULL AND kind IN ('announcement','preset','parser','flag') ORDER BY kind,name,locale) t`).Scan(&data)
	if err != nil {
		httpapi.WriteError(w, r, httpapi.ErrAdminUnavailable)
		return
	}
	httpapi.WriteJSON(w, r, http.StatusOK, data)
}
