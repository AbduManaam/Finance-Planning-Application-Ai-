package httpapi

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// Never copy an untrusted correlation header into responses or logs. Keep
// Chi's context key so handlers can use middleware.GetReqID.
func requestLog(log *slog.Logger) func(http.Handler) http.Handler {
	if log == nil {
		log = slog.Default()
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			id := "req_" + rand.Text()
			r.Header.Set("X-Request-ID", id)
			w.Header().Set("X-Request-ID", id)
			r = r.WithContext(context.WithValue(r.Context(), middleware.RequestIDKey, id))
			out := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			defer func() {
				// Chi's stock recoverer prints the panic value and stack to stderr.
				// Never format panic values, even at debug level.
				panicked := recover() != nil
				committed := out.Status() != 0
				if panicked && !committed {
					WriteError(out, r, errInternal)
				}
				status := out.Status()
				if status == 0 {
					status = http.StatusOK
				}
				level := slog.LevelInfo
				if panicked || status >= 500 {
					level = slog.LevelError
				}
				method := r.Method
				switch method {
				case "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS":
				default:
					method = "OTHER"
				}
				log.Log(r.Context(), level, "http request", "request_id", id, "method", method,
					"route", chi.RouteContext(r.Context()).RoutePattern(), "status", status,
					"duration_ms", time.Since(start).Milliseconds(), "panic", panicked)
				if panicked && committed {
					// Abandon a partial response without logging the original panic.
					panic(http.ErrAbortHandler)
				}
			}()
			next.ServeHTTP(out, r)
		})
	}
}

func limitBody(maxBytes int64) func(http.Handler) http.Handler {
	if maxBytes <= 0 {
		maxBytes = 1 << 20
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.ContentLength > maxBytes {
				WriteError(w, r, errTooLarge)
				return
			}
			if r.Body != nil && r.Body != http.NoBody {
				r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
				// Unknown-length requests need checking before a handler can
				// perform side effects or return success without reading to EOF.
				if r.ContentLength <= 0 {
					data, err := io.ReadAll(r.Body)
					_ = r.Body.Close()
					if err != nil {
						var tooLarge *http.MaxBytesError
						if errors.As(err, &tooLarge) {
							WriteError(w, r, errTooLarge)
						} else {
							WriteError(w, r, errInvalidRequest)
						}
						return
					}
					r.Body = io.NopCloser(bytes.NewReader(data))
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
