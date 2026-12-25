package main

import (
	"crypto/ecdsa"
	"encoding/base64"
	"fmt"
	"net/url"
	"strings"

	"github.com/sideshow/apns2/token"
)

const (
	defaultPort    = "8090"
	defaultDataDir = "/data"
	defaultTopic   = "care.firstline"

	senderAPNS   = "apns"
	senderGorush = "gorush"

	modeRegistry = "registry"
	modeStatic   = "static"

	// Static keys are typed by hand into env; refuse ones short enough to guess.
	minStaticKeyLen = 16
)

// staticInstall is one entry of GATEWAY_INSTALL_KEYS. Only the hash is kept.
type staticInstall struct {
	name    string
	keyHash string
}

// Config is everything read from the environment at start.
type Config struct {
	Port string

	// Apple key. appleKeyProblem says why it is missing (empty when loaded).
	APNSKey         *ecdsa.PrivateKey
	APNSKeyID       string
	APNSTeamID      string
	appleKeyProblem string

	Topics []string

	// Static mode when StaticInstalls is not empty.
	StaticInstalls []staticInstall
	DataDir        string

	RegistrationOpen bool
	Sender           string
	GorushURL        string
	GorushSandboxURL string

	// Tests only.
	AllowPrivateAddresses bool
	TestAPNSURL           string

	// Raw values the log writer must never print.
	rawSecrets []string
}

func (c Config) Mode() string {
	if len(c.StaticInstalls) > 0 {
		return modeStatic
	}
	return modeRegistry
}

// AppleReady says whether /v1/push can send. With the Gorush sender the Apple
// key lives in the Gorush containers, so a Gorush address is what counts.
func (c Config) AppleReady() bool {
	if c.Sender == senderGorush {
		return c.GorushURL != ""
	}
	return c.APNSKey != nil
}

func (c Config) secrets() []string { return c.rawSecrets }

func loadConfig(getenv func(string) string) (Config, error) {
	cfg := Config{
		Port:             strings.TrimSpace(getenv("PORT")),
		DataDir:          strings.TrimSpace(getenv("GATEWAY_DATA_DIR")),
		RegistrationOpen: true,
		Sender:           senderAPNS,
	}
	if cfg.Port == "" {
		cfg.Port = defaultPort
	}
	if cfg.DataDir == "" {
		cfg.DataDir = defaultDataDir
	}

	cfg.Topics = parseTopics(getenv("APNS_TOPICS"))

	switch v := strings.ToLower(strings.TrimSpace(getenv("GATEWAY_REGISTRATION"))); v {
	case "", "open":
	case "closed":
		cfg.RegistrationOpen = false
	default:
		return cfg, fmt.Errorf("GATEWAY_REGISTRATION must be open or closed, got %q", v)
	}

	switch v := strings.ToLower(strings.TrimSpace(getenv("GATEWAY_SENDER"))); v {
	case "", senderAPNS:
	case senderGorush:
		cfg.Sender = senderGorush
	default:
		return cfg, fmt.Errorf("GATEWAY_SENDER must be apns or gorush, got %q", v)
	}
	cfg.GorushURL = strings.TrimRight(strings.TrimSpace(getenv("GORUSH_URL")), "/")
	cfg.GorushSandboxURL = strings.TrimRight(strings.TrimSpace(getenv("GORUSH_SANDBOX_URL")), "/")

	cfg.AllowPrivateAddresses = strings.EqualFold(strings.TrimSpace(getenv("GATEWAY_ALLOW_PRIVATE_ADDRESSES")), "true")

	if raw := strings.TrimSpace(getenv("GATEWAY_TEST_APNS_URL")); raw != "" {
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "http" || u.Host == "" {
			return cfg, fmt.Errorf("GATEWAY_TEST_APNS_URL must be a plain http:// address (tests only)")
		}
		cfg.TestAPNSURL = strings.TrimRight(raw, "/")
	}

	static, err := parseStaticKeys(getenv("GATEWAY_INSTALL_KEYS"))
	if err != nil {
		return cfg, err
	}
	cfg.StaticInstalls = static
	for _, entry := range strings.Split(getenv("GATEWAY_INSTALL_KEYS"), ",") {
		if _, key, ok := strings.Cut(strings.TrimSpace(entry), ":"); ok && key != "" {
			cfg.rawSecrets = append(cfg.rawSecrets, key)
		}
	}

	keyB64 := getenv("APNS_KEY_BASE64")
	if keyB64 != "" {
		cfg.rawSecrets = append(cfg.rawSecrets, keyB64)
	}
	cfg.APNSKeyID = strings.TrimSpace(getenv("APNS_KEY_ID"))
	cfg.APNSTeamID = strings.TrimSpace(getenv("APNS_TEAM_ID"))
	cfg.APNSKey, cfg.appleKeyProblem = loadAppleKey(keyB64, cfg.APNSKeyID, cfg.APNSTeamID)

	return cfg, nil
}

func parseTopics(raw string) []string {
	var topics []string
	seen := map[string]bool{}
	for _, t := range strings.Split(raw, ",") {
		t = strings.TrimSpace(t)
		if t != "" && !seen[t] {
			seen[t] = true
			topics = append(topics, t)
		}
	}
	if len(topics) == 0 {
		return []string{defaultTopic}
	}
	return topics
}

// parseStaticKeys reads `name:key,name2:key2`. Errors never quote a key.
func parseStaticKeys(raw string) ([]staticInstall, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	var out []staticInstall
	names := map[string]bool{}
	hashes := map[string]bool{}
	for i, entry := range strings.Split(raw, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		name, key, ok := strings.Cut(entry, ":")
		name = strings.TrimSpace(name)
		key = strings.TrimSpace(key)
		if !ok || name == "" || key == "" {
			return nil, fmt.Errorf("GATEWAY_INSTALL_KEYS entry %d is not name:key", i+1)
		}
		if !validInstallName(name) {
			return nil, fmt.Errorf("GATEWAY_INSTALL_KEYS entry %d: name may use a-z, 0-9, '-', '_', '.'", i+1)
		}
		if len(key) < minStaticKeyLen {
			return nil, fmt.Errorf("GATEWAY_INSTALL_KEYS entry %q: key is shorter than %d characters", name, minStaticKeyLen)
		}
		h := hashKey(key)
		if names[name] {
			return nil, fmt.Errorf("GATEWAY_INSTALL_KEYS: name %q appears twice", name)
		}
		if hashes[h] {
			return nil, fmt.Errorf("GATEWAY_INSTALL_KEYS: entry %q reuses another entry's key", name)
		}
		names[name] = true
		hashes[h] = true
		out = append(out, staticInstall{name: name, keyHash: h})
	}
	return out, nil
}

func validInstallName(name string) bool {
	if len(name) == 0 || len(name) > 64 {
		return false
	}
	for _, r := range name {
		ok := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.'
		if !ok {
			return false
		}
	}
	return true
}

// loadAppleKey returns the key, or nil and a short reason. Missing Apple
// settings are not fatal: the gateway runs and /v1/push answers 503.
func loadAppleKey(keyB64, keyID, teamID string) (*ecdsa.PrivateKey, string) {
	if keyB64 == "" || keyID == "" || teamID == "" {
		return nil, "APNS_KEY_BASE64, APNS_KEY_ID and APNS_TEAM_ID are not all set"
	}
	compact := strings.Join(strings.Fields(keyB64), "")
	raw, err := base64.StdEncoding.DecodeString(compact)
	if err != nil {
		raw, err = base64.RawStdEncoding.DecodeString(compact)
	}
	if err != nil {
		return nil, "APNS_KEY_BASE64 is not valid base64"
	}
	key, err := token.AuthKeyFromBytes(raw)
	if err != nil {
		return nil, "APNS_KEY_BASE64 is not a .p8 key (" + err.Error() + ")"
	}
	return key, ""
}
