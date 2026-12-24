package main

import (
	"fmt"
	"os"
	"strconv"
	"strings"

	"notifications-server/filecrypto"
)

type Config struct {
	// Patient Telegram bot. Optional: without it the server still sends push.
	TelegramToken string
	// Bot API base URL. Optional, defaults to https://api.telegram.org. Set it
	// to use a self-hosted Bot API server or a proxy where Telegram is blocked.
	TelegramAPIURL string
	// Staff bot: a second, separate bot for staff notices. Optional.
	StaffBotToken     string
	StaffBotPerSecond int
	ServiceKey        string
	APIBaseURL        string
	PublicURL         string
	Port              string
	StorageEndpoint   string
	StorageRegion     string
	StorageBucket     string
	StorageKey        string
	StorageSecret     string
	Environment       string
	GorushURL         string
	GorushSandboxURL  string
	DatabaseURL       string
	// FileKey seals the files this server stores (FIRSTLINE_STORAGE_KEY or the file
	// FIRSTLINE_STORAGE_KEY_FILE names). Nil when neither is set or the value can't be
	// a key; FileKeyProblem then says why, and Telegram media is not stored.
	FileKey        *filecrypto.Key
	FileKeyProblem string
}

// loadFileKey reads the storage key the way the web app does
// (apps/web/lib/storage/storageKey.ts).
func loadFileKey(cfg *Config) {
	setting := strings.TrimSpace(os.Getenv("FIRSTLINE_STORAGE_KEY"))
	file := strings.TrimSpace(os.Getenv("FIRSTLINE_STORAGE_KEY_FILE"))
	switch {
	case setting != "" && file != "":
		cfg.FileKeyProblem = "both FIRSTLINE_STORAGE_KEY and FIRSTLINE_STORAGE_KEY_FILE are set: keep one"
		return
	case setting == "" && file == "":
		cfg.FileKeyProblem = "no FIRSTLINE_STORAGE_KEY"
		return
	}
	value := setting
	if file != "" {
		b, err := os.ReadFile(file)
		if err != nil {
			cfg.FileKeyProblem = "the file FIRSTLINE_STORAGE_KEY_FILE names can't be read"
			return
		}
		value = string(b)
	}
	key, err := filecrypto.KeyFromSetting(value)
	if err != nil {
		cfg.FileKeyProblem = err.Error()
		return
	}
	cfg.FileKey = key
}

func LoadConfig() (*Config, error) {
	cfg := &Config{
		TelegramToken:   os.Getenv("TELEGRAM_BOT_TOKEN"),
		TelegramAPIURL:  strings.TrimRight(os.Getenv("TELEGRAM_BOT_API_URL"), "/"),
		StaffBotToken:   os.Getenv("STAFF_BOT_TOKEN"),
		ServiceKey:      os.Getenv("FIRSTLINE_SERVICE_KEY"),
		APIBaseURL:      os.Getenv("API_BASE_URL"),
		PublicURL:       os.Getenv("PUBLIC_URL"),
		Port:            os.Getenv("NOTIFICATIONS_PORT"),
		StorageEndpoint: os.Getenv("OBJECT_STORAGE_ENDPOINT"),
		StorageRegion:   os.Getenv("OBJECT_STORAGE_REGION"),
		StorageBucket:   os.Getenv("OBJECT_STORAGE_BUCKET"),
		StorageKey:      os.Getenv("OBJECT_STORAGE_KEY"),
		StorageSecret:   os.Getenv("OBJECT_STORAGE_SECRET"),
		Environment:     os.Getenv("NODE_ENV"),
		GorushURL:       os.Getenv("GORUSH_URL"),
		// Second Gorush bound to the APNs sandbox gateway. Optional: unset
		// means dev-registered tokens fall back to the production instance,
		// which is the pre-split behaviour.
		GorushSandboxURL: os.Getenv("GORUSH_SANDBOX_URL"),
		DatabaseURL:      os.Getenv("DATABASE_URL"),
	}

	// Set defaults
	if cfg.Environment == "" {
		cfg.Environment = "development"
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}
	if cfg.StorageRegion == "" {
		cfg.StorageRegion = "us-east-1"
	}
	if n, err := strconv.Atoi(os.Getenv("STAFF_BOT_MAX_PER_SECOND")); err == nil && n > 0 && n <= 30 {
		cfg.StaffBotPerSecond = n
	}
	if cfg.GorushURL == "" {
		cfg.GorushURL = "http://gorush:8088"
	}
	loadFileKey(cfg)

	// Validate required fields. TELEGRAM_BOT_TOKEN is not one of them: each
	// part of this server (patient bot, push) is optional on its own.
	if cfg.StaffBotToken != "" && cfg.StaffBotToken == cfg.TelegramToken {
		return nil, fmt.Errorf("STAFF_BOT_TOKEN must be a different bot from TELEGRAM_BOT_TOKEN")
	}
	if cfg.ServiceKey == "" {
		return nil, fmt.Errorf("FIRSTLINE_SERVICE_KEY is required")
	}
	if cfg.APIBaseURL == "" {
		return nil, fmt.Errorf("API_BASE_URL is required")
	}

	return cfg, nil
}
