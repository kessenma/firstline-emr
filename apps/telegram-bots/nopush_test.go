package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Apple push left this server for apps/push-gateway (push gateway plan, Phase 4). The web app
// sends pushes through the gateway; nothing here sends, routes or reports them any more.
// Words are split so this file doesn't match itself.
var pushLeftovers = regexp.MustCompile(`(?i)` + strings.Join([]string{
	"ap" + "ns",
	"gor" + "ush",
	"/api/" + "push",
	"push" + "kit",
	"push_" + "devices",
}, "|"))

func TestNoApplePushLeft(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatal("no Go files found")
	}
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue // tests may name the old column to prove nothing writes it
		}
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		for i, line := range strings.Split(string(b), "\n") {
			if m := pushLeftovers.FindString(line); m != "" {
				t.Errorf("%s:%d mentions %q: push belongs to apps/push-gateway", f, i+1, m)
			}
		}
	}
}
