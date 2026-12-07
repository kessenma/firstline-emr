package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthStatus(t *testing.T) {
	cases := []struct {
		name       string
		components map[string]string
		want       string
	}{
		{"all ok", map[string]string{"database": componentOK, "patient_bot": componentOK, "apns": componentOK}, "healthy"},
		{"parts left out on purpose", map[string]string{"database": componentOK, "patient_bot": componentNotConfigured, "apns": componentNotConfigured}, "healthy"},
		{"configured part down", map[string]string{"database": componentDown, "patient_bot": componentOK}, "unhealthy"},
		{"bot configured but not running", map[string]string{"database": componentOK, "patient_bot": componentDown}, "unhealthy"},
	}
	for _, c := range cases {
		if got := healthStatus(c.components); got != c.want {
			t.Errorf("%s: healthStatus = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestRequireServiceKey(t *testing.T) {
	ok := func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }

	cases := []struct {
		name   string
		key    string
		header string
		want   int
	}{
		{"right key", "secret", "Bearer secret", http.StatusOK},
		{"no header", "secret", "", http.StatusUnauthorized},
		{"wrong key", "secret", "Bearer nope", http.StatusUnauthorized},
		{"key without Bearer", "secret", "secret", http.StatusUnauthorized},
		// An unset key must never mean "open".
		{"server has no key", "", "Bearer ", http.StatusUnauthorized},
	}
	for _, c := range cases {
		req := httptest.NewRequest(http.MethodPost, "/api/push/send", nil)
		if c.header != "" {
			req.Header.Set("Authorization", c.header)
		}
		rec := httptest.NewRecorder()
		requireServiceKey(c.key, ok)(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s: status = %d, want %d", c.name, rec.Code, c.want)
		}
	}
}

func TestLoadConfigWithoutPatientBot(t *testing.T) {
	t.Setenv("TELEGRAM_BOT_TOKEN", "")
	t.Setenv("FIRSTLINE_SERVICE_KEY", "secret")
	t.Setenv("API_BASE_URL", "http://web:3000")
	t.Setenv("TELEGRAM_BOT_API_URL", "https://tg-proxy.example.org/")

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig without TELEGRAM_BOT_TOKEN: %v", err)
	}
	if cfg.TelegramAPIURL != "https://tg-proxy.example.org" {
		t.Errorf("TelegramAPIURL = %q, want trailing slash trimmed", cfg.TelegramAPIURL)
	}
	if opts := telegramBotOptions(cfg); len(opts) != 1 {
		t.Errorf("telegramBotOptions = %d options, want 1 (server URL)", len(opts))
	}
}

func TestLoadConfigStillRequiresServiceKey(t *testing.T) {
	t.Setenv("FIRSTLINE_SERVICE_KEY", "")
	t.Setenv("API_BASE_URL", "http://web:3000")
	if _, err := LoadConfig(); err == nil {
		t.Error("LoadConfig without FIRSTLINE_SERVICE_KEY: want error")
	}
}
