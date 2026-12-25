package main

import (
	"context"
	"os"
	"os/signal"
	"syscall"
	"testing"
	"time"
)

// The tests below send SIGTERM to this test binary. If one arrives after its test's
// NotifyContext has stopped listening, the default action would end the whole run after PASS
// (seen once in CI). This listener lives for the whole run and drops them.
func init() {
	c := make(chan os.Signal, 8)
	signal.Notify(c, syscall.SIGTERM)
	go func() {
		for range c {
		}
	}()
}

// SIGTERM (docker stop, a redeploy) ends the server's context like Ctrl-C does, so the ticker
// and the bots stop through their normal shutdown path.
func TestShutdownSignalsIncludeSIGTERM(t *testing.T) {
	want := map[string]bool{"interrupt": false, "terminated": false}
	for _, s := range shutdownSignals {
		if _, ok := want[s.String()]; ok {
			want[s.String()] = true
		}
	}
	for name, seen := range want {
		if !seen {
			t.Errorf("shutdownSignals is missing %q", name)
		}
	}
}

func TestSIGTERMCancelsTheContext(t *testing.T) {
	ctx, cancel := signal.NotifyContext(context.Background(), shutdownSignals...)
	defer cancel()
	if err := syscall.Kill(syscall.Getpid(), syscall.SIGTERM); err != nil {
		t.Fatalf("kill: %v", err)
	}
	select {
	case <-ctx.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("SIGTERM did not end the context")
	}
}

func TestWaitStoppedCancelsAndWaits(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		<-ctx.Done()
		time.Sleep(20 * time.Millisecond) // finishing the current call
		close(done)
	}()
	if !waitStopped(cancel, done, time.Second) {
		t.Fatal("waitStopped gave up on a loop that stopped")
	}
}

func TestWaitStoppedGivesUp(t *testing.T) {
	_, cancel := context.WithCancel(context.Background())
	never := make(chan struct{})
	start := time.Now()
	if waitStopped(cancel, never, 50*time.Millisecond) {
		t.Fatal("waitStopped reported a stop that never came")
	}
	if time.Since(start) > time.Second {
		t.Fatal("waitStopped waited past its bound")
	}
}

// The ticker loop started as main starts it ends when the signal context does.
func TestTickerStopsOnSIGTERM(t *testing.T) {
	ctx, cancel := signal.NotifyContext(context.Background(), shutdownSignals...)
	defer cancel()
	a := NewAutoSender("http://127.0.0.1:1", "test-key-not-real-0000")
	a.logf = func(string, ...any) {}
	done := make(chan struct{})
	go func() {
		defer close(done)
		a.Run(ctx)
	}()
	time.Sleep(50 * time.Millisecond)
	if err := syscall.Kill(syscall.Getpid(), syscall.SIGTERM); err != nil {
		t.Fatalf("kill: %v", err)
	}
	if !waitStopped(cancel, done, 2*time.Second) {
		t.Fatal("the ticker kept running after SIGTERM")
	}
}
