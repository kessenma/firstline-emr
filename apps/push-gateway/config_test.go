package main

import (
	"strings"
	"testing"
)

func envOf(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestConfigDefaults(t *testing.T) {
	cfg, err := loadConfig(envOf(nil))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "8090" || cfg.DataDir != "/data" || cfg.Sender != "apns" || !cfg.RegistrationOpen ||
		cfg.Mode() != "registry" || len(cfg.Topics) != 1 || cfg.Topics[0] != "care.firstline" ||
		cfg.AppleReady() || cfg.AllowPrivateAddresses {
		t.Errorf("defaults = %+v", cfg)
	}
}

func TestConfigAppleKey(t *testing.T) {
	p8 := newP8(t)
	cfg, err := loadConfig(envOf(map[string]string{"APNS_KEY_BASE64": p8, "APNS_KEY_ID": "K", "APNS_TEAM_ID": "T"}))
	if err != nil || !cfg.AppleReady() {
		t.Fatalf("good key: %v %q", err, cfg.appleKeyProblem)
	}
	// Line breaks in the env value are tolerated.
	wrapped := p8[:20] + "\n" + p8[20:]
	if cfg, _ := loadConfig(envOf(map[string]string{"APNS_KEY_BASE64": wrapped, "APNS_KEY_ID": "K", "APNS_TEAM_ID": "T"})); !cfg.AppleReady() {
		t.Errorf("wrapped key: %q", cfg.appleKeyProblem)
	}
	for name, env := range map[string]map[string]string{
		"no id":      {"APNS_KEY_BASE64": p8, "APNS_TEAM_ID": "T"},
		"not base64": {"APNS_KEY_BASE64": "%%%", "APNS_KEY_ID": "K", "APNS_TEAM_ID": "T"},
		"not a key":  {"APNS_KEY_BASE64": "aGVsbG8=", "APNS_KEY_ID": "K", "APNS_TEAM_ID": "T"},
	} {
		cfg, err := loadConfig(envOf(env))
		if err != nil || cfg.AppleReady() || cfg.appleKeyProblem == "" {
			t.Errorf("%s: err=%v ready=%v", name, err, cfg.AppleReady())
		}
		if strings.Contains(cfg.appleKeyProblem, p8) {
			t.Errorf("%s: problem text quotes the key", name)
		}
	}
}

func TestConfigErrors(t *testing.T) {
	long := strings.Repeat("k", 20)
	for name, env := range map[string]map[string]string{
		"registration":     {"GATEWAY_REGISTRATION": "maybe"},
		"sender":           {"GATEWAY_SENDER": "fcm"},
		"static no colon":  {"GATEWAY_INSTALL_KEYS": "justakey" + long},
		"static short key": {"GATEWAY_INSTALL_KEYS": "a:short"},
		"static dup name":  {"GATEWAY_INSTALL_KEYS": "a:" + long + ",a:" + long + "x"},
		"static dup key":   {"GATEWAY_INSTALL_KEYS": "a:" + long + ",b:" + long},
		"static bad name":  {"GATEWAY_INSTALL_KEYS": "a b:" + long},
		"test apple https": {"GATEWAY_TEST_APNS_URL": "https://api.push.apple.com"},
	} {
		_, err := loadConfig(envOf(env))
		if err == nil {
			t.Errorf("%s: accepted", name)
			continue
		}
		if strings.Contains(err.Error(), long) {
			t.Errorf("%s: error quotes a key: %v", name, err)
		}
	}
}

func TestConfigStaticAndTopics(t *testing.T) {
	long := strings.Repeat("k", 20)
	cfg, err := loadConfig(envOf(map[string]string{
		"GATEWAY_INSTALL_KEYS": " acme:" + long + " , beta:" + long + "2,",
		"APNS_TOPICS":          "care.firstline, ,care.firstline,org.example.app",
		"GATEWAY_SENDER":       "GORUSH",
		"GORUSH_URL":           "http://gorush:8088/",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Mode() != "static" || len(cfg.StaticInstalls) != 2 || cfg.StaticInstalls[1].name != "beta" {
		t.Errorf("static = %+v", cfg.StaticInstalls)
	}
	if strings.Join(cfg.Topics, "|") != "care.firstline|org.example.app" {
		t.Errorf("topics = %v", cfg.Topics)
	}
	if cfg.Sender != "gorush" || cfg.GorushURL != "http://gorush:8088" || !cfg.AppleReady() {
		t.Errorf("gorush = %q %q", cfg.Sender, cfg.GorushURL)
	}
}
