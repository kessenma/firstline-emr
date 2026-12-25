package main

import "testing"

func TestHealthStatus(t *testing.T) {
	cases := []struct {
		name       string
		components map[string]string
		want       string
	}{
		{"all ok", map[string]string{"database": componentOK, "patient_bot": componentOK, "staff_bot": componentOK}, "healthy"},
		{"parts left out on purpose", map[string]string{"database": componentOK, "patient_bot": componentNotConfigured, "staff_bot": componentNotConfigured}, "healthy"},
		{"configured part down", map[string]string{"database": componentDown, "patient_bot": componentOK}, "unhealthy"},
		{"bot configured but not running", map[string]string{"database": componentOK, "patient_bot": componentDown}, "unhealthy"},
	}
	for _, c := range cases {
		if got := healthStatus(c.components); got != c.want {
			t.Errorf("%s: healthStatus = %q, want %q", c.name, got, c.want)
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

func TestLoadConfigPort(t *testing.T) {
	t.Setenv("FIRSTLINE_SERVICE_KEY", "secret")
	t.Setenv("API_BASE_URL", "http://web:3000")
	t.Setenv("TELEGRAM_BOTS_PORT", "")
	cfg, err := LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "8080" {
		t.Errorf("default port = %q, want 8080", cfg.Port)
	}
	t.Setenv("TELEGRAM_BOTS_PORT", "18291")
	if cfg, _ = LoadConfig(); cfg.Port != "18291" {
		t.Errorf("port = %q, want TELEGRAM_BOTS_PORT", cfg.Port)
	}
}

func TestLoadConfigStillRequiresServiceKey(t *testing.T) {
	t.Setenv("FIRSTLINE_SERVICE_KEY", "")
	t.Setenv("API_BASE_URL", "http://web:3000")
	if _, err := LoadConfig(); err == nil {
		t.Error("LoadConfig without FIRSTLINE_SERVICE_KEY: want error")
	}
}
