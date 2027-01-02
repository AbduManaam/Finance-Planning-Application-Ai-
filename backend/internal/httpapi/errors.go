package httpapi

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5/middleware"

	"payplan/backend/internal/platform/password"
	"payplan/backend/internal/platform/postgres"
)

// Only server-defined errors may contribute fields to an API response.
type apiError struct {
	status  int
	code    string
	details []fieldError
}

func (e *apiError) Error() string { return e.code }

var (
	// ErrAdminConflict signals that the target state changed during an operation.
	ErrAdminConflict = &apiError{status: http.StatusConflict, code: "ADMIN_STATE_CHANGED"}
	// ErrAdminInput indicates invalid administrative input.
	ErrAdminInput = &apiError{status: http.StatusUnprocessableEntity, code: "ADMIN_INVALID_INPUT"}
	// ErrAdminMissing indicates that the requested resource was not found.
	ErrAdminMissing = &apiError{status: http.StatusNotFound, code: "ADMIN_NOT_FOUND"}
	// ErrAdminDenied covers both boundary failures and insufficient role.
	ErrAdminDenied = &apiError{status: http.StatusForbidden, code: "ADMIN_DENIED"}
	// ErrAdminUnavailable never exposes storage or key details.
	ErrAdminUnavailable = errUnavailable
	// ErrInvalidAction hides which verification proof or binding failed.
	ErrInvalidAction = &apiError{status: http.StatusBadRequest, code: "INVALID_OR_EXPIRED_TOKEN"}
	// ErrUnchangedPassword requires a replacement before recovering a password account.
	ErrUnchangedPassword = &apiError{status: http.StatusUnprocessableEntity, code: "VALIDATION_ERROR", details: []fieldError{{"new_password", "must_differ"}}}
	// ErrCredentials covers both bad passwords and unknown accounts.
	ErrCredentials = &apiError{status: http.StatusUnauthorized, code: "INVALID_CREDENTIALS"}
	// ErrInvalidGoogleToken also covers missing or spent server challenges.
	ErrInvalidGoogleToken = &apiError{status: http.StatusUnauthorized, code: "INVALID_GOOGLE_TOKEN"}
	// ErrAccountLinkRequired never grants access based on an email match.
	ErrAccountLinkRequired = &apiError{status: http.StatusConflict, code: "ACCOUNT_LINK_REQUIRED"}
	// ErrGoogleAlreadyLinked conceals which side of a link is occupied.
	ErrGoogleAlreadyLinked = &apiError{status: http.StatusConflict, code: "GOOGLE_ALREADY_LINKED"}
	// ErrEmailMismatch requires identical verified addresses for explicit linking.
	ErrEmailMismatch = &apiError{status: http.StatusConflict, code: "EMAIL_MISMATCH"}
	// ErrBlocked denies blocked accounts.
	ErrBlocked = &apiError{status: http.StatusForbidden, code: "ACCOUNT_BLOCKED"}
	// ErrUnverified requires a verified email.
	ErrUnverified = &apiError{status: http.StatusForbidden, code: "EMAIL_NOT_VERIFIED"}
	// ErrRefresh denies unknown or mismatched refresh tokens.
	ErrRefresh = &apiError{status: http.StatusUnauthorized, code: "INVALID_REFRESH_TOKEN"}
	// ErrSessionExpired indicates the family deadline passed.
	ErrSessionExpired = &apiError{status: http.StatusUnauthorized, code: "SESSION_EXPIRED"}
	// ErrSessionRevoked indicates a revoked family.
	ErrSessionRevoked = &apiError{status: http.StatusUnauthorized, code: "SESSION_REVOKED"}
	// ErrSessionNotFound hides whether a session belongs to another account.
	ErrSessionNotFound = &apiError{status: http.StatusNotFound, code: "SESSION_NOT_FOUND"}
	// ErrInvalidSessionID never reflects the submitted path segment.
	ErrInvalidSessionID = &apiError{status: http.StatusUnprocessableEntity, code: "VALIDATION_ERROR", details: []fieldError{{"sessionId", "invalid_format"}}}
	// ErrReuse follows a committed replay revocation.
	ErrReuse = &apiError{status: http.StatusUnauthorized, code: "TOKEN_REUSE_DETECTED"}
	// ErrUnauthorized requests a valid Bearer credential.
	ErrUnauthorized = &apiError{status: http.StatusUnauthorized, code: "UNAUTHORIZED"} //nolint:misspell // OpenAPI wire code.
	// ErrExpired indicates a signed but expired access token.
	ErrExpired = &apiError{status: http.StatusUnauthorized, code: "TOKEN_EXPIRED"}
	// ErrRevoked denies a token with no current grant.
	ErrRevoked = &apiError{status: http.StatusUnauthorized, code: "TOKEN_REVOKED"}
	// ErrBearerRequest rejects ambiguous token transport.
	ErrBearerRequest = errInvalidRequest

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
	switch {
	case errors.As(err, &known) && known != nil:
		return known
	case errors.As(err, &tooLarge):
		return errTooLarge
	case postgres.IsUnavailable(err), errors.Is(err, password.ErrBusy):
		return errUnavailable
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
