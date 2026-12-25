package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
)

// gorushSender is the Gorush client moved over from
// apps/notifications-server/pusher.go, kept as a second sender (plan D2,
// GATEWAY_SENDER=gorush). It is not the default and is not deployed.
//
// Limitation: Gorush answers before Apple does (GORUSH_CORE_SYNC=false), so
// this sender can't tell a dead token from a delivered one. It reports
// `sent` when Gorush answers 200 and `retry` on any error; it never reports
// `dead`, so installs don't turn off dead tokens while it is in use.
//
// Two Gorush instances, because one Gorush process serves exactly one Apple
// environment: GORUSH_URL (production) and GORUSH_SANDBOX_URL (sandbox).

type gorushNotification struct {
	Tokens     []string       `json:"tokens"`
	Platform   int            `json:"platform"` // 1 = iOS
	Title      string         `json:"title,omitempty"`
	Message    string         `json:"message"`
	Topic      string         `json:"topic,omitempty"`
	Sound      string         `json:"sound,omitempty"`
	Badge      *int           `json:"badge,omitempty"`
	Data       map[string]any `json:"data,omitempty"`
	PushType   string         `json:"push_type,omitempty"`
	Priority   string         `json:"priority,omitempty"`
	CollapseID string         `json:"collapse_id,omitempty"`
	Expiration *int64         `json:"expiration,omitempty"`
}

type gorushRequest struct {
	Notifications []gorushNotification `json:"notifications"`
}

type gorushSender struct {
	prodURL    string
	sandboxURL string
	client     *http.Client
}

func newGorushSender(prodURL, sandboxURL string) *gorushSender {
	return &gorushSender{
		prodURL:    prodURL,
		sandboxURL: sandboxURL,
		client:     &http.Client{Timeout: perItemTimeout},
	}
}

func (g *gorushSender) Name() string { return senderGorush }

func (g *gorushSender) Send(ctx context.Context, n Notification) Result {
	base := g.prodURL
	if n.Environment == envDev {
		if g.sandboxURL == "" {
			// No sandbox Gorush: sending a sandbox token to production
			// would fail with BadDeviceToken that this sender can't see.
			return Result{Status: statusRefused, Reason: reasonSandbox}
		}
		base = g.sandboxURL
	}

	body, err := json.Marshal(gorushRequest{Notifications: []gorushNotification{gorushFor(n)}})
	if err != nil {
		return Result{Status: statusRefused, Reason: reasonBadItem}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/api/push", bytes.NewReader(body))
	if err != nil {
		return Result{Status: statusRetry, Reason: "network"}
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := g.client.Do(req)
	if err != nil {
		reason := "network"
		if errors.Is(err, context.DeadlineExceeded) {
			reason = "timeout"
		}
		log.Printf("gorush %s: %s not sent: %s", n.Environment, tokenTail(n.Token), cleanToken(withoutAddress(err).Error(), n.Token))
		return Result{Status: statusRetry, Reason: reason}
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))

	if resp.StatusCode != http.StatusOK {
		log.Printf("gorush %s: %s not sent: status %d", n.Environment, tokenTail(n.Token), resp.StatusCode)
		return Result{Status: statusRetry, Reason: fmt.Sprintf("gorush_%d", resp.StatusCode)}
	}
	return Result{Status: statusSent}
}

func gorushFor(n Notification) gorushNotification {
	g := gorushNotification{
		Tokens:     []string{n.Token},
		Platform:   1,
		Topic:      n.Topic,
		CollapseID: n.CollapseID,
		Priority:   "high",
	}
	if n.Priority == 5 {
		g.Priority = "normal"
	}
	if n.ExpireNow {
		// Gorush passes this to apns2, which drops a zero expiration; with
		// Gorush, "try once" falls back to Apple's default.
		var zero int64
		g.Expiration = &zero
	} else if !n.Expiration.IsZero() {
		e := n.Expiration.Unix()
		g.Expiration = &e
	}
	if n.Kind == kindVoip {
		// Gorush puts data at the top level of Apple's payload; the app's
		// PushKit handler reads the call under "call".
		g.PushType = "voip"
		g.Data = map[string]any{"call": n.Data}
		return g
	}
	g.PushType = "alert"
	if n.Alert != nil {
		g.Title = n.Alert.Title
		g.Message = n.Alert.Body
		g.Sound = n.Alert.Sound
		g.Badge = n.Alert.Badge
	}
	if len(n.Data) > 0 {
		g.Data = make(map[string]any, len(n.Data))
		for k, v := range n.Data {
			g.Data[k] = v
		}
	}
	return g
}
