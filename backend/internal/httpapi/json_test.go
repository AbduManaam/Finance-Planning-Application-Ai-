package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
)

type exampleInput struct {
	Label   *string `json:"label"`
	Enabled *bool   `json:"enabled"`
	Email   *string `json:"email"`
	ID      *string `json:"id"`
	Locale  *string `json:"locale"`
	Meta    *struct {
		Count int `json:"count"`
	} `json:"meta"`
}

func (in exampleInput) Validate(v *Validator) {
	v.String("label", in.Label, StringRule{Required: true, Min: 2, Max: 4})
	v.Required("enabled", in.Enabled != nil)
	v.String("email", in.Email, StringRule{Max: 320, Format: EmailFormat})
	v.String("id", in.ID, StringRule{Format: UUIDv4Format})
	v.String("locale", in.Locale, StringRule{OneOf: []string{"en", "ml", "hi"}})
}

func exampleRouter(log *bytes.Buffer) http.Handler {
	return NewRouter(Dependencies{
		Logger: slog.New(slog.NewJSONHandler(log, nil)), Limiter: allowAll, MaxBodyBytes: 256,
		Identity: testRoutes(func(v chi.Router) {
			v.Post("/example", func(w http.ResponseWriter, r *http.Request) {
				in, err := DecodeJSON[exampleInput](r)
				if err != nil {
					WriteError(w, r, err)
					return
				}
				WriteJSON(w, r, http.StatusCreated, map[string]any{"enabled": *in.Enabled, "label": *in.Label})
			})
		}),
	})
}

const exampleBody = `{"label":"🌱🌱","enabled":false}`

func jsonRequest(body string) *http.Request {
	req := httptest.NewRequest("POST", "/v1/example", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Request-ID", "private-input")
	return req
}

func TestJSONValid(t *testing.T) {
	h := exampleRouter(new(bytes.Buffer))
	body := `{"label":"🌱🌱","enabled":false,"email":"a@example.org","id":"de305d54-75b4-431b-adb2-eb6b9e546014","locale":"ml","meta":{"count":0}}`
	for _, input := range []string{exampleBody, body + " \n\t"} {
		r := jsonRequest(input)
		r.Header.Set("Content-Type", `Application/JSON; Charset="UTF-8"`)
		rec := serve(h, r)
		if rec.Code != 201 || rec.Header().Get("Content-Type") != "application/json" ||
			rec.Body.String() != `{"enabled":false,"label":"🌱🌱"}` {
			t.Fatalf("unexpected response %d %s", rec.Code, rec.Body.String())
		}
	}
}

func TestJSONMalformed(t *testing.T) {
	var log bytes.Buffer
	h := exampleRouter(&log)
	for _, input := range []string{"", "  ", "{", "null", "[]", "42", `"abc"`,
		exampleBody + " {}", exampleBody + " false", exampleBody + "!", `{"label":"ab",}`,
		`{"Label":"ab","enabled":true}`, `{"label":"ab","enabled":true,"private-input":1}`,
		`{"label":"ab","enabled":false,"meta":{"extra":0}}`,
		`{"label":"ab","\u006cabel":"cd","enabled":true}`,
		`{"label":123,"enabled":true}`, `{"label":"ab","enabled":"true"}`,
		`{"label":"ab","enabled":true,"meta":{"count":1.1}}`,
		`{"label":"ab","enabled":true,"meta":{"count":null}}`,
		`{"label":null,"enabled":true}`, `{"label":"ab","enabled":true,"email":null}`,
		`{"label":"a` + "\xff" + `","enabled":false}`, `{"label":"\ud800a","enabled":false}`,
	} {
		rec := serve(h, jsonRequest(input))
		if rec.Code != 400 {
			t.Errorf("expected 400 for %q, got %d", input, rec.Code)
			continue
		}
		checkFailure(t, rec, 400, "MALFORMED_JSON")
		if strings.Contains(rec.Body.String(), "private-input") || strings.Contains(rec.Body.String(), "details") {
			t.Fatal("unexpected error data")
		}
	}
	if strings.Contains(log.String(), "private-input") {
		t.Fatal("private input logged")
	}
}

func TestJSONMediaAndBodyLimit(t *testing.T) {
	h := exampleRouter(new(bytes.Buffer))
	for _, media := range []string{"", "text/plain", "application/problem+json", "application/json; charset=ascii", "application/json; foo=bar", "application/json, text/plain"} {
		r := jsonRequest(exampleBody)
		r.Header.Set("Content-Type", media)
		checkFailure(t, serve(h, r), 415, "UNSUPPORTED_MEDIA_TYPE")
	}
	r := jsonRequest(exampleBody)
	r.Header.Del("Content-Type")
	checkFailure(t, serve(h, r), 400, "MALFORMED_JSON")
	r = jsonRequest(exampleBody)
	r.Header.Add("Content-Type", "application/json")
	checkFailure(t, serve(h, r), 415, "UNSUPPORTED_MEDIA_TYPE")
	r = jsonRequest(exampleBody)
	r.Header.Set("Content-Encoding", "gzip")
	checkFailure(t, serve(h, r), 415, "UNSUPPORTED_MEDIA_TYPE")

	for _, size := range []int64{-1, 257, 1} {
		r = jsonRequest(exampleBody + strings.Repeat(" ", 257-len(exampleBody)))
		r.ContentLength = size
		checkFailure(t, serve(h, r), 413, "PAYLOAD_TOO_LARGE")
	}
	r = jsonRequest(exampleBody + strings.Repeat(" ", 256-len(exampleBody)))
	if serve(h, r).Code != 201 {
		t.Fatal("body at exact cap was rejected")
	}
}

func TestJSONValidation(t *testing.T) {
	var log bytes.Buffer
	h := exampleRouter(&log)
	for _, tc := range []struct {
		body string
		want []fieldError
	}{
		{`{}`, []fieldError{{"label", "required"}, {"enabled", "required"}}},
		{`{"label":"🌱","enabled":true}`, []fieldError{{"label", "min_length_2"}}},
		{`{"label":"private-input","enabled":false,"email":"private-input@localhost","locale":"private-input","id":"de305d54-75b4-131b-adb2-eb6b9e546014"}`,
			[]fieldError{{"label", "max_length_4"}, {"email", "invalid_format"}, {"id", "invalid_format"}, {"locale", "invalid_choice"}}},
		{`{"label":"abcd","enabled":true,"email":"private-input <a@example.org>"}`, []fieldError{{"email", "invalid_format"}}},
	} {
		rec := serve(h, jsonRequest(tc.body))
		checkFailure(t, rec, 422, "VALIDATION_ERROR")
		var data struct {
			Error errorBody `json:"error"`
		}
		if json.Unmarshal(rec.Body.Bytes(), &data) != nil || !slices.Equal(data.Error.Details, tc.want) ||
			strings.Contains(rec.Body.String(), "private-input") || strings.Contains(log.String(), "private-input") {
			t.Fatal("incorrect or unsafe validation details")
		}
	}
}

func TestAPIErrorRouting(t *testing.T) {
	h := exampleRouter(new(bytes.Buffer))
	for _, path := range []string{"/unknown", "/v1/unknown"} {
		checkFailure(t, serve(h, httptest.NewRequest("GET", path, nil)), 404, "NOT_FOUND")
	}
	for path, allow := range map[string]string{"/v1/example": "POST", "/healthz": "GET", "/readyz": "GET"} {
		rec := serve(h, httptest.NewRequest("PUT", path, nil))
		checkFailure(t, rec, 405, "METHOD_NOT_ALLOWED")
		if rec.Header().Get("Allow") != allow {
			t.Errorf("%s Allow = %q", path, rec.Header().Get("Allow"))
		}
	}
}

func TestAPIErrorSerialization(t *testing.T) {
	var log bytes.Buffer
	var cause error
	h := NewRouter(Dependencies{Limiter: allowAll, Logger: slog.New(slog.NewJSONHandler(&log, nil)), Identity: testRoutes(func(v chi.Router) {
		v.Post("/example", func(w http.ResponseWriter, r *http.Request) {
			if cause == nil {
				WriteJSON(w, r, 201, map[string]any{"private-input": make(chan int)})
				return
			}
			WriteError(w, r, fmt.Errorf("private-input: %w", cause))
		})
	})})
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{nil, 500, "INTERNAL_ERROR"},
		{errors.New("private-input"), 500, "INTERNAL_ERROR"},
		{pgx.ErrNoRows, 500, "INTERNAL_ERROR"},
		{password.ErrInvalidHash, 500, "INTERNAL_ERROR"},
		{password.ErrBusy, 503, "SERVICE_UNAVAILABLE"},
		{postgres.ErrUnavailable, 503, "SERVICE_UNAVAILABLE"},
		{&pgconn.PgError{Code: "23505", Detail: "private-input"}, 500, "INTERNAL_ERROR"},
		{&pgconn.PgError{Code: "57P01", Message: "private-input"}, 503, "SERVICE_UNAVAILABLE"},
		{&pgconn.PgError{Code: "08006", Message: "private-input"}, 503, "SERVICE_UNAVAILABLE"},
		{context.DeadlineExceeded, 503, "SERVICE_UNAVAILABLE"},
		{&http.MaxBytesError{Limit: 1}, 413, "PAYLOAD_TOO_LARGE"},
	} {
		cause = tc.err
		rec := serve(h, jsonRequest(exampleBody))
		checkFailure(t, rec, tc.status, tc.code)
		want := fmt.Sprintf(`{"error":{"code":%q,"message":%q,"request_id":%q}}`, tc.code, http.StatusText(tc.status), rec.Header().Get("X-Request-ID"))
		if rec.Header().Get("Content-Type") != "application/json" || strings.TrimSpace(rec.Body.String()) != want ||
			strings.Contains(rec.Body.String()+log.String(), "private-input") {
			t.Fatal("unsafe or unexpected response")
		}
	}
	rec := httptest.NewRecorder()
	WriteJSON(rec, jsonRequest(""), 204, nil)
	if rec.Code != 204 || rec.Body.Len() != 0 {
		t.Fatal("204 must have no body")
	}
}
