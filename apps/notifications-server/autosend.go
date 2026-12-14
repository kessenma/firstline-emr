package main

// Automatic sending to OpenEMR (Phase 6): this server knocks, the web app works.
//
// The loop POSTs the web app's tick route every 15 seconds, or sooner/later when the answer's
// `nextInMs` says so. All the sending logic lives in the web app; this side only keeps time.
// It runs whatever bot tokens are set, and its health component never makes the server
// unhealthy: restarting this server doesn't fix the web app and would stop the bots (AD13).
//
// Contract: apps/web/lib/fhir/autosend/api.ts (route, TickAnswer) and types.ts (the TICK_*
// numbers below). Plan: docs/features/openemr-compatibility/phases/phase-6-auto-send.md.

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	// AUTO_SEND_ROUTES.tick in the web contract.
	autoSendTickPath = "/api/data-exchange/internal/auto-send/tick"

	autoSendEvery = 15 * time.Second // TICK_EVERY_MS
	autoSendMin   = 1 * time.Second  // TICK_MIN_MS
	autoSendMax   = 5 * time.Minute  // TICK_MAX_MS
	// A web app without the tick route (older than Phase 6): OLD_WEB_WAIT_MS.
	autoSendOldWebWait = 5 * time.Minute
	// Unreachable web app, 5xx or another unexpected answer: 15 s, 30, 60, … up to 5 min.
	autoSendErrorBase = 15 * time.Second
	autoSendErrorMax  = 5 * time.Minute
	// /health says "ok" while the last 2xx is at most this old.
	autoSendHealthyWithin = 5 * time.Minute
	// The web tick works within an 8 s budget; leave room for its database and the network.
	autoSendRequestTimeout = 30 * time.Second
	// A tick answer is a handful of counts; anything bigger is not one.
	autoSendMaxAnswerBytes = 64 << 10

	// The health component's name in /health.
	autoSendComponent = "openemr_auto_send"
	// AutoSendState "off" in the web contract.
	autoSendStateOff = "off"
)

// tickAnswer is the web contract's TickAnswer. Counts only: no patient ids or names.
type tickAnswer struct {
	State        string   `json:"state"`
	Waiting      int      `json:"waiting"`
	SentThisTick int      `json:"sentThisTick"`
	NextInMs     *float64 `json:"nextInMs"`
}

// clampNextIn follows the web's `clampNextInMs`: no usable hint = the usual 15 s, otherwise
// between 1 s and 5 min (0, "due rows left", still waits the 1 s floor).
func clampNextIn(hint *float64) time.Duration {
	if hint == nil || *hint != *hint { // nil or NaN
		return autoSendEvery
	}
	ms := *hint
	if ms < float64(autoSendMin/time.Millisecond) {
		return autoSendMin
	}
	if ms > float64(autoSendMax/time.Millisecond) {
		return autoSendMax
	}
	return time.Duration(ms+0.5) * time.Millisecond
}

// errorWait is the wait after the n-th failure in a row (n ≥ 1).
func errorWait(n int) time.Duration {
	d := autoSendErrorBase
	for i := 1; i < n && d < autoSendErrorMax; i++ {
		d *= 2
	}
	if d > autoSendErrorMax {
		d = autoSendErrorMax
	}
	return d
}

type tickResult int

const (
	tickNone tickResult = iota
	tickOK
	tickNotFound
	tickFailed
)

// AutoSender is the ticker. Build it with NewAutoSender; Run it in a goroutine.
type AutoSender struct {
	url    string
	key    string
	client *http.Client
	now    func() time.Time
	sleep  func(ctx context.Context, d time.Duration) bool
	logf   func(format string, args ...any)

	mu         sync.Mutex
	last       tickResult
	lastOKAt   time.Time
	lastState  string
	failures   int
	loggedGone bool
}

func NewAutoSender(apiBaseURL, serviceKey string) *AutoSender {
	return &AutoSender{
		url:    strings.TrimRight(apiBaseURL, "/") + autoSendTickPath,
		key:    serviceKey,
		client: &http.Client{Timeout: autoSendRequestTimeout},
		now:    time.Now,
		sleep:  sleepCtx,
		logf:   log.Printf,
	}
}

// Run ticks until ctx ends: at once, then after each answer's wait.
func (a *AutoSender) Run(ctx context.Context) {
	a.logf("🔁 Automatic sending ticker started (every %s)", autoSendEvery)
	for ctx.Err() == nil {
		wait := a.Tick(ctx)
		if ctx.Err() != nil || !a.sleep(ctx, wait) {
			break
		}
	}
	a.logf("🛑 Automatic sending ticker stopped")
}

// Tick calls the tick route once and returns how long to wait before the next call.
func (a *AutoSender) Tick(ctx context.Context) time.Duration {
	status, answer, err := a.call(ctx)
	if ctx.Err() != nil {
		// Shutting down: the cut-off request is not the web app's fault.
		return 0
	}

	a.mu.Lock()
	defer a.mu.Unlock()

	switch {
	case err == nil && status >= 200 && status < 300:
		if a.failures > 0 || a.last == tickNotFound {
			a.logf("✅ Automatic sending: the web app answers the tick again")
		}
		if answer.State != a.lastState && answer.State != "" {
			a.logf("ℹ️ Automatic sending: %s", answer.State)
		}
		if answer.SentThisTick > 0 {
			a.logf("📤 Automatic sending: %d finished this tick, %d waiting", answer.SentThisTick, answer.Waiting)
		}
		a.last = tickOK
		a.lastOKAt = a.now()
		a.lastState = answer.State
		a.failures = 0
		a.loggedGone = false
		return clampNextIn(answer.NextInMs)

	case err == nil && status == http.StatusNotFound:
		// An older web app without the route (deploys don't come in a fixed order, AD15).
		if !a.loggedGone {
			a.logf("ℹ️ Automatic sending: the web app has no tick route (older version); asking again every %s", autoSendOldWebWait)
			a.loggedGone = true
		}
		a.last = tickNotFound
		a.failures = 0
		return autoSendOldWebWait

	default:
		a.failures++
		a.last = tickFailed
		wait := errorWait(a.failures)
		switch {
		case err != nil:
			a.logf("⚠️ Automatic sending: tick failed (%s); next try in %s", errorClass(err), wait)
		case status == http.StatusUnauthorized || status == http.StatusForbidden:
			a.logf("⚠️ Automatic sending: tick refused (%d): FIRSTLINE_SERVICE_KEY must match the web app's; next try in %s", status, wait)
		default:
			a.logf("⚠️ Automatic sending: tick answered %d; next try in %s", status, wait)
		}
		return wait
	}
}

// call POSTs the tick route. Answer bodies are never logged: errors carry the status only.
func (a *AutoSender) call(ctx context.Context) (int, tickAnswer, error) {
	var answer tickAnswer
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.url, nil)
	if err != nil {
		return 0, answer, err
	}
	req.Header.Set("Authorization", "Bearer "+a.key)
	req.Header.Set("Accept", "application/json")
	resp, err := a.client.Do(req)
	if err != nil {
		return 0, answer, err
	}
	defer resp.Body.Close()
	body := io.LimitReader(resp.Body, autoSendMaxAnswerBytes)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		io.Copy(io.Discard, body)
		return resp.StatusCode, answer, nil
	}
	if err := json.NewDecoder(body).Decode(&answer); err != nil {
		return resp.StatusCode, answer, errNotATickAnswer
	}
	io.Copy(io.Discard, body)
	return resp.StatusCode, answer, nil
}

var errNotATickAnswer = errors.New("answer is not a tick answer")

// errorClass names an error without its text: a URL error's text repeats the address, and a
// decode error's can quote the body.
func errorClass(err error) string {
	switch {
	case errors.Is(err, errNotATickAnswer):
		return "not a tick answer"
	case errors.Is(err, context.DeadlineExceeded):
		return "timed out"
	}
	var netErr interface{ Timeout() bool }
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "timed out"
	}
	var urlErr interface{ Unwrap() error }
	if errors.As(err, &urlErr) {
		if inner := urlErr.Unwrap(); inner != nil {
			msg := inner.Error()
			// e.g. "dial tcp 127.0.0.1:3000: connect: connection refused" → keep the last part.
			if i := strings.LastIndex(msg, ": "); i >= 0 {
				return msg[i+2:]
			}
			return msg
		}
	}
	return "unreachable"
}

// Health is the /health word: ok after a 2xx within 5 minutes, not_configured when the web app
// says it's off (or has no tick route), down otherwise.
func (a *AutoSender) Health() string {
	if a == nil {
		return componentNotConfigured
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.last == tickNotFound {
		return componentNotConfigured
	}
	if a.lastOKAt.IsZero() || a.now().Sub(a.lastOKAt) > autoSendHealthyWithin {
		return componentDown
	}
	if a.lastState == autoSendStateOff {
		return componentNotConfigured
	}
	return componentOK
}
