package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

type fakeGorush struct {
	srv    *httptest.Server
	mu     sync.Mutex
	bodies []gorushRequest
	status int
}

func newFakeGorush(t *testing.T, status int) *fakeGorush {
	t.Helper()
	f := &fakeGorush{status: status}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/push" || r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		var req gorushRequest
		_ = json.Unmarshal(raw, &req)
		f.mu.Lock()
		f.bodies = append(f.bodies, req)
		f.mu.Unlock()
		w.WriteHeader(f.status)
		_, _ = w.Write([]byte(`{"success":"ok","counts":1}`))
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeGorush) got() []gorushRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]gorushRequest(nil), f.bodies...)
}

func TestGorushSender(t *testing.T) {
	prod := newFakeGorush(t, 200)
	sandbox := newFakeGorush(t, 200)
	h := newHarness(t, map[string]string{
		"GATEWAY_SENDER":     "gorush",
		"GORUSH_URL":         prod.srv.URL,
		"GORUSH_SANDBOX_URL": sandbox.srv.URL,
		"APNS_KEY_BASE64":    "", // the key lives in Gorush
	})
	if hr := h.do("GET", "/health", "", nil); hr.JSON["sender"] != "gorush" || hr.JSON["apple_key"] != true {
		t.Fatalf("health: %s", hr.Raw)
	}
	_, key := h.addInstall("clinic", true)

	dev := alertItem(tok("g-dev"))
	dev["environment"] = "dev"
	voip := map[string]any{"token": tok("g-voip"), "kind": "voip", "expires_in_s": 0, "data": map[string]string{"callId": "c9", "event": "ring"}}
	got := results(t, h.do("POST", "/v1/push", key, pushBody(alertItem(tok("g-prod")), dev, voip)))
	for i, r := range got {
		if r.Status != statusSent {
			t.Errorf("item %d: %+v", i, r)
		}
	}

	p := prod.got()
	if len(p) != 2 || len(sandbox.got()) != 1 {
		t.Fatalf("prod got %d, sandbox got %d", len(p), len(sandbox.got()))
	}
	var alert, ring gorushNotification
	for _, req := range p {
		n := req.Notifications[0]
		if n.PushType == "voip" {
			ring = n
		} else {
			alert = n
		}
	}
	if alert.Tokens[0] != tok("g-prod") || alert.Platform != 1 || alert.Topic != "care.firstline" ||
		alert.Title != "Hello title" || alert.Message != "Hello body" || alert.Data["type"] != "telegram_message" || alert.Priority != "high" {
		t.Errorf("alert = %+v", alert)
	}
	call, _ := ring.Data["call"].(map[string]any)
	if ring.Topic != "care.firstline.voip" || call["callId"] != "c9" || ring.Expiration == nil || *ring.Expiration != 0 {
		t.Errorf("ring = %+v", ring)
	}
	if alert.Expiration != nil {
		t.Errorf("alert without expires_in_s got expiration %d", *alert.Expiration)
	}
}

func TestGorushSenderFailures(t *testing.T) {
	failing := newFakeGorush(t, 500)
	g := newGorushSender(failing.srv.URL, "")
	n := Notification{Token: tok("x"), Environment: envProd, Kind: kindAlert, Topic: "care.firstline", Alert: &Alert{Title: "t", Body: "b"}, Priority: 10}
	if r := g.Send(context.Background(), n); r != (Result{Status: statusRetry, Reason: "gorush_500"}) {
		t.Errorf("500: %+v", r)
	}

	down := newGorushSender("http://127.0.0.1:1", "")
	if r := down.Send(context.Background(), n); r.Status != statusRetry || r.Reason != "network" {
		t.Errorf("down: %+v", r)
	}

	// No sandbox Gorush: a dev token is refused rather than sent to production.
	n.Environment = envDev
	if r := g.Send(context.Background(), n); r != (Result{Status: statusRefused, Reason: reasonSandbox}) {
		t.Errorf("dev without sandbox: %+v", r)
	}
	if len(failing.got()) != 1 {
		t.Errorf("dev item reached the production Gorush")
	}
}

func TestGorushWithoutURL(t *testing.T) {
	h := newHarness(t, map[string]string{"GATEWAY_SENDER": "gorush"})
	if hr := h.do("GET", "/health", "", nil); hr.JSON["apple_key"] != false || !strings.Contains(hr.Raw, "degraded") {
		t.Errorf("health: %s", hr.Raw)
	}
	_, key := h.addInstall("clinic", false)
	if r := h.do("POST", "/v1/push", key, pushBody(alertItem(tok("x")))); r.Code != 503 {
		t.Errorf("push: %d", r.Code)
	}
}
