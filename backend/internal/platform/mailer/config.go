package mailer

import (
	"os"
	"regexp"
	"strings"
	"time"

	"payplan/backend/internal/config"
)

var resendKey = regexp.MustCompile(`^re_[A-Za-z0-9_-]{20,128}$`)
var agentKey = regexp.MustCompile(`^[!-~]+$`)

func validKey(key string) bool {
	if !resendKey.MatchString(key) {
		return false
	}
	return plausibleSecret(key[3:])
}

func plausibleSecret(key string) bool {
	for _, sentinel := range []string{"placeholder", "changeme", "replace_me", "your_api_key"} {
		if strings.Contains(strings.ToLower(key), sentinel) {
			return false
		}
	}
	return len(key) > 0 && strings.Count(key, key[:1]) != len(key)
}

// Load validates both providers. Only the offline Zoho adapter may be attached
// to the server during the residency hold. Resend remains validation-only.
func Load(env config.Environment) (*Service, error) {
	s, err := load(env, os.Getenv)
	if err != nil || s == nil {
		return nil, err
	}
	if _, ok := s.provider.(*zoho); !ok || env == config.EnvProduction {
		return nil, nil
	}
	return s, nil
}

func load(env config.Environment, get func(string) string) (*Service, error) {
	provider := get("PAYPLAN_EMAIL_PROVIDER")
	local := env == config.EnvDevelopment || env == config.EnvTesting
	if local && provider == "" {
		return nil, nil
	}
	if !local && env != config.EnvProduction {
		return nil, ErrConfiguration
	}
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
	// Dashboard privacy settings require independent operator verification.
	if get("PAYPLAN_EMAIL_TRACKING_DISABLED") != "true" || name != "PayPlan" || !validAddress(address) ||
		!strings.HasSuffix(address, "@"+domain) {
		return nil, ErrConfiguration
	}
	if env == config.EnvProduction {
		if domain != "auth.payplan.in" || origin != "https://payplan.in" {
			return nil, ErrConfiguration
		}
	} else if domain != "auth-staging.payplan.in" || origin != "https://staging.payplan.in" {
		return nil, ErrConfiguration
	}
	switch provider {
	case "zoho":
		key := get("PAYPLAN_ZOHO_API_KEY")
		endpoint := get("PAYPLAN_ZOHO_API_URL")
		if !local || get("PAYPLAN_RESEND_API_KEY") != "" || get("PAYPLAN_ZOHO_DC") != "IN" ||
			(endpoint != "" && endpoint != zohoURL) || get("PAYPLAN_ZOHO_CONTENT_RETENTION_DISABLED") != "true" ||
			len(key) < 20 || len(key) > 1024 || !agentKey.MatchString(key) || strings.HasPrefix(key, "re_") || !plausibleSecret(key) {
			return nil, ErrConfiguration
		}
		return New(newZoho(key, name, address, timeout), origin)
	case "resend":
		key := get("PAYPLAN_RESEND_API_KEY")
		if validKey(key) && get("PAYPLAN_ZOHO_API_KEY") == "" {
			return New(newResend(key, name+" <"+address+">", timeout), origin)
		}
	}
	return nil, ErrConfiguration
}
