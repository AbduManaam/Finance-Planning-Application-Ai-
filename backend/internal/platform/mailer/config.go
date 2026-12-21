package mailer

import (
	"os"
	"regexp"
	"strings"
	"time"

	"payplan/backend/internal/config"
)

var resendKey = regexp.MustCompile(`^re_[A-Za-z0-9_-]{20,128}$`)

func validKey(key string) bool {
	if !resendKey.MatchString(key) {
		return false
	}
	for _, sentinel := range []string{"placeholder", "changeme", "replace_me", "your_api_key"} {
		if strings.Contains(strings.ToLower(key), sentinel) {
			return false
		}
	}
	return strings.Count(key[3:], key[3:4]) != len(key)-3
}

// Load validates the API server's mail configuration without sending a probe.
// Development and test servers can omit the provider, leaving delivery unavailable.
func Load(env config.Environment) (*Service, error) {
	return load(env, os.Getenv)
}

func load(env config.Environment, get func(string) string) (*Service, error) {
	provider := get("PAYPLAN_EMAIL_PROVIDER")
	local := env == config.EnvDevelopment || env == config.EnvTesting
	if local && provider == "" {
		return nil, nil
	}
	if provider != "resend" || (!local && env != config.EnvProduction) {
		return nil, ErrConfiguration
	}
	key := get("PAYPLAN_RESEND_API_KEY")
	name := get("PAYPLAN_EMAIL_FROM_NAME")
	address := get("PAYPLAN_EMAIL_FROM_ADDRESS")
	domain := get("PAYPLAN_EMAIL_VERIFIED_DOMAIN")
	origin := get("PAYPLAN_EMAIL_ACTION_ORIGIN")
	timeout := 3 * time.Second
	if raw := get("PAYPLAN_EMAIL_TIMEOUT"); raw != "" {
		var err error
		timeout, err = time.ParseDuration(raw)
		if err != nil || timeout < 250*time.Millisecond || timeout > 5*time.Second {
			return nil, ErrConfiguration
		}
	}
	// Resend tracking applies to the entire sending domain. A restricted
	// sending key cannot inspect or change it. Require an operator attestation.
	if get("PAYPLAN_EMAIL_TRACKING_DISABLED") != "true" || name != "PayPlan" || !validAddress(address) ||
		!strings.HasSuffix(address, "@"+domain) || !validKey(key) {
		return nil, ErrConfiguration
	}
	if env == config.EnvProduction {
		if domain != "auth.payplan.in" || origin != "https://payplan.in" {
			return nil, ErrConfiguration
		}
	} else if domain != "auth-staging.payplan.in" || origin != "https://staging.payplan.in" {
		return nil, ErrConfiguration
	}
	return New(newResend(key, name+" <"+address+">", timeout), origin)
}
