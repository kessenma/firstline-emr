package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// Test keys, tokens and install keys are all made at run time: no long
// random-looking literals in the repo.

// newP8 makes an ECDSA P-256 key and returns it as base64 of a .p8 PEM, the
// shape APNS_KEY_BASE64 holds.
func newP8(t *testing.T) string {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	p := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
	return base64.StdEncoding.EncodeToString(p)
}

// tok makes a 64-character hex device token from a label.
func tok(label string) string {
	sum := sha256.Sum256([]byte("token:" + label))
	return hex.EncodeToString(sum[:])
}

// ---- fake Apple push service (HTTP/2 over TLS) ----

type appleReq struct {
	Token      string
	Proto      int
	Topic      string
	PushType   string
	Priority   string
	Expiration string
	CollapseID string
	Auth       string
	Body       map[string]any
}

type appleAnswer struct {
	Status int
	Reason string
	Delay  time.Duration
}

type fakeApple struct {
	srv     *httptest.Server
	mu      sync.Mutex
	reqs    []appleReq
	answers map[string]appleAnswer
}

func newFakeApple(t *testing.T) *fakeApple {
	t.Helper()
	f := &fakeApple{answers: map[string]appleAnswer{}}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(f.serve))
	srv.EnableHTTP2 = true
	srv.StartTLS()
	f.srv = srv
	t.Cleanup(srv.Close)
	return f
}

func (f *fakeApple) answer(token string, a appleAnswer) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.answers[token] = a
}

func (f *fakeApple) serve(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimPrefix(r.URL.Path, "/3/device/")
	body, _ := io.ReadAll(r.Body)
	var parsed map[string]any
	_ = json.Unmarshal(body, &parsed)
	f.mu.Lock()
	f.reqs = append(f.reqs, appleReq{
		Token:      token,
		Proto:      r.ProtoMajor,
		Topic:      r.Header.Get("apns-topic"),
		PushType:   r.Header.Get("apns-push-type"),
		Priority:   r.Header.Get("apns-priority"),
		Expiration: r.Header.Get("apns-expiration"),
		CollapseID: r.Header.Get("apns-collapse-id"),
		Auth:       r.Header.Get("authorization"),
		Body:       parsed,
	})
	a, ok := f.answers[token]
	f.mu.Unlock()
	if ok && a.Delay > 0 {
		select {
		case <-time.After(a.Delay):
		case <-r.Context().Done():
			return
		}
	}
	w.Header().Set("apns-id", "fake-id")
	if !ok || a.Status == 0 || a.Status == 200 {
		w.WriteHeader(200)
		return
	}
	w.WriteHeader(a.Status)
	fmt.Fprintf(w, `{"reason":%q}`, a.Reason)
}

func (f *fakeApple) requests() []appleReq {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]appleReq(nil), f.reqs...)
}

func (f *fakeApple) find(token string) (appleReq, bool) {
	for _, r := range f.requests() {
		if r.Token == token {
			return r, true
		}
	}
	return appleReq{}, false
}

// ---- harness ----

type harness struct {
	t       *testing.T
	cfg     Config
	srv     *Server
	h       http.Handler
	prod    *fakeApple
	sandbox *fakeApple
	dir     string
}

// newHarness builds a server through loadConfig, like main does, with the
// Apple clients pointed at two fakes. extra overrides env values ("" unsets).
func newHarness(t *testing.T, extra map[string]string) *harness {
	t.Helper()
	dir := t.TempDir()
	env := map[string]string{
		"APNS_KEY_BASE64":  newP8(t),
		"APNS_KEY_ID":      "KEYID1",
		"APNS_TEAM_ID":     "TEAM1",
		"GATEWAY_DATA_DIR": dir,
	}
	for k, v := range extra {
		env[k] = v
	}
	cfg, err := loadConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatalf("config: %v", err)
	}
	srv, err := newServer(cfg)
	if err != nil {
		t.Fatalf("server: %v", err)
	}
	hs := &harness{t: t, cfg: cfg, srv: srv, h: srv.Handler(), dir: dir}
	if as, ok := srv.sender.(*apnsSender); ok {
		hs.prod = newFakeApple(t)
		hs.sandbox = newFakeApple(t)
		as.prod.Host, as.prod.HTTPClient = hs.prod.srv.URL, hs.prod.srv.Client()
		as.sandbox.Host, as.sandbox.HTTPClient = hs.sandbox.srv.URL, hs.sandbox.srv.Client()
		withExpireNow(as.prod)
		withExpireNow(as.sandbox)
	}
	return hs
}

type resp struct {
	Code   int
	Header http.Header
	Raw    string
	JSON   map[string]any
}

func (h *harness) do(method, path, key string, body any, remote ...string) resp {
	h.t.Helper()
	var rd io.Reader
	switch b := body.(type) {
	case nil:
	case string:
		rd = strings.NewReader(b)
	case []byte:
		rd = bytes.NewReader(b)
	default:
		j, err := json.Marshal(b)
		if err != nil {
			h.t.Fatal(err)
		}
		rd = bytes.NewReader(j)
	}
	req := httptest.NewRequest(method, path, rd)
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	req.RemoteAddr = "198.51.100.7:4000"
	if len(remote) > 0 {
		req.RemoteAddr = remote[0]
	}
	if len(remote) > 1 {
		req.Header.Set("X-Forwarded-For", remote[1])
	}
	rec := httptest.NewRecorder()
	h.h.ServeHTTP(rec, req)
	out := resp{Code: rec.Code, Header: rec.Header(), Raw: rec.Body.String()}
	_ = json.Unmarshal(rec.Body.Bytes(), &out.JSON)
	return out
}

// addInstall registers an install through the registry (as the CLI does).
func (h *harness) addInstall(name string, sandbox bool) (Install, string) {
	h.t.Helper()
	in, key, err := h.srv.registry.Add(name, nil)
	if err != nil {
		h.t.Fatal(err)
	}
	if sandbox {
		if err := h.srv.registry.SetSandbox(in.ID, true); err != nil {
			h.t.Fatal(err)
		}
	}
	return in, key
}

func alertItem(token string) map[string]any {
	return map[string]any{
		"token":       token,
		"environment": "prod",
		"kind":        "alert",
		"platform":    "ios",
		"alert":       map[string]any{"title": "Hello title", "body": "Hello body", "sound": "default", "badge": 1},
		"data":        map[string]string{"type": "telegram_message", "targetPath": "/messages/abc"},
	}
}

func pushBody(items ...map[string]any) map[string]any {
	return map[string]any{"topic": "care.firstline", "items": items}
}

// results reads the results array of a /v1/push answer.
func results(t *testing.T, r resp) []Result {
	t.Helper()
	if r.Code != 200 {
		t.Fatalf("push: status %d, body %s", r.Code, r.Raw)
	}
	var out struct {
		Results []Result `json:"results"`
	}
	if err := json.Unmarshal([]byte(r.Raw), &out); err != nil {
		t.Fatal(err)
	}
	return out.Results
}
