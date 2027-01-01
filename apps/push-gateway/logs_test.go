package main

import (
	"bytes"
	"context"
	"log"
	"strings"
	"testing"
)

// A full run through every route with log output captured: no title, body,
// data value, full token or key may appear; token tails should.
func TestLogsCarryNoSecrets(t *testing.T) {
	var buf bytes.Buffer
	staticKey := "static-" + tok("log-static")[:24]

	h := newHarness(t, map[string]string{"GATEWAY_ALLOW_PRIVATE_ADDRESSES": "true"})
	prevOut, prevFlags := log.Writer(), log.Flags()
	log.SetOutput(newSecretRedactor(h.cfg.secrets()...).Writer(&buf))
	t.Cleanup(func() { log.SetOutput(prevOut); log.SetFlags(prevFlags) })
	log.Printf("push-gateway %s listening on :%s (%s)", version, h.cfg.Port, h.srv.describe())

	const title, body, dataValue = "Lab result for Jane Roe", "Potassium 6.1 call back", "/patients/jane-roe"
	item := func(token string) map[string]any {
		return map[string]any{
			"token": token, "environment": "prod", "kind": "alert", "platform": "ios",
			"alert": map[string]any{"title": title, "body": body},
			"data":  map[string]string{"targetPath": dataValue},
		}
	}

	// Registration.
	site := newChallengeSite(t)
	ch := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": site.srv.URL})
	site.serve(ch.JSON["token"].(string))
	reg := h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": ch.JSON["challenge_id"].(string)})
	key := reg.JSON["key"].(string)

	// Pushes: sent, dead, retry, refused by Apple, refused by the gateway.
	tokens := map[string]appleAnswer{
		tok("log-sent"):    {},
		tok("log-dead"):    {Status: 410, Reason: "Unregistered"},
		tok("log-retry"):   {Status: 500, Reason: "InternalServerError"},
		tok("log-refused"): {Status: 400, Reason: "BadTopic"},
	}
	var items []map[string]any
	for token, a := range tokens {
		h.prod.answer(token, a)
		items = append(items, item(token))
	}
	dev := item(tok("log-dev"))
	dev["environment"] = "dev"
	items = append(items, dev)
	results(t, h.do("POST", "/v1/push", key, pushBody(items...)))

	// Apple unreachable: the HTTP error quotes the request address, which
	// holds the token.
	h.prod.srv.Close()
	results(t, h.do("POST", "/v1/push", key, pushBody(item(tok("log-net")))))

	// Gorush failure path.
	g := newGorushSender("http://127.0.0.1:1", "")
	g.Send(context.Background(), Notification{Token: tok("log-gorush"), Environment: envProd, Kind: kindAlert, Alert: &Alert{Title: title, Body: body}})

	// Keys: whoami, rotate, a bad key, the old key after rotation.
	h.do("GET", "/v1/whoami", key, nil)
	rot := h.do("POST", "/v1/installs/rotate", key, nil)
	newKey := rot.JSON["key"].(string)
	h.do("GET", "/v1/whoami", key, nil)
	h.do("GET", "/v1/whoami", "fpg_wrong", nil)

	// Static mode and the Apple key itself go through the redacting writer.
	s := newHarness(t, map[string]string{"GATEWAY_INSTALL_KEYS": "acme:" + staticKey})
	s.do("GET", "/v1/whoami", staticKey, nil)
	log.SetOutput(newSecretRedactor(append(h.cfg.secrets(), s.cfg.secrets()...)...).Writer(&buf))
	log.Printf("an error that quotes the key %s and %s", h.cfg.rawSecrets[0], staticKey)

	out := buf.String()
	forbidden := map[string]string{
		"title": title, "body": body, "data value": dataValue,
		"install key": key, "rotated key": newKey, "static key": staticKey,
		"apple key": h.cfg.rawSecrets[0],
	}
	for token := range tokens {
		forbidden["token "+tokenTail(token)] = token
	}
	for _, label := range []string{"log-dev", "log-net", "log-gorush"} {
		forbidden["token "+label] = tok(label)
	}
	for what, s := range forbidden {
		if strings.Contains(out, s) {
			t.Errorf("log output contains the %s", what)
		}
	}
	// The log isn't empty by accident: failures are there with token tails.
	for _, label := range []string{"log-dead", "log-retry", "log-refused", "log-net", "log-gorush"} {
		if !strings.Contains(out, tokenTail(tok(label))) {
			t.Errorf("log lacks the failure line for %s", label)
		}
	}
	if strings.Contains(out, tokenTail(tok("log-sent"))) {
		t.Error("a sent item was logged (no request logs)")
	}
	if !strings.Contains(out, redactedMark) {
		t.Error("redaction mark missing")
	}
	t.Logf("captured log:\n%s", out)
}

func TestRedactorAndHelpers(t *testing.T) {
	r := newSecretRedactor("", "abc123secret")
	if got := r.Clean("x abc123secret y"); got != "x [redacted] y" {
		t.Errorf("Clean = %q", got)
	}
	if got := tokenTail("0123456789"); got != "…456789" {
		t.Errorf("tail = %q", got)
	}
	if got := tokenTail("abc"); got != "…" {
		t.Errorf("short tail = %q", got)
	}
	if got := cleanToken("POST /3/device/0123456789: refused", "0123456789"); got != "POST /3/device/…456789: refused" {
		t.Errorf("cleanToken = %q", got)
	}
}
