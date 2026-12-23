package main

// The patient portal's notice timer (D21): this server knocks, the web app works.
//
// The loop POSTs /api/portal-bot/tick every 15 seconds, or after the answer's `nextInMs`
// (clamped to 1 s - 5 min). The web app picks the due notices (doorbells, invites, mode-change
// notices) and sends them itself through its one Telegram sender; this side only keeps time,
// with the same waits and backoff as the automatic-sending ticker (autosend.go). It runs only
// with the patient bot (TELEGRAM_BOT_TOKEN): without it there is nobody to ring. Its /health
// component, patient_portal, never makes the server unhealthy.
//
// Contract: docs/features/patient-portal/contract.md → "Bot ↔ web" (tick row).

import (
	"bytes"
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
	portalTickPath = "/api/portal-bot/tick"
	// A web app without the tick route (older than the portal): ask again after this.
	portalTickOldWebWait = 5 * time.Minute
	// /health says "ok" while the last 2xx is at most this old.
	portalTickHealthyWithin = 5 * time.Minute
	portalTickTimeout       = 30 * time.Second
	portalTickMaxAnswer     = 64 << 10

	// The health component's name in /health.
	portalTickComponent = "patient_portal"
	// The tick answer's state when no patient's care uses the portal.
	portalTickStateOff = "off"
)

// The usual wait, the clamp and the error backoff are the automatic-sending ticker's
// (clampNextIn, errorWait in autosend.go): 15 s; 1 s - 5 min; 15 s doubling up to 5 min.
// portal_tick_test.go pins them, so a change there shows here.

var errNotAPortalTick = errors.New("answer is not a tick answer")

// PortalTicker knocks the web app's portal tick route. Build it with NewPortalTicker; Run it in
// a goroutine. A nil *PortalTicker reports not_configured.
type PortalTicker struct {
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

func NewPortalTicker(apiBaseURL, serviceKey string) *PortalTicker {
	return &PortalTicker{
		url:    strings.TrimRight(apiBaseURL, "/") + portalTickPath,
		key:    serviceKey,
		client: &http.Client{Timeout: portalTickTimeout},
		now:    time.Now,
		sleep:  sleepCtx,
		logf:   log.Printf,
	}
}

// Run ticks until ctx ends: at once, then after each answer's wait.
func (p *PortalTicker) Run(ctx context.Context) {
	p.logf("🔔 Patient portal notice timer started (every %s)", autoSendEvery)
	for ctx.Err() == nil {
		wait := p.Tick(ctx)
		if ctx.Err() != nil || !p.sleep(ctx, wait) {
			break
		}
	}
	p.logf("🛑 Patient portal notice timer stopped")
}

// Tick calls the tick route once and returns how long to wait before the next call.
func (p *PortalTicker) Tick(ctx context.Context) time.Duration {
	status, answer, err := p.call(ctx)
	if ctx.Err() != nil {
		return 0 // shutting down: the cut-off request is not the web app's fault
	}

	p.mu.Lock()
	defer p.mu.Unlock()

	switch {
	case err == nil && status >= 200 && status < 300:
		if p.failures > 0 || p.last == tickNotFound {
			p.logf("✅ Patient portal: the web app answers the tick again")
		}
		if answer.State != p.lastState && answer.State != "" {
			p.logf("ℹ️ Patient portal notices: %s", answer.State)
		}
		if answer.Sent > 0 {
			p.logf("🔔 Patient portal: %d notice(s) sent this tick, %d waiting", answer.Sent, answer.Waiting)
		}
		p.last = tickOK
		p.lastOKAt = p.now()
		p.lastState = answer.State
		p.failures = 0
		p.loggedGone = false
		return clampNextIn(answer.NextInMs)

	case err == nil && status == http.StatusNotFound:
		// A web app without the portal (deploys don't come in a fixed order).
		if !p.loggedGone {
			p.logf("ℹ️ Patient portal: the web app has no tick route (older version); asking again every %s", portalTickOldWebWait)
			p.loggedGone = true
		}
		p.last = tickNotFound
		p.failures = 0
		return portalTickOldWebWait

	default:
		p.failures++
		p.last = tickFailed
		wait := errorWait(p.failures)
		switch {
		case errors.Is(err, errNotAPortalTick):
			p.logf("⚠️ Patient portal: tick answer unreadable (%d); next try in %s", status, wait)
		case err != nil:
			p.logf("⚠️ Patient portal: tick failed (%s); next try in %s", errorClass(err), wait)
		case status == http.StatusUnauthorized || status == http.StatusForbidden:
			p.logf("⚠️ Patient portal: tick refused (%d): FIRSTLINE_SERVICE_KEY must match the web app's; next try in %s", status, wait)
		default:
			p.logf("⚠️ Patient portal: tick answered %d; next try in %s", status, wait)
		}
		return wait
	}
}

// call POSTs {} to the tick route. Answer bodies are never logged.
func (p *PortalTicker) call(ctx context.Context) (int, portalTickAnswer, error) {
	var answer portalTickAnswer
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.url, bytes.NewReader([]byte("{}")))
	if err != nil {
		return 0, answer, err
	}
	req.Header.Set("Authorization", "Bearer "+p.key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	resp, err := p.client.Do(req)
	if err != nil {
		return 0, answer, err
	}
	defer resp.Body.Close()
	body := io.LimitReader(resp.Body, portalTickMaxAnswer)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		io.Copy(io.Discard, body)
		return resp.StatusCode, answer, nil
	}
	if err := json.NewDecoder(body).Decode(&answer); err != nil {
		return resp.StatusCode, answer, errNotAPortalTick
	}
	io.Copy(io.Discard, body)
	return resp.StatusCode, answer, nil
}

// Health is the /health word: ok after a 2xx within 5 minutes; not_configured without the
// patient bot, when the web app says the portal is off, or has no tick route; down otherwise.
func (p *PortalTicker) Health() string {
	if p == nil {
		return componentNotConfigured
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.last == tickNotFound {
		return componentNotConfigured
	}
	if p.lastOKAt.IsZero() || p.now().Sub(p.lastOKAt) > portalTickHealthyWithin {
		return componentDown
	}
	if p.lastState == portalTickStateOff {
		return componentNotConfigured
	}
	return componentOK
}
