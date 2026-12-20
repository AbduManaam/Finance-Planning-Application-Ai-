package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgconn"
)

// Only server-defined errors may contribute fields to an API response.
type apiError struct {
	status  int
	code    string
	details []fieldError
}

func (e *apiError) Error() string { return e.code }

var (
	errMalformed      = &apiError{status: http.StatusBadRequest, code: "MALFORMED_JSON"}
	errInvalidRequest = &apiError{status: http.StatusBadRequest, code: "INVALID_REQUEST"}
	errClientAddress  = &apiError{status: http.StatusBadRequest, code: "INVALID_CLIENT_ADDRESS"}
	errOrigin         = &apiError{status: http.StatusForbidden, code: "ORIGIN_DENIED"}
	errNotFound       = &apiError{status: http.StatusNotFound, code: "NOT_FOUND"}
	errMethod         = &apiError{status: http.StatusMethodNotAllowed, code: "METHOD_NOT_ALLOWED"}
	errTooLarge       = &apiError{status: http.StatusRequestEntityTooLarge, code: "PAYLOAD_TOO_LARGE"}
	errMediaType      = &apiError{status: http.StatusUnsupportedMediaType, code: "UNSUPPORTED_MEDIA_TYPE"}
	errRateLimited    = &apiError{status: http.StatusTooManyRequests, code: "RATE_LIMITED"}
	errInternal       = &apiError{status: http.StatusInternalServerError, code: "INTERNAL_ERROR"}
	errUnavailable    = &apiError{status: http.StatusServiceUnavailable, code: "SERVICE_UNAVAILABLE"}
)

func publicError(err error) *apiError {
	var known *apiError
	var tooLarge *http.MaxBytesError
	var connect *pgconn.ConnectError
	var pg *pgconn.PgError
	switch {
	case errors.As(err, &known) && known != nil:
		return known
	case errors.As(err, &tooLarge):
		return errTooLarge
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &connect):
		return errUnavailable
	case errors.As(err, &pg) && pg != nil:
		// Connection exceptions, exhausted capacity and server shutdown/startup.
		if strings.HasPrefix(pg.Code, "08") || strings.HasPrefix(pg.Code, "53") ||
			pg.Code == "57P01" || pg.Code == "57P02" || pg.Code == "57P03" {
			return errUnavailable
		}
	}
	// A missing row or unique violation must not disclose account existence.
	return errInternal
}

type errorBody struct {
	Code      string       `json:"code"`
	Message   string       `json:"message"`
	RequestID string       `json:"request_id"`
	Details   []fieldError `json:"details,omitempty"`
}

// WriteError never exposes the underlying error or input values.
func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	e := publicError(err)
	id := middleware.GetReqID(r.Context())
	if id == "" {
		id = "req_" + rand.Text()
	}
	w.Header().Set("X-Request-ID", id)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Del("Content-Length")
	w.WriteHeader(e.status)
	_ = json.NewEncoder(w).Encode(struct {
		Error errorBody `json:"error"`
	}{errorBody{Code: e.code, Message: http.StatusText(e.status), RequestID: id, Details: e.details}})
}
