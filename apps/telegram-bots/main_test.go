package main

import (
	"os"
	"os/signal"
	"testing"
)

// The shutdown tests send SIGTERM to the test binary itself. Between one test's signal.Stop and
// the next test's signal.Notify, Go falls back to the default action for SIGTERM, which ends the
// whole binary ("signal: terminated"), and a late delivery on a busy CI runner can land there.
// Keeping one channel registered for the whole run means a stray SIGTERM is never fatal;
// signal.NotifyContext in each test still receives its own copy.
func TestMain(m *testing.M) {
	stray := make(chan os.Signal, 16)
	signal.Notify(stray, shutdownSignals...)
	os.Exit(m.Run())
}

func TestExtractLinkCode(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"ABC234", "ABC234"},
		{"abc234", "ABC234"},
		{"  XYZ789 ", "XYZ789"},
		{"/start ABC234", "ABC234"},
		{"بتجد٢٣", "بتجد٢٣"},
		// Letters the generator never uses (O, I, 0, 1) rule a word out.
		{"DOCTOR", ""},
		{"HELLO1", ""},
		{"CLINIC", ""},
		// Ordinary words can still look like codes; the API answers
		// "already_linked" for patients' chats so these messages are saved.
		{"THANKS", "THANKS"},
		{"hello", ""},
		{"ABC2345", ""},
		{"/start", ""},
	}
	for _, c := range cases {
		if got := extractLinkCode(c.in); got != c.want {
			t.Errorf("extractLinkCode(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}
