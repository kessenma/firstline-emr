package main

import (
	"testing"
	"time"
)

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time          { return c.t }
func (c *fakeClock) advance(d time.Duration) { c.t = c.t.Add(d) }

func newTestLimiter() (*RateLimiter, *fakeClock) {
	c := &fakeClock{t: time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)}
	return NewRateLimiter(defaultStaffBotPerSecond, c.now), c
}

// sendAll sends one message to each chat in order, sleeping when told to,
// and returns the send times.
func sendAll(t *testing.T, r *RateLimiter, c *fakeClock, chats []int64) []time.Time {
	t.Helper()
	var sent []time.Time
	for _, chat := range chats {
		for i := 0; ; i++ {
			wait, chatBusy := r.Reserve(chat)
			if wait == 0 {
				sent = append(sent, c.t)
				break
			}
			if chatBusy {
				t.Fatalf("chat %d unexpectedly busy", chat)
			}
			if i > 1000 {
				t.Fatal("limiter never allowed a send")
			}
			c.advance(wait)
		}
	}
	return sent
}

func distinctChats(n int) []int64 {
	chats := make([]int64, n)
	for i := range chats {
		chats[i] = int64(1000 + i)
	}
	return chats
}

func TestRateLimiterNeverExceedsTelegramLimit(t *testing.T) {
	r, c := newTestLimiter()
	sent := sendAll(t, r, c, distinctChats(300))

	// Telegram allows about 30 a second; check every one-second window.
	for i := range sent {
		inWindow := 0
		for j := i; j < len(sent) && sent[j].Sub(sent[i]) < time.Second; j++ {
			inWindow++
		}
		if inWindow > 30 {
			t.Fatalf("%d messages within one second starting at send %d", inWindow, i)
		}
	}

	// 300 messages at 25/s with a burst of 5 take (300-5)/25 = 11.8 s.
	took := sent[len(sent)-1].Sub(sent[0])
	if took < 11700*time.Millisecond || took > 12*time.Second {
		t.Errorf("300 messages took %v, want about 11.8s", took)
	}
}

func TestRateLimiterHundredMessagesTakeAbout4Seconds(t *testing.T) {
	r, c := newTestLimiter()
	sent := sendAll(t, r, c, distinctChats(100))
	if took := sent[len(sent)-1].Sub(sent[0]); took < 3800*time.Millisecond {
		t.Errorf("100 messages took %v, want at least 3.8s", took)
	}
}

func TestRateLimiterSameChatOneSecondApart(t *testing.T) {
	r, c := newTestLimiter()
	if wait, _ := r.Reserve(42); wait != 0 {
		t.Fatalf("first send should go now, got wait %v", wait)
	}

	c.advance(300 * time.Millisecond)
	wait, chatBusy := r.Reserve(42)
	if !chatBusy || wait != 700*time.Millisecond {
		t.Fatalf("second send to same chat: wait %v busy %v, want 700ms busy", wait, chatBusy)
	}

	// Another chat isn't held up by it.
	if wait, _ := r.Reserve(43); wait != 0 {
		t.Fatalf("other chat should go now, got wait %v", wait)
	}

	c.advance(700 * time.Millisecond)
	if wait, _ := r.Reserve(42); wait != 0 {
		t.Fatalf("same chat after 1s should go now, got wait %v", wait)
	}
}

func TestRateLimiterBusyChatUsesNothing(t *testing.T) {
	r, c := newTestLimiter()
	r.Reserve(42)
	c.advance(10 * time.Millisecond)
	for i := 0; i < 10; i++ {
		if _, busy := r.Reserve(42); !busy {
			t.Fatal("chat should be busy")
		}
	}
	// The four tokens left in the burst are still there for other chats.
	for chat := int64(1); chat <= 4; chat++ {
		if wait, _ := r.Reserve(chat); wait != 0 {
			t.Fatalf("chat %d: wait %v, want 0", chat, wait)
		}
	}
}

func TestRateLimiterPauseStopsEverything(t *testing.T) {
	r, c := newTestLimiter()
	r.Pause(5 * time.Second)

	wait, chatBusy := r.Reserve(1)
	if chatBusy || wait != 5*time.Second {
		t.Fatalf("during pause: wait %v busy %v, want 5s not busy", wait, chatBusy)
	}

	c.advance(5 * time.Second)
	// The bucket restarts empty: the first send waits one token's worth.
	wait, _ = r.Reserve(1)
	if wait != 40*time.Millisecond {
		t.Fatalf("right after pause: wait %v, want 40ms", wait)
	}
	c.advance(wait)
	if wait, _ := r.Reserve(1); wait != 0 {
		t.Fatalf("after one token: wait %v, want 0", wait)
	}
}

func TestRateLimiterShorterPauseDoesNotShortenLongerOne(t *testing.T) {
	r, _ := newTestLimiter()
	r.Pause(10 * time.Second)
	r.Pause(2 * time.Second)
	if wait, _ := r.Reserve(1); wait != 10*time.Second {
		t.Fatalf("wait %v, want 10s", wait)
	}
}
