package httpapi

import (
	"encoding/json"
	"encoding/json/jsontext"
	jsonv2 "encoding/json/v2"
	"errors"
	"mime"
	"net/http"
	"strings"
)

// The v1 request schemas allow omission of optional fields but not JSON null.
// Delegate all other values to the strict, case-sensitive v2 decoder.
var nonNull = jsonv2.WithUnmarshalers(jsonv2.UnmarshalFromFunc(func(d *jsontext.Decoder, _ any) error {
	kind := d.PeekKind()
	if kind == 'n' || (d.StackDepth() == 0 && kind != '{') {
		return errMalformed
	}
	return errors.ErrUnsupported
}))

// DecodeJSON reads one object behind the router's body limit. Use a value
// struct with explicit JSON tags and pointer fields where presence matters.
// Never return a partially decoded or invalid request to the handler.
func DecodeJSON[T interface{ Validate(*Validator) }](r *http.Request) (T, error) {
	var zero, data T
	types := r.Header.Values("Content-Type")
	if len(types) == 0 {
		return zero, errMalformed
	}
	media, params, err := mime.ParseMediaType(types[0])
	if len(types) != 1 || err != nil || media != "application/json" ||
		(len(params) > 0 && (len(params) != 1 || !strings.EqualFold(params["charset"], "utf-8"))) ||
		len(r.Header.Values("Content-Encoding")) != 0 {
		return zero, errMediaType
	}
	if r.Body == nil {
		return zero, errMalformed
	}
	if err := jsonv2.UnmarshalRead(r.Body, &data, jsonv2.RejectUnknownMembers(true), nonNull); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return zero, errTooLarge
		}
		return zero, errMalformed
	}
	var v Validator
	data.Validate(&v)
	if len(v.details) > 0 {
		return zero, &apiError{status: http.StatusUnprocessableEntity, code: "VALIDATION_ERROR", details: v.details}
	}
	return data, nil
}

// WriteJSON marshals success responses before committing the status, so an
// encoding failure can still return the standard error envelope.
func WriteJSON(w http.ResponseWriter, r *http.Request, status int, value any) {
	if status < 200 || status >= 300 {
		WriteError(w, r, errInternal)
		return
	}
	if status == http.StatusNoContent || status == http.StatusResetContent {
		w.WriteHeader(status)
		return
	}
	body, err := json.Marshal(value)
	if err != nil {
		WriteError(w, r, errInternal)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}
