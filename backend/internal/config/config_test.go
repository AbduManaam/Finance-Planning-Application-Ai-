package config

import (
	"testing"
	"time"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoadDefaults(t *testing.T) {
	cfg, err := load(env(nil))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Addr != ":8080" || cfg.ShutdownTimeout != 10*time.Second {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestLoadOverrides(t *testing.T) {
	cfg, err := load(env(map[string]string{"PAYPLAN_PORT": "9090", "PAYPLAN_SHUTDOWN_TIMEOUT": "3s"}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Addr != ":9090" || cfg.ShutdownTimeout != 3*time.Second {
		t.Fatalf("unexpected config: %+v", cfg)
	}
}

func TestLoadHostBinding(t *testing.T) {
	cases := []struct {
		name string
		env  map[string]string
		want string
	}{
		{name: "empty host keeps wildcard default", env: map[string]string{"PAYPLAN_HOST": ""}, want: ":8080"},
		{name: "localhost host uses default port", env: map[string]string{"PAYPLAN_HOST": "127.0.0.1"}, want: "127.0.0.1:8080"},
		{name: "localhost host preserves custom port", env: map[string]string{"PAYPLAN_HOST": "127.0.0.1", "PAYPLAN_PORT": "9090"}, want: "127.0.0.1:9090"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cfg, err := load(env(tc.env))
			if err != nil {
				t.Fatal(err)
			}
			if cfg.Addr != tc.want {
				t.Fatalf("Addr = %q, want %q", cfg.Addr, tc.want)
			}
		})
	}
}

func TestLoadRejectsBadValues(t *testing.T) {
	for _, m := range []map[string]string{
		{"PAYPLAN_PORT": "abc"},
		{"PAYPLAN_PORT": "70000"},
		{"PAYPLAN_SHUTDOWN_TIMEOUT": "-1s"},
		{"PAYPLAN_SHUTDOWN_TIMEOUT": "soon"},
	} {
		if _, err := load(env(m)); err == nil {
			t.Errorf("load(%v) succeeded, want error", m)
		}
	}
}
