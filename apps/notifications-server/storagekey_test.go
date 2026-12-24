package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"notifications-server/filecrypto"
)

// Values are made when the test runs.
func randomSetting(t *testing.T) string {
	t.Helper()
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(b)
}

func TestStorageKeyFromSettingOrFile(t *testing.T) {
	t.Setenv("FIRSTLINE_SERVICE_KEY", "secret")
	t.Setenv("API_BASE_URL", "http://web:3000")

	t.Setenv("FIRSTLINE_STORAGE_KEY", "")
	t.Setenv("FIRSTLINE_STORAGE_KEY_FILE", "")
	cfg, err := LoadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.FileKey != nil || storageKeyState(cfg) != componentNotConfigured {
		t.Error("without a key the server must say the key is not configured")
	}

	setting := randomSetting(t)
	t.Setenv("FIRSTLINE_STORAGE_KEY", setting)
	cfg, _ = LoadConfig()
	if cfg.FileKey == nil || storageKeyState(cfg) != componentOK {
		t.Fatalf("key from the setting not loaded: %s", cfg.FileKeyProblem)
	}
	fromSetting := cfg.FileKey

	file := filepath.Join(t.TempDir(), "key")
	if err := os.WriteFile(file, []byte(setting+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("FIRSTLINE_STORAGE_KEY", "")
	t.Setenv("FIRSTLINE_STORAGE_KEY_FILE", file)
	cfg, _ = LoadConfig()
	if cfg.FileKey == nil || !bytes.Equal(cfg.FileKey.Key, fromSetting.Key) {
		t.Fatalf("key from the file differs: %s", cfg.FileKeyProblem)
	}

	t.Setenv("FIRSTLINE_STORAGE_KEY", setting)
	cfg, _ = LoadConfig()
	if cfg.FileKey != nil || storageKeyState(cfg) != componentDown {
		t.Error("both settings at once must be refused, not guessed")
	}

	t.Setenv("FIRSTLINE_STORAGE_KEY_FILE", "")
	t.Setenv("FIRSTLINE_STORAGE_KEY", "too-short")
	cfg, _ = LoadConfig()
	if cfg.FileKey != nil || !strings.Contains(cfg.FileKeyProblem, "too short") {
		t.Errorf("a short key must be refused, got %q", cfg.FileKeyProblem)
	}
}

func TestUploadWithoutKeyStoresNothing(t *testing.T) {
	sc := &StorageClient{config: &Config{FileKeyProblem: "no FIRSTLINE_STORAGE_KEY"}}
	err := sc.UploadFile(context.Background(), "prod/images/1/a.jpg", bytes.NewReader([]byte("x")), "image/jpeg")
	if !errors.Is(err, ErrNoFileKey) {
		t.Fatalf("UploadFile without a key = %v, want ErrNoFileKey", err)
	}
}

func TestNotStoredNoticeNamesWhatToDo(t *testing.T) {
	text := notStoredText("Photo", "my knee")
	for _, want := range []string{"Photo not saved", "storage key", "Server setup", "send it again", "my knee"} {
		if !strings.Contains(text, want) {
			t.Errorf("notice %q lacks %q", text, want)
		}
	}
}

func TestStorageKeyNeverMakesTheServerUnhealthy(t *testing.T) {
	components := map[string]string{"database": componentOK, storageKeyComponent: componentDown}
	if healthStatus(components) != "healthy" {
		t.Error("a missing or bad storage key is shown, not a reason to restart the server")
	}
}

func TestFingerprintMatchesTheKeyID(t *testing.T) {
	k, err := filecrypto.KeyFromSetting(randomSetting(t))
	if err != nil {
		t.Fatal(err)
	}
	if strings.ReplaceAll(filecrypto.Fingerprint(k), " ", "") != hex.EncodeToString(k.ID) {
		t.Error("the fingerprint is the key id")
	}
}
