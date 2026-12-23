package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// fakePortalWeb answers the portal tick route with whatever `answer` does for the n-th call.
type fakePortalWeb struct {
	*httptest.Server
	calls  atomic.Int32
	answer func(n int, w http.ResponseWriter, r *http.Request)
}

func newFakePortalWeb(t *testing.T, answer func(n int, w http.ResponseWriter, r *http.Request)) *fakePortalWeb {
	t.Helper()
	f := &fakePortalWeb{answer: answer}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := int(f.calls.Add(1))
		if r.URL.Path != portalTickPath || r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+testServiceKey {
			http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		// The contract's request is {}.
		var body map[string]any
		data, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(data, &body); err != nil || len(body) != 0 {
			http.Error(w, "tick takes {}", http.StatusBadRequest)
			return
		}
		f.answer(n, w, r)
	}))
	t.Cleanup(f.Close)
	return f
}

func testPortalTicker(url string) (*PortalTicker, *logSink, *time.Time) {
	p := NewPortalTicker(url, testServiceKey)
	sink := &logSink{}
	clock := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	p.logf = sink.logf
	p.now = func() time.Time { return clock }
	return p, sink, &clock
}

// The portal's timings are the automatic-sending ticker's (shared helpers): pin them here so a
// change there can't move the portal's without this test saying so.
func TestPortalTickTimings(t *testing.T) {
	if clampNextIn(nil) != 15*time.Second || clampNextIn(ptr(0)) != time.Second ||
		clampNextIn(ptr(3600000)) != 5*time.Minute || clampNextIn(ptr(4000)) != 4*time.Second {
		t.Errorf("clamp: want 15 s without a hint, 1 s to 5 min with one")
	}
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute, 4 * time.Minute, 5 * time.Minute, 5 * time.Minute}
	for i, w := range want {
		if got := errorWait(i + 1); got != w {
			t.Errorf("errorWait(%d) = %s, want %s", i+1, got, w)
		}
	}
	if portalTickOldWebWait != 5*time.Minute {
		t.Errorf("an older web app: wait %s, want 5m", portalTickOldWebWait)
	}
}

func TestPortalTickFollowsTheHint(t *testing.T) {
	answers := []string{
		`{"state":"on","sent":2,"waiting":3,"nextInMs":0}`,
		`{"state":"on","sent":0,"waiting":3,"nextInMs":4000}`,
		`{"state":"on","sent":0,"waiting":1,"nextInMs":3600000}`,
		`{"state":"off","sent":0,"waiting":0,"nextInMs":null}`,
		`{"state":"on","sent":0,"waiting":0}`,
	}
	want := []time.Duration{time.Second, 4 * time.Second, 5 * time.Minute, 15 * time.Second, 15 * time.Second}
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) { jsonAnswer(w, answers[n-1]) })
	p, sink, _ := testPortalTicker(web.URL + "/")
	for i := range answers {
		if got := p.Tick(context.Background()); got != want[i] {
			t.Errorf("tick %d: wait %s, want %s", i+1, got, want[i])
		}
	}
	if got := int(web.calls.Load()); got != len(answers) {
		t.Errorf("calls = %d, want %d", got, len(answers))
	}
	if sink.count("2 notice(s) sent this tick, 3 waiting") != 1 {
		t.Errorf("want one count line for the tick that sent; log:\n%s", sink.all())
	}
	if n := sink.count("Patient portal notices: on"); n != 2 {
		t.Errorf("state line for on logged %d times, want 2 (start, after off); log:\n%s", n, sink.all())
	}
}

func TestPortalTickWaitsFiveMinutesOn404(t *testing.T) {
	var gone atomic.Bool
	gone.Store(true)
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if gone.Load() {
			http.NotFound(w, r)
			return
		}
		jsonAnswer(w, `{"state":"on","sent":0,"waiting":0,"nextInMs":15000}`)
	})
	p, sink, _ := testPortalTicker(web.URL)
	for i := 0; i < 3; i++ {
		if got := p.Tick(context.Background()); got != 5*time.Minute {
			t.Fatalf("404 tick %d: wait %s, want 5m", i+1, got)
		}
	}
	if n := sink.count("no tick route"); n != 1 {
		t.Errorf("404 logged %d times, want once; log:\n%s", n, sink.all())
	}
	if h := p.Health(); h != componentNotConfigured {
		t.Errorf("health after 404 = %q, want not_configured", h)
	}
	gone.Store(false)
	if got := p.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("after the web app is updated: wait %s, want 15s", got)
	}
	if sink.count("answers the tick again") != 1 {
		t.Errorf("want a line when the route appears; log:\n%s", sink.all())
	}
}

func TestPortalTickBacksOff(t *testing.T) {
	var mode atomic.Value
	mode.Store("500")
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		switch mode.Load() {
		case "500":
			http.Error(w, "Rania Madeup: notice failed", http.StatusInternalServerError)
		case "502":
			w.WriteHeader(http.StatusBadGateway)
		case "html":
			w.Header().Set("Content-Type", "text/html")
			io.WriteString(w, "<html>Rania Madeup</html>")
		default:
			jsonAnswer(w, `{"state":"on","sent":0,"waiting":1,"nextInMs":2000}`)
		}
	})
	p, sink, _ := testPortalTicker(web.URL)
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute}
	for i, m := range []string{"500", "502", "html", "500"} {
		mode.Store(m)
		if got := p.Tick(context.Background()); got != want[i] {
			t.Errorf("failure %d (%s): wait %s, want %s", i+1, m, got, want[i])
		}
	}
	mode.Store("ok")
	if got := p.Tick(context.Background()); got != 2*time.Second {
		t.Errorf("after recovery: wait %s, want the hint 2s", got)
	}
	mode.Store("500")
	if got := p.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("new failure after a success: wait %s, want 15s again", got)
	}
	if strings.Contains(sink.all(), "Rania") {
		t.Errorf("an answer body reached the log:\n%s", sink.all())
	}
}

func TestPortalTickUnreachableAndWrongKey(t *testing.T) {
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		jsonAnswer(w, `{"state":"on","sent":0,"waiting":0,"nextInMs":15000}`)
	})
	wrong, sink, _ := testPortalTicker(web.URL)
	wrong.key = "a-different-key"
	if got := wrong.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("401: wait %s, want the first backoff 15s", got)
	}
	if sink.count("FIRSTLINE_SERVICE_KEY must match") != 1 {
		t.Errorf("401 should name the setting; log:\n%s", sink.all())
	}
	if strings.Contains(sink.all(), "a-different-key") || strings.Contains(sink.all(), testServiceKey) {
		t.Errorf("the service key reached the log:\n%s", sink.all())
	}

	url := web.URL
	web.Close()
	p, sink2, _ := testPortalTicker(url)
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute, 4 * time.Minute, 5 * time.Minute, 5 * time.Minute}
	for i, w := range want {
		if got := p.Tick(context.Background()); got != w {
			t.Errorf("unreachable %d: wait %s, want %s", i+1, got, w)
		}
	}
	if sink2.count("tick failed (connection refused)") != len(want) {
		t.Errorf("want each failure logged by its class; log:\n%s", sink2.all())
	}
	if strings.Contains(sink2.all(), url) {
		t.Errorf("the web app's address reached the log:\n%s", sink2.all())
	}
}

func TestPortalTickHealth(t *testing.T) {
	var state atomic.Value
	state.Store("on")
	var fail atomic.Bool
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if fail.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		jsonAnswer(w, fmt.Sprintf(`{"state":%q,"sent":0,"waiting":0,"nextInMs":15000}`, state.Load()))
	})
	p, _, clock := testPortalTicker(web.URL)
	if h := p.Health(); h != componentDown {
		t.Errorf("before any tick: %q, want down", h)
	}
	p.Tick(context.Background())
	if h := p.Health(); h != componentOK {
		t.Errorf("after a 2xx: %q, want ok", h)
	}
	fail.Store(true)
	*clock = clock.Add(4 * time.Minute)
	p.Tick(context.Background())
	if h := p.Health(); h != componentOK {
		t.Errorf("failing, last 2xx 4 min ago: %q, want ok", h)
	}
	*clock = clock.Add(61 * time.Second)
	if h := p.Health(); h != componentDown {
		t.Errorf("last 2xx 5 min 1 s ago: %q, want down", h)
	}
	fail.Store(false)
	state.Store("off")
	p.Tick(context.Background())
	if h := p.Health(); h != componentNotConfigured {
		t.Errorf("answer says off: %q, want not_configured", h)
	}
	var none *PortalTicker // no patient bot
	if h := none.Health(); h != componentNotConfigured {
		t.Errorf("no ticker: %q, want not_configured", h)
	}
	// Never makes the server unhealthy.
	if got := healthStatus(map[string]string{"database": componentOK, portalTickComponent: componentDown}); got != "healthy" {
		t.Errorf("portal tick down: healthStatus = %q, want healthy", got)
	}
}

func TestPortalTickRunAtOnceThenAfterEachWait(t *testing.T) {
	answers := []string{
		`{"state":"on","sent":20,"waiting":40,"nextInMs":0}`,
		`{"state":"on","sent":20,"waiting":20,"nextInMs":0}`,
		`{"state":"on","sent":20,"waiting":0,"nextInMs":15000}`,
	}
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if n > len(answers) {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		jsonAnswer(w, answers[n-1])
	})
	p, sink, _ := testPortalTicker(web.URL)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var waits []time.Duration
	p.sleep = func(ctx context.Context, d time.Duration) bool {
		waits = append(waits, d)
		if len(waits) == 4 {
			cancel()
			return false
		}
		return true
	}
	p.Run(ctx)
	want := []time.Duration{time.Second, time.Second, 15 * time.Second, 15 * time.Second}
	if fmt.Sprint(waits) != fmt.Sprint(want) {
		t.Errorf("waits = %v, want %v", waits, want)
	}
	if got := int(web.calls.Load()); got != 4 {
		t.Errorf("calls = %d, want 4 (the first at once)", got)
	}
	if sink.count("notice timer stopped") != 1 {
		t.Errorf("want a stop line; log:\n%s", sink.all())
	}
}

func TestPortalTickRunStopsDuringATick(t *testing.T) {
	started := make(chan struct{})
	web := newFakePortalWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
	})
	p, sink, _ := testPortalTicker(web.URL)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { p.Run(ctx); close(done) }()
	<-started
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Run waited for the tick after its context ended")
	}
	if sink.count("tick failed") != 0 || p.failures != 0 {
		t.Errorf("shutdown counted as a failure; log:\n%s", sink.all())
	}
}
