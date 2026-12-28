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
