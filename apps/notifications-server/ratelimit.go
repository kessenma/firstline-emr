package main

import (
	"sync"
	"time"
)

// Telegram's published limits (bots FAQ): about 30 messages a second across
// all chats, and about 1 a second in a single chat. Above that it answers 429
// with retry_after. See "Rate limits" in docs/features/staff-bot-plan.md.
const (
	defaultStaffBotPerSecond = 25 // headroom under ~30
	staffBotBurst            = 5  // rate + burst stays <= 30 in any one second
	staffBotPerChatGap       = time.Second
)

// RateLimiter paces sends for one bot token: a token bucket overall, a minimum
// gap per chat, and a global pause after a 429. Safe for concurrent use.
type RateLimiter struct {
	mu          sync.Mutex
	now         func() time.Time
	perSecond   float64
	burst       float64
	tokens      float64
	last        time.Time
	chatGap     time.Duration
	lastByChat  map[int64]time.Time
	pausedUntil time.Time
}

func NewRateLimiter(perSecond int, now func() time.Time) *RateLimiter {
	if perSecond <= 0 {
		perSecond = defaultStaffBotPerSecond
	}
	if now == nil {
		now = time.Now
	}
	burst := float64(staffBotBurst)
	if burst > float64(perSecond) {
		burst = float64(perSecond)
	}
	return &RateLimiter{
		now:        now,
		perSecond:  float64(perSecond),
		burst:      burst,
		tokens:     burst,
		last:       now(),
		chatGap:    staffBotPerChatGap,
		lastByChat: make(map[int64]time.Time),
	}
}

// Reserve asks to send one message to chatID now.
//
//   - wait == 0: allowed; the slot is used up.
//   - wait > 0, chatBusy == false: everything is paused or the bucket is
//     empty. Sleep for wait and ask again.
//   - wait > 0, chatBusy == true: only this chat is too soon. Do something
//     else and come back to this message after wait.
//
// Nothing is used up unless wait == 0.
func (r *RateLimiter) Reserve(chatID int64) (wait time.Duration, chatBusy bool) {
	r.mu.Lock()
	defer r.mu.Unlock()

	now := r.now()
	if now.Before(r.pausedUntil) {
		return r.pausedUntil.Sub(now), false
	}

	if lastSent, ok := r.lastByChat[chatID]; ok {
		if gap := now.Sub(lastSent); gap < r.chatGap {
			return r.chatGap - gap, true
		}
	}

	r.refill(now)
	if r.tokens < 1 {
		need := (1 - r.tokens) / r.perSecond
		return time.Duration(need * float64(time.Second)), false
	}

	r.tokens--
	r.lastByChat[chatID] = now
	r.forgetOldChats(now)
	return 0, false
}

// Pause stops all sending for d, e.g. after a 429 with retry_after.
func (r *RateLimiter) Pause(d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	until := r.now().Add(d)
	if until.After(r.pausedUntil) {
		r.pausedUntil = until
	}
	// Restart the bucket empty so the queue resumes gently.
	r.tokens = 0
	r.last = until
}

func (r *RateLimiter) refill(now time.Time) {
	if now.After(r.last) {
		r.tokens += now.Sub(r.last).Seconds() * r.perSecond
		if r.tokens > r.burst {
			r.tokens = r.burst
		}
		r.last = now
	}
}

// forgetOldChats keeps lastByChat small. Cheap enough to run on every send at
// the volumes a clinic produces.
func (r *RateLimiter) forgetOldChats(now time.Time) {
	if len(r.lastByChat) < 256 {
		return
	}
	for chat, t := range r.lastByChat {
		if now.Sub(t) >= r.chatGap {
			delete(r.lastByChat, chat)
		}
	}
}
