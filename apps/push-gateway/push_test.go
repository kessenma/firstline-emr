package main

import (
	"fmt"
	"math/rand"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestPushSentAlert(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	token := tok("sent")

	item := alertItem(token)
	item["collapse_id"] = "thread-1"
	item["expires_in_s"] = 3600
	got := results(t, h.do("POST", "/v1/push", key, pushBody(item)))
	if len(got) != 1 || got[0] != (Result{Status: statusSent}) {
		t.Fatalf("results = %+v", got)
	}
	req, ok := h.prod.find(token)
	if !ok {
		t.Fatal("fake Apple got nothing")
	}
	if req.Proto != 2 {
		t.Errorf("proto = %d, want HTTP/2", req.Proto)
	}
	if req.Topic != "care.firstline" || req.PushType != "alert" || req.Priority != "10" || req.CollapseID != "thread-1" {
		t.Errorf("headers = %+v", req)
	}
	if !strings.HasPrefix(req.Auth, "bearer ") {
		t.Errorf("no provider token sent")
	}
	exp, _ := strconv.ParseInt(req.Expiration, 10, 64)
	if d := time.Until(time.Unix(exp, 0)); d < 3500*time.Second || d > 3700*time.Second {
		t.Errorf("expiration %q is not about an hour away", req.Expiration)
	}
	aps, _ := req.Body["aps"].(map[string]any)
	alert, _ := aps["alert"].(map[string]any)
	if alert["title"] != "Hello title" || alert["body"] != "Hello body" || aps["sound"] != "default" || aps["badge"] != float64(1) {
		t.Errorf("aps = %v", aps)
	}
	if req.Body["type"] != "telegram_message" || req.Body["targetPath"] != "/messages/abc" {
		t.Errorf("data keys not at top level: %v", req.Body)
	}
	if len(h.sandbox.requests()) != 0 {
		t.Error("prod item went to the sandbox")
	}
}

func TestPushPriorityNormal(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	item := alertItem(tok("normal"))
	item["priority"] = "normal"
	results(t, h.do("POST", "/v1/push", key, pushBody(item)))
	req, _ := h.prod.find(tok("normal"))
	if req.Priority != "5" {
		t.Errorf("priority = %q, want 5", req.Priority)
	}
}

func TestPushDeadReasons(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	cases := []appleAnswer{
		{Status: 410, Reason: "Unregistered"},
		{Status: 400, Reason: "BadDeviceToken"},
		{Status: 400, Reason: "DeviceTokenNotForTopic"},
		{Status: 410, Reason: "ExpiredToken"},
	}
	var items []map[string]any
	for _, c := range cases {
		token := tok("dead-" + c.Reason)
		h.prod.answer(token, c)
		items = append(items, alertItem(token))
	}
	got := results(t, h.do("POST", "/v1/push", key, pushBody(items...)))
	for i, c := range cases {
		if got[i] != (Result{Status: statusDead, Reason: c.Reason}) {
			t.Errorf("%s: got %+v", c.Reason, got[i])
		}
	}
}

func TestPushRetry(t *testing.T) {
	old := perItemTimeout
	perItemTimeout = 300 * time.Millisecond
	t.Cleanup(func() { perItemTimeout = old })

	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	cases := []struct {
		answer appleAnswer
		reason string
	}{
		{appleAnswer{Status: 429, Reason: "TooManyRequests"}, "TooManyRequests"},
		{appleAnswer{Status: 500, Reason: "InternalServerError"}, "InternalServerError"},
		{appleAnswer{Status: 503, Reason: "ServiceUnavailable"}, "ServiceUnavailable"},
		{appleAnswer{Status: 502}, "apple_502"},
		{appleAnswer{Delay: 2 * time.Second}, "timeout"},
	}
	var items []map[string]any
	for i, c := range cases {
		token := tok(fmt.Sprintf("retry-%d", i))
		h.prod.answer(token, c.answer)
		items = append(items, alertItem(token))
	}
	got := results(t, h.do("POST", "/v1/push", key, pushBody(items...)))
	for i, c := range cases {
		if got[i] != (Result{Status: statusRetry, Reason: c.reason}) {
			t.Errorf("case %d: got %+v, want retry %s", i, got[i], c.reason)
		}
	}
}

func TestPushRetryOnNetworkError(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	h.prod.srv.Close()
	got := results(t, h.do("POST", "/v1/push", key, pushBody(alertItem(tok("net")))))
	if got[0] != (Result{Status: statusRetry, Reason: "network"}) {
		t.Fatalf("got %+v", got[0])
	}
}

func TestPushRefused(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)

	// Topic not on the allow-list: every item refused, nothing sent.
	body := pushBody(alertItem(tok("t1")), alertItem(tok("t2")))
	body["topic"] = "com.fajr.emr"
	got := results(t, h.do("POST", "/v1/push", key, body))
	for _, r := range got {
		if r != (Result{Status: statusRefused, Reason: reasonTopic}) {
			t.Errorf("topic: got %+v", r)
		}
	}

	dev := alertItem(tok("dev"))
	dev["environment"] = "dev"
	android := alertItem(tok("android"))
	android["platform"] = "android"
	appleRefuses := tok("apple-refuses")
	h.prod.answer(appleRefuses, appleAnswer{Status: 400, Reason: "BadTopic"})

	bad := func(mutate func(map[string]any)) map[string]any {
		it := alertItem(tok("bad"))
		mutate(it)
		return it
	}
	items := []map[string]any{
		dev,
		android,
		alertItem(appleRefuses),
		bad(func(m map[string]any) { m["token"] = "not-hex!" }),
		bad(func(m map[string]any) { m["token"] = "abc" }),
		bad(func(m map[string]any) { m["data"] = map[string]any{"n": 5} }),
		bad(func(m map[string]any) { delete(m, "alert") }),
		bad(func(m map[string]any) { m["collapse_id"] = strings.Repeat("c", 65) }),
		bad(func(m map[string]any) { m["data"] = map[string]string{"aps": "x"} }),
		bad(func(m map[string]any) { m["environment"] = "staging" }),
		bad(func(m map[string]any) { m["kind"] = "silent" }),
		bad(func(m map[string]any) { m["priority"] = "urgent" }),
		bad(func(m map[string]any) { m["expires_in_s"] = -1 }),
		bad(func(m map[string]any) { m["kind"] = "voip" }), // voip with an alert
	}
	want := []Result{
		{Status: statusRefused, Reason: reasonSandbox},
		{Status: statusRefused, Reason: reasonPlatform},
		{Status: statusRefused, Reason: "BadTopic"},
	}
	for len(want) < len(items) {
		want = append(want, Result{Status: statusRefused, Reason: reasonBadItem})
	}
	got = results(t, h.do("POST", "/v1/push", key, pushBody(items...)))
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("item %d: got %+v, want %+v", i, got[i], want[i])
		}
	}
	if len(h.sandbox.requests()) != 0 {
		t.Error("a refused sandbox item reached the sandbox")
	}
	if n := len(h.prod.requests()); n != 1 {
		t.Errorf("Apple got %d requests, want only the BadTopic one", n)
	}
}

func TestPushSandboxAllowed(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("test-server", true)
	dev := alertItem(tok("dev-ok"))
	dev["environment"] = "dev"
	got := results(t, h.do("POST", "/v1/push", key, pushBody(dev)))
	if got[0].Status != statusSent {
		t.Fatalf("got %+v", got[0])
	}
	if _, ok := h.sandbox.find(tok("dev-ok")); !ok {
		t.Error("dev item did not go to the sandbox")
	}
	if len(h.prod.requests()) != 0 {
		t.Error("dev item went to production")
	}
}

func TestPushVoip(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	token := tok("voip")
	item := map[string]any{
		"token": token, "environment": "prod", "kind": "voip", "platform": "ios",
		"data":     map[string]string{"callId": "c1", "event": "ring", "callerName": "Dr A"},
		"priority": "normal",
		// What the web side sends for a ring: try once, don't store.
		"expires_in_s": 0,
	}
	got := results(t, h.do("POST", "/v1/push", key, pushBody(item)))
	if got[0].Status != statusSent {
		t.Fatalf("got %+v", got[0])
	}
	req, _ := h.prod.find(token)
	if req.PushType != "voip" || req.Topic != "care.firstline.voip" || req.Priority != "10" {
		t.Errorf("headers = %+v", req)
	}
	if req.Expiration != "0" {
		t.Errorf("apns-expiration = %q, want 0", req.Expiration)
	}
	call, _ := req.Body["call"].(map[string]any)
	if call["callId"] != "c1" || call["event"] != "ring" {
		t.Errorf("payload = %v", req.Body)
	}
	if _, ok := req.Body["aps"]; ok {
		t.Error("a ring carries no aps")
	}
}

func TestPushExpiration(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	ring := func(token string) map[string]any {
		return map[string]any{"token": token, "kind": "voip", "data": map[string]string{"callId": "c", "event": "ring"}}
	}
	cases := []struct {
		name string
		item map[string]any
		set  func(map[string]any)
		want string // "" = no header, "0", or "hour" = about now + 3600
	}{
		{"alert, missing", alertItem(tok("exp-a-missing")), func(map[string]any) {}, ""},
		{"alert, 0", alertItem(tok("exp-a-zero")), func(m map[string]any) { m["expires_in_s"] = 0 }, "0"},
		{"alert, 3600", alertItem(tok("exp-a-hour")), func(m map[string]any) { m["expires_in_s"] = 3600 }, "hour"},
		{"ring, missing", ring(tok("exp-r-missing")), func(map[string]any) {}, ""},
		{"ring, 0", ring(tok("exp-r-zero")), func(m map[string]any) { m["expires_in_s"] = 0 }, "0"},
		{"ring, 3600", ring(tok("exp-r-hour")), func(m map[string]any) { m["expires_in_s"] = 3600 }, "hour"},
	}
	var items []map[string]any
	for _, c := range cases {
		c.set(c.item)
		items = append(items, c.item)
	}
	for i, r := range results(t, h.do("POST", "/v1/push", key, pushBody(items...))) {
		if r.Status != statusSent {
			t.Fatalf("%s: %+v", cases[i].name, r)
		}
	}
	for _, c := range cases {
		req, ok := h.prod.find(c.item["token"].(string))
		if !ok {
			t.Fatalf("%s: not sent", c.name)
		}
		switch c.want {
		case "hour":
			exp, err := strconv.ParseInt(req.Expiration, 10, 64)
			if d := time.Until(time.Unix(exp, 0)); err != nil || d < 3500*time.Second || d > 3700*time.Second {
				t.Errorf("%s: apns-expiration %q is not about an hour away", c.name, req.Expiration)
			}
		default:
			if req.Expiration != c.want {
				t.Errorf("%s: apns-expiration %q, want %q", c.name, req.Expiration, c.want)
			}
		}
	}
}

func TestPushAuth(t *testing.T) {
	h := newHarness(t, nil)
	in, key := h.addInstall("clinic", false)
	body := pushBody(alertItem(tok("a")))

	for name, k := range map[string]string{"none": "", "unknown": "fpg_" + strings.Repeat("x", 10)} {
		r := h.do("POST", "/v1/push", k, body)
		if r.Code != 401 || r.JSON["error"] != "key" {
			t.Errorf("%s key: %d %s", name, r.Code, r.Raw)
		}
	}
	if r := h.do("POST", "/v1/push", key, body); r.Code != 200 {
		t.Fatalf("good key: %d", r.Code)
	}
	if err := h.srv.registry.Revoke(in.ID); err != nil {
		t.Fatal(err)
	}
	if r := h.do("POST", "/v1/push", key, body); r.Code != 401 {
		t.Errorf("revoked key: %d", r.Code)
	}
	if r := h.do("GET", "/v1/whoami", key, nil); r.Code != 401 {
		t.Errorf("revoked key on whoami: %d", r.Code)
	}
}

func TestPushLimitsAndBadBodies(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)

	items := make([]map[string]any, 501)
	for i := range items {
		items[i] = alertItem(tok(strconv.Itoa(i)))
	}
	r := h.do("POST", "/v1/push", key, pushBody(items...))
	if r.Code != 413 || r.JSON["error"] != "too_many_items" {
		t.Errorf("501 items: %d %s", r.Code, r.Raw)
	}
	if len(h.prod.requests()) != 0 {
		t.Error("an oversize batch was partly sent")
	}

	for name, body := range map[string]any{
		"not json":   "{",
		"no items":   map[string]any{"topic": "care.firstline", "items": []any{}},
		"no topic":   map[string]any{"items": []any{alertItem(tok("x"))}},
		"items type": map[string]any{"topic": "care.firstline", "items": "x"},
		"over 1 MB":  `{"topic":"care.firstline","items":[{"token":"` + strings.Repeat("a", 1<<20) + `"}]}`,
	} {
		r := h.do("POST", "/v1/push", key, body)
		if r.Code != 400 || r.JSON["error"] != "bad_request" {
			t.Errorf("%s: %d %s", name, r.Code, r.Raw)
		}
	}
}

func TestPushWithoutAppleKey(t *testing.T) {
	h := newHarness(t, map[string]string{"APNS_KEY_BASE64": ""})
	_, key := h.addInstall("clinic", false)
	r := h.do("POST", "/v1/push", key, pushBody(alertItem(tok("x"))))
	if r.Code != 503 || r.JSON["error"] != "apple_key" {
		t.Errorf("push: %d %s", r.Code, r.Raw)
	}
	hr := h.do("GET", "/health", "", nil)
	if hr.Code != 200 || hr.JSON["status"] != "degraded" || hr.JSON["apple_key"] != false {
		t.Errorf("health: %d %s", hr.Code, hr.Raw)
	}
	// The key is still checked first.
	if r := h.do("POST", "/v1/push", "", pushBody(alertItem(tok("x")))); r.Code != 401 {
		t.Errorf("no key: %d", r.Code)
	}
}

func TestPushOrderWithConcurrency(t *testing.T) {
	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	rng := rand.New(rand.NewSource(7))
	items := make([]map[string]any, maxItems)
	want := make([]Result, maxItems)
	for i := range items {
		token := tok("order-" + strconv.Itoa(i))
		delay := time.Duration(rng.Intn(15)) * time.Millisecond
		switch i % 3 {
		case 0:
			h.prod.answer(token, appleAnswer{Delay: delay})
			want[i] = Result{Status: statusSent}
		case 1:
			h.prod.answer(token, appleAnswer{Status: 410, Reason: "Unregistered", Delay: delay})
			want[i] = Result{Status: statusDead, Reason: "Unregistered"}
		case 2:
			h.prod.answer(token, appleAnswer{Status: 429, Reason: "TooManyRequests", Delay: delay})
			want[i] = Result{Status: statusRetry, Reason: "TooManyRequests"}
		}
		items[i] = alertItem(token)
	}
	start := time.Now()
	got := results(t, h.do("POST", "/v1/push", key, pushBody(items...)))
	elapsed := time.Since(start)
	if len(got) != maxItems {
		t.Fatalf("got %d results", len(got))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("item %d: got %+v, want %+v", i, got[i], want[i])
		}
	}
	// One by one this would take about 500 * 7 ms = 3.5 s.
	if elapsed > 2*time.Second {
		t.Errorf("500 items took %s; they don't seem to run concurrently", elapsed)
	}
	t.Logf("500 items in %s", elapsed)
}

func TestPushBatchDeadline(t *testing.T) {
	old := batchTimeout
	batchTimeout = 300 * time.Millisecond
	t.Cleanup(func() { batchTimeout = old })

	h := newHarness(t, nil)
	_, key := h.addInstall("clinic", false)
	items := make([]map[string]any, 64)
	for i := range items {
		token := tok("slow-" + strconv.Itoa(i))
		h.prod.answer(token, appleAnswer{Delay: 5 * time.Second})
		items[i] = alertItem(token)
	}
	start := time.Now()
	got := results(t, h.do("POST", "/v1/push", key, pushBody(items...)))
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("request took %s despite the batch deadline", d)
	}
	for i, r := range got {
		if r != (Result{Status: statusRetry, Reason: "timeout"}) {
			t.Fatalf("item %d: %+v", i, r)
		}
	}
	// Only the first round of workers reached Apple.
	if n := len(h.prod.requests()); n > sendWorkers {
		t.Errorf("%d sends started after the deadline was near", n)
	}
}

func TestHealth(t *testing.T) {
	h := newHarness(t, nil)
	r := h.do("GET", "/health", "", nil)
	if r.Code != 200 || r.JSON["status"] != "ok" || r.JSON["apple_key"] != true ||
		r.JSON["mode"] != "registry" || r.JSON["sender"] != "apns" || r.JSON["version"] != "dev" {
		t.Errorf("health: %d %s", r.Code, r.Raw)
	}
	if len(r.JSON) != 5 {
		t.Errorf("health has extra fields: %s", r.Raw)
	}
	if r := h.do("GET", "/nope", "", nil); r.Code != 404 || r.JSON["error"] != "not_found" {
		t.Errorf("unknown route: %d %s", r.Code, r.Raw)
	}
}

func TestWhoami(t *testing.T) {
	h := newHarness(t, map[string]string{"APNS_TOPICS": "care.firstline, care.firstline.beta"})
	in, key := h.addInstall("clinic", true)
	r := h.do("GET", "/v1/whoami", key, nil)
	if r.Code != 200 || r.JSON["install_id"] != in.ID || r.JSON["name"] != "clinic" ||
		r.JSON["address"] != nil || r.JSON["sandbox_allowed"] != true || r.JSON["mode"] != "registry" {
		t.Errorf("whoami: %d %s", r.Code, r.Raw)
	}
	topics, _ := r.JSON["topics"].([]any)
	if len(topics) != 2 || topics[1] != "care.firstline.beta" {
		t.Errorf("topics = %v", topics)
	}
}

func TestMapAPNsResponse(t *testing.T) {
	cases := []struct {
		code   int
		reason string
		want   Result
	}{
		{200, "", Result{Status: statusSent}},
		{410, "Unregistered", Result{Status: statusDead, Reason: "Unregistered"}},
		{410, "ExpiredToken", Result{Status: statusDead, Reason: "ExpiredToken"}},
		{403, "InvalidProviderToken", Result{Status: statusRefused, Reason: "InvalidProviderToken"}},
		{413, "PayloadTooLarge", Result{Status: statusRefused, Reason: "PayloadTooLarge"}},
		{429, "", Result{Status: statusRetry, Reason: "apple_429"}},
		{500, "", Result{Status: statusRetry, Reason: "apple_500"}},
	}
	for _, c := range cases {
		if got := mapAPNsResponse(c.code, c.reason); got != c.want {
			t.Errorf("%d %s: got %+v, want %+v", c.code, c.reason, got, c.want)
		}
	}
}
