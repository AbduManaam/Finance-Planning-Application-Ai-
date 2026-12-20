package httpapi

import (
	"net/http"
	"slices"
	"strings"
)

func cors(origins []string) func(http.Handler) http.Handler {
	methods := []string{"GET", "HEAD", "POST", "PATCH", "DELETE"}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Add("Vary", "Origin")
			values := r.Header.Values("Origin")
			if len(values) == 0 {
				next.ServeHTTP(w, r)
				return
			}
			if len(values) != 1 || !slices.Contains(origins, values[0]) {
				WriteError(w, r, errOrigin)
				return
			}
			if r.Method == http.MethodOptions {
				h.Add("Vary", "Access-Control-Request-Method")
				h.Add("Vary", "Access-Control-Request-Headers")
				requested := r.Header.Values("Access-Control-Request-Method")
				if len(requested) != 1 || !slices.Contains(methods, requested[0]) ||
					!allowedHeaders(r.Header.Values("Access-Control-Request-Headers")) {
					WriteError(w, r, errOrigin)
					return
				}
				h.Set("Access-Control-Allow-Origin", values[0])
				h.Set("Access-Control-Allow-Methods", strings.Join(methods, ", "))
				h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Request-ID")
				w.WriteHeader(http.StatusNoContent)
				return
			}
			if !slices.Contains(methods, r.Method) {
				WriteError(w, r, errOrigin)
				return
			}
			h.Set("Access-Control-Allow-Origin", values[0])
			h.Set("Access-Control-Expose-Headers", "Retry-After, X-Request-ID")
			next.ServeHTTP(w, r)
		})
	}
}

func allowedHeaders(values []string) bool {
	for _, value := range values {
		for _, name := range strings.Split(value, ",") {
			switch strings.ToLower(strings.TrimSpace(name)) {
			case "authorization", "content-type", "x-request-id":
			default:
				return false
			}
		}
	}
	return true
}
