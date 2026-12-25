package main

import (
	"strings"
	"testing"
)

func TestFollowUpMessageNamesOrganization(t *testing.T) {
	msg := followUpMessage("Avicenna Clinic")
	if !strings.Contains(msg, "reminder from the Avicenna Clinic team") {
		t.Fatalf("organization name missing: %q", msg)
	}
	if !strings.HasPrefix(msg, followUpTextPrefix) {
		t.Fatalf("message must start with %q so earlier follow-ups are recognised", followUpTextPrefix)
	}
}

func TestFollowUpMessageFallsBackToProductName(t *testing.T) {
	for _, name := range []string{"", "   "} {
		if msg := followUpMessage(name); !strings.Contains(msg, "from the Firstline team") {
			t.Fatalf("fallback missing for %q: %q", name, msg)
		}
	}
}
