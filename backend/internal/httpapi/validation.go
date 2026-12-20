package httpapi

import (
	"net/mail"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

type fieldError struct {
	Field  string `json:"field"`
	Reason string `json:"reason"`
}

// Validator collects failures in schema order. Always supply static schema
// field names, never keys or values taken from the request.
type Validator struct {
	details []fieldError
}

// Required distinguishes missing fields from explicit zero or false values.
func (v *Validator) Required(field string, present bool) {
	if !present {
		v.details = append(v.details, fieldError{field, "required"})
	}
}

// StringRule uses Unicode code points for length, as in JSON Schema.
// Zero bounds disable the corresponding check. Values are never trimmed.
type StringRule struct {
	Required bool
	Min, Max int
	Format   func(string) bool
	OneOf    []string
}

// String reports at most one failure per field.
func (v *Validator) String(field string, value *string, rule StringRule) {
	if value == nil {
		v.Required(field, !rule.Required)
		return
	}
	n := utf8.RuneCountInString(*value)
	var reason string
	switch {
	case n < rule.Min:
		reason = "min_length_" + strconv.Itoa(rule.Min)
	case rule.Max > 0 && n > rule.Max:
		reason = "max_length_" + strconv.Itoa(rule.Max)
	case rule.Format != nil && !rule.Format(*value):
		reason = "invalid_format"
	case len(rule.OneOf) > 0 && !slices.Contains(rule.OneOf, *value):
		reason = "invalid_choice"
	default:
		return
	}
	v.details = append(v.details, fieldError{field, reason})
}

// EmailFormat checks a single bare address. Account-specific normalisation
// belongs to the caller.
func EmailFormat(s string) bool {
	a, err := mail.ParseAddress(s)
	if err != nil || a.Name != "" || a.Address != s {
		return false
	}
	return strings.Contains(s[strings.LastIndexByte(s, '@')+1:], ".")
}

var uuidV4 = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

// UUIDv4Format checks the canonical form, version and variant.
func UUIDv4Format(s string) bool { return uuidV4.MatchString(s) }
