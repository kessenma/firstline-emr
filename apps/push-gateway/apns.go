package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/tls"
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"strconv"

	"github.com/sideshow/apns2"
	"github.com/sideshow/apns2/token"
	"golang.org/x/net/http2"
)

// apnsSender talks to Apple directly with apns2 (plan D2): one client per
// Apple environment, synchronous answers, so dead tokens are reported.

// Apple reasons that mean the token will never work again (contract table).
var deadReasons = map[string]bool{
	apns2.ReasonUnregistered:           true,
	apns2.ReasonBadDeviceToken:         true,
	apns2.ReasonDeviceTokenNotForTopic: true,
	apns2.ReasonExpiredToken:           true, // 410: the device token has expired
}

type apnsSender struct {
	prod    *apns2.Client
	sandbox *apns2.Client
}

// newAPNSSender builds both clients from the .p8 key. testURL (tests only)
// points both at a plain-HTTP/2 fake Apple service.
func newAPNSSender(key *ecdsa.PrivateKey, keyID, teamID, testURL string) *apnsSender {
	tok := &token.Token{AuthKey: key, KeyID: keyID, TeamID: teamID}
	s := &apnsSender{
		prod:    apns2.NewTokenClient(tok).Production(),
		sandbox: apns2.NewTokenClient(&token.Token{AuthKey: key, KeyID: keyID, TeamID: teamID}).Development(),
	}
	if testURL != "" {
		for _, c := range []*apns2.Client{s.prod, s.sandbox} {
			c.Host = testURL
			c.HTTPClient = &http.Client{
				Timeout: apns2.HTTPClientTimeout,
				Transport: &http2.Transport{
					AllowHTTP: true,
					DialTLSContext: func(ctx context.Context, network, addr string, _ *tls.Config) (net.Conn, error) {
						var d net.Dialer
						return d.DialContext(ctx, network, addr)
					},
				},
			}
		}
	}
	withExpireNow(s.prod)
	withExpireNow(s.sandbox)
	return s
}

// apns2 leaves apns-expiration out unless the time is after the Unix epoch,
// so it can't send "0" (try once, don't store). Items asking for that carry
// a context value, and this transport sets the header on their request.
type expireNowKey struct{}

type expireNowTransport struct {
	next http.RoundTripper
}

func (t expireNowTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if now, _ := r.Context().Value(expireNowKey{}).(bool); now {
		r = r.Clone(r.Context())
		r.Header.Set("apns-expiration", "0")
	}
	return t.next.RoundTrip(r)
}

func (t expireNowTransport) CloseIdleConnections() {
	if c, ok := t.next.(interface{ CloseIdleConnections() }); ok {
		c.CloseIdleConnections()
	}
}

// withExpireNow wraps a client's transport once (safe to call again after the
// HTTP client was replaced, as tests do).
func withExpireNow(c *apns2.Client) {
	if _, done := c.HTTPClient.Transport.(expireNowTransport); done {
		return
	}
	next := c.HTTPClient.Transport
	if next == nil {
		next = http.DefaultTransport
	}
	c.HTTPClient.Transport = expireNowTransport{next: next}
}

func (s *apnsSender) Name() string { return senderAPNS }

func (s *apnsSender) clientFor(environment string) *apns2.Client {
	if environment == envDev {
		return s.sandbox
	}
	return s.prod
}

func (s *apnsSender) Send(ctx context.Context, n Notification) Result {
	payload, err := apnsPayload(n)
	if err != nil {
		return Result{Status: statusRefused, Reason: reasonBadItem}
	}
	pushType := apns2.PushTypeAlert
	if n.Kind == kindVoip {
		pushType = apns2.PushTypeVOIP
	}
	ctx, cancel := context.WithTimeout(ctx, perItemTimeout)
	defer cancel()
	if n.ExpireNow {
		ctx = context.WithValue(ctx, expireNowKey{}, true)
	}

	res, err := s.clientFor(n.Environment).PushWithContext(ctx, &apns2.Notification{
		DeviceToken: n.Token,
		Topic:       n.Topic,
		PushType:    pushType,
		Priority:    n.Priority,
		CollapseID:  n.CollapseID,
		Expiration:  n.Expiration,
		Payload:     payload,
	})
	if err != nil {
		reason := "network"
		if errors.Is(err, context.DeadlineExceeded) {
			reason = "timeout"
		}
		log.Printf("apple %s: %s not sent: %s", n.Environment, tokenTail(n.Token), cleanToken(withoutAddress(err).Error(), n.Token))
		return Result{Status: statusRetry, Reason: reason}
	}
	r := mapAPNsResponse(res.StatusCode, res.Reason)
	if r.Status != statusSent {
		log.Printf("apple %s: %s %s (%d %s)", n.Environment, tokenTail(n.Token), r.Status, res.StatusCode, res.Reason)
	}
	return r
}

// mapAPNsResponse turns Apple's answer into a contract status:
// the three dead reasons → dead; 429 and 5xx → retry; anything else Apple
// refuses (bad topic, payload too large, provider token problems) → refused
// with Apple's reason, since sending it again would fail the same way.
func mapAPNsResponse(statusCode int, reason string) Result {
	switch {
	case statusCode == apns2.StatusSent:
		return Result{Status: statusSent}
	case deadReasons[reason]:
		return Result{Status: statusDead, Reason: reason}
	case statusCode == http.StatusTooManyRequests || statusCode >= 500:
		return Result{Status: statusRetry, Reason: reasonOr(reason, statusCode)}
	default:
		return Result{Status: statusRefused, Reason: reasonOr(reason, statusCode)}
	}
}

func reasonOr(reason string, statusCode int) string {
	if reason != "" {
		return reason
	}
	return "apple_" + strconv.Itoa(statusCode)
}

// apnsPayload builds the JSON Apple delivers to the phone.
//
// Alert: `aps` plus the data keys at the top level, the shape Gorush produced
// for the app until now. Call ring: the data under "call", the shape the
// app's PushKit handler reads (apps/mobile/ios/FajrEMR/StaffCallKit.swift).
func apnsPayload(n Notification) ([]byte, error) {
	if n.Kind == kindVoip {
		call := n.Data
		if call == nil {
			call = map[string]string{}
		}
		return json.Marshal(map[string]any{"call": call})
	}
	if n.Alert == nil {
		return nil, errors.New("alert item without alert")
	}
	aps := map[string]any{
		"alert": map[string]string{"title": n.Alert.Title, "body": n.Alert.Body},
	}
	if n.Alert.Sound != "" {
		aps["sound"] = n.Alert.Sound
	}
	if n.Alert.Badge != nil {
		aps["badge"] = *n.Alert.Badge
	}
	body := map[string]any{"aps": aps}
	for k, v := range n.Data {
		body[k] = v
	}
	return json.Marshal(body)
}
