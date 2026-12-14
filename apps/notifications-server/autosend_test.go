package main

import (
	"context"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const testServiceKey = "test-service-key-not-real"

// logSink collects the ticker's log lines.
type logSink struct {
	mu    sync.Mutex
	lines []string
}

func (l *logSink) logf(format string, args ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = append(l.lines, fmt.Sprintf(format, args...))
}

func (l *logSink) count(sub string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	n := 0
	for _, line := range l.lines {
		if strings.Contains(line, sub) {
			n++
		}
	}
	return n
}

func (l *logSink) all() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return strings.Join(l.lines, "\n")
}

// fakeWeb answers the tick route with whatever `answer` returns for the n-th call (from 1).
type fakeWeb struct {
	*httptest.Server
	calls  atomic.Int32
	answer func(n int, w http.ResponseWriter, r *http.Request)
}

func newFakeWeb(t *testing.T, answer func(n int, w http.ResponseWriter, r *http.Request)) *fakeWeb {
	t.Helper()
	f := &fakeWeb{answer: answer}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := int(f.calls.Add(1))
		if r.URL.Path != autoSendTickPath || r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+testServiceKey {
			http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if body, _ := io.ReadAll(r.Body); len(body) != 0 {
			http.Error(w, "tick takes an empty body", http.StatusBadRequest)
			return
		}
		f.answer(n, w, r)
	}))
	t.Cleanup(f.Close)
	return f
}

func jsonAnswer(w http.ResponseWriter, body string) {
	w.Header().Set("Content-Type", "application/json")
	io.WriteString(w, body)
}

// testSender builds a ticker against url with a fake clock and a log sink.
func testSender(url string) (*AutoSender, *logSink, *time.Time) {
	a := NewAutoSender(url, testServiceKey)
	sink := &logSink{}
	clock := time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)
	a.logf = sink.logf
	a.now = func() time.Time { return clock }
	return a, sink, &clock
}

func ptr(f float64) *float64 { return &f }

func TestClampNextIn(t *testing.T) {
	cases := []struct {
		name string
		hint *float64
		want time.Duration
	}{
		{"no hint", nil, 15 * time.Second},
		{"NaN", ptr(math.NaN()), 15 * time.Second},
		{"0 = at once, still the floor", ptr(0), time.Second},
		{"below the floor", ptr(250), time.Second},
		{"negative", ptr(-5000), time.Second},
		{"in range", ptr(4000), 4 * time.Second},
		{"fraction rounds", ptr(1500.6), 1501 * time.Millisecond},
		{"at the ceiling", ptr(300000), 5 * time.Minute},
		{"above the ceiling", ptr(3600000), 5 * time.Minute},
		{"infinite", ptr(math.Inf(1)), 5 * time.Minute},
	}
	for _, c := range cases {
		if got := clampNextIn(c.hint); got != c.want {
			t.Errorf("%s: clampNextIn = %s, want %s", c.name, got, c.want)
		}
	}
}

func TestErrorWait(t *testing.T) {
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute,
		4 * time.Minute, 5 * time.Minute, 5 * time.Minute}
	for i, w := range want {
		if got := errorWait(i + 1); got != w {
			t.Errorf("errorWait(%d) = %s, want %s", i+1, got, w)
		}
	}
	if got := errorWait(100); got != 5*time.Minute {
		t.Errorf("errorWait(100) = %s, want 5m", got)
	}
}

func TestTickFollowsTheHint(t *testing.T) {
	answers := []string{
		`{"state":"on","waiting":3,"sentThisTick":1,"nextInMs":0}`,
		`{"state":"on","waiting":2,"sentThisTick":0,"nextInMs":4000}`,
		`{"state":"backing_off","waiting":2,"sentThisTick":0,"nextInMs":3600000}`,
		`{"state":"on","waiting":0,"sentThisTick":0}`,
		`{"state":"on","waiting":0,"sentThisTick":0,"nextInMs":null}`,
	}
	want := []time.Duration{time.Second, 4 * time.Second, 5 * time.Minute, 15 * time.Second, 15 * time.Second}
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) { jsonAnswer(w, answers[n-1]) })
	a, sink, _ := testSender(web.URL + "/") // a trailing slash on API_BASE_URL is fine
	for i := range answers {
		if got := a.Tick(context.Background()); got != want[i] {
			t.Errorf("tick %d: wait %s, want %s", i+1, got, want[i])
		}
	}
	if got := int(web.calls.Load()); got != len(answers) {
		t.Errorf("calls = %d, want %d", got, len(answers))
	}
	if sink.count("1 finished this tick, 3 waiting") != 1 {
		t.Errorf("want one count line for the tick that sent; log:\n%s", sink.all())
	}
	// State changes are logged once each, not every tick.
	if n := sink.count("Automatic sending: on"); n != 2 {
		t.Errorf("state line for on logged %d times, want 2 (start, after backing_off); log:\n%s", n, sink.all())
	}
}

func TestTickWaitsFiveMinutesOn404AndLogsOnce(t *testing.T) {
	var gone atomic.Bool
	gone.Store(true)
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if gone.Load() {
			http.NotFound(w, r)
			return
		}
		jsonAnswer(w, `{"state":"off","waiting":0,"sentThisTick":0,"nextInMs":15000}`)
	})
	a, sink, _ := testSender(web.URL)
	for i := 0; i < 3; i++ {
		if got := a.Tick(context.Background()); got != 5*time.Minute {
			t.Fatalf("404 tick %d: wait %s, want 5m", i+1, got)
		}
	}
	if n := sink.count("no tick route"); n != 1 {
		t.Errorf("404 logged %d times, want once; log:\n%s", n, sink.all())
	}
	if h := a.Health(); h != componentNotConfigured {
		t.Errorf("health after 404 = %q, want not_configured", h)
	}

	// The web app is updated: back to the hint, and a later 404 is logged again.
	gone.Store(false)
	if got := a.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("after update: wait %s, want 15s", got)
	}
	gone.Store(true)
	a.Tick(context.Background())
	if n := sink.count("no tick route"); n != 2 {
		t.Errorf("404 after a success logged %d times in total, want 2", n)
	}
}

func TestTickBacksOffOnErrors(t *testing.T) {
	var mode atomic.Value
	mode.Store("500")
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		switch mode.Load() {
		case "500":
			http.Error(w, "Jane Madeup failed: OpenEMR said no", http.StatusInternalServerError)
		case "502":
			w.WriteHeader(http.StatusBadGateway)
		case "html":
			w.Header().Set("Content-Type", "text/html")
			io.WriteString(w, "<html>Jane Madeup</html>")
		default:
			jsonAnswer(w, `{"state":"on","waiting":1,"sentThisTick":0,"nextInMs":2000}`)
		}
	})
	a, sink, _ := testSender(web.URL)
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute}
	modes := []string{"500", "502", "html", "500"}
	for i, m := range modes {
		mode.Store(m)
		if got := a.Tick(context.Background()); got != want[i] {
			t.Errorf("failure %d (%s): wait %s, want %s", i+1, m, got, want[i])
		}
	}
	mode.Store("ok")
	if got := a.Tick(context.Background()); got != 2*time.Second {
		t.Errorf("after recovery: wait %s, want the hint 2s", got)
	}
	mode.Store("500")
	if got := a.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("new failure after a success: wait %s, want 15s again", got)
	}
	if sink.count("answers the tick again") != 1 {
		t.Errorf("want one recovery line; log:\n%s", sink.all())
	}
	// Bodies are never logged (they could hold anything).
	if strings.Contains(sink.all(), "Jane") || strings.Contains(sink.all(), "OpenEMR said") {
		t.Errorf("an answer body reached the log:\n%s", sink.all())
	}
}

func TestTickBacksOffWhenUnreachable(t *testing.T) {
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {})
	url := web.URL
	web.Close() // nothing listens there now
	a, sink, _ := testSender(url)
	want := []time.Duration{15 * time.Second, 30 * time.Second, time.Minute, 2 * time.Minute, 4 * time.Minute, 5 * time.Minute, 5 * time.Minute}
	for i, w := range want {
		if got := a.Tick(context.Background()); got != w {
			t.Errorf("unreachable %d: wait %s, want %s", i+1, got, w)
		}
	}
	if sink.count("tick failed (connection refused)") != len(want) {
		t.Errorf("want each failure logged by error class; log:\n%s", sink.all())
	}
	if h := a.Health(); h != componentDown {
		t.Errorf("health = %q, want down", h)
	}
}

func TestTickSendsTheServiceKeyAndNeverLogsIt(t *testing.T) {
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		jsonAnswer(w, `{"state":"on","waiting":0,"sentThisTick":0,"nextInMs":15000}`)
	})
	a, _, _ := testSender(web.URL)
	if got := a.Tick(context.Background()); got != 15*time.Second {
		t.Fatalf("right key: wait %s, want 15s", got)
	}

	wrong, sink, _ := testSender(web.URL)
	wrong.key = "a-different-key"
	if got := wrong.Tick(context.Background()); got != 15*time.Second {
		t.Errorf("401: wait %s, want the first backoff 15s", got)
	}
	if sink.count("FIRSTLINE_SERVICE_KEY") != 1 {
		t.Errorf("401 should name the setting; log:\n%s", sink.all())
	}
	if strings.Contains(sink.all(), "a-different-key") || strings.Contains(sink.all(), testServiceKey) {
		t.Errorf("the service key reached the log:\n%s", sink.all())
	}
	if h := wrong.Health(); h != componentDown {
		t.Errorf("health after 401 = %q, want down", h)
	}
}

func TestHealthWords(t *testing.T) {
	var state atomic.Value
	state.Store("on")
	var fail atomic.Bool
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if fail.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		jsonAnswer(w, fmt.Sprintf(`{"state":%q,"waiting":0,"sentThisTick":0,"nextInMs":15000}`, state.Load()))
	})
	a, _, clock := testSender(web.URL)

	if h := a.Health(); h != componentDown {
		t.Errorf("before any tick: %q, want down", h)
	}
	a.Tick(context.Background())
	if h := a.Health(); h != componentOK {
		t.Errorf("after a 2xx (on): %q, want ok", h)
	}
	// Any state but off counts as running: paused, not signed in and backing off are the web
	// app's business, shown on its own card.
	for _, s := range []string{"paused", "not_signed_in", "backing_off"} {
		state.Store(s)
		a.Tick(context.Background())
		if h := a.Health(); h != componentOK {
			t.Errorf("after a 2xx (%s): %q, want ok", s, h)
		}
	}
	// A failure within 5 minutes of the last 2xx is still ok; past 5 minutes it is down.
	fail.Store(true)
	*clock = clock.Add(4 * time.Minute)
	a.Tick(context.Background())
	if h := a.Health(); h != componentOK {
		t.Errorf("failing, last 2xx 4 min ago: %q, want ok", h)
	}
	*clock = clock.Add(61 * time.Second)
	if h := a.Health(); h != componentDown {
		t.Errorf("last 2xx 5 min 1 s ago: %q, want down", h)
	}
	// Off: not_configured.
	fail.Store(false)
	state.Store("off")
	a.Tick(context.Background())
	if h := a.Health(); h != componentNotConfigured {
		t.Errorf("answer says off: %q, want not_configured", h)
	}
	var none *AutoSender
	if h := none.Health(); h != componentNotConfigured {
		t.Errorf("no ticker: %q, want not_configured", h)
	}
}

func TestHealthStatusIgnoresAutoSend(t *testing.T) {
	cases := []struct {
		name       string
		components map[string]string
		want       string
	}{
		{"web app unreachable", map[string]string{"database": componentOK, autoSendComponent: componentDown}, "healthy"},
		{"auto send ok", map[string]string{"database": componentOK, autoSendComponent: componentOK}, "healthy"},
		{"auto send off", map[string]string{"database": componentOK, autoSendComponent: componentNotConfigured}, "healthy"},
		{"another part down", map[string]string{"database": componentDown, autoSendComponent: componentOK}, "unhealthy"},
	}
	for _, c := range cases {
		if got := healthStatus(c.components); got != c.want {
			t.Errorf("%s: healthStatus = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestRunTicksAtOnceThenAfterEachWait(t *testing.T) {
	answers := []string{
		`{"state":"on","waiting":2,"sentThisTick":1,"nextInMs":0}`,
		`{"state":"on","waiting":1,"sentThisTick":1,"nextInMs":0}`,
		`{"state":"on","waiting":0,"sentThisTick":1,"nextInMs":15000}`,
	}
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		if n > len(answers) {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		jsonAnswer(w, answers[n-1])
	})
	a, sink, _ := testSender(web.URL)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var waits []time.Duration
	a.sleep = func(ctx context.Context, d time.Duration) bool {
		waits = append(waits, d)
		if len(waits) == 4 {
			cancel()
			return false
		}
		return true
	}
	a.Run(ctx)
	want := []time.Duration{time.Second, time.Second, 15 * time.Second, 15 * time.Second}
	if fmt.Sprint(waits) != fmt.Sprint(want) {
		t.Errorf("waits = %v, want %v", waits, want)
	}
	if got := int(web.calls.Load()); got != 4 {
		t.Errorf("calls = %d, want 4 (the first at once)", got)
	}
	if sink.count("ticker stopped") != 1 {
		t.Errorf("want a stop line; log:\n%s", sink.all())
	}
}

func TestRunStopsWhileWaiting(t *testing.T) {
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		jsonAnswer(w, `{"state":"on","waiting":0,"sentThisTick":0,"nextInMs":300000}`)
	})
	a, _, _ := testSender(web.URL)
	a.sleep = sleepCtx // the real one: a 5-minute wait
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { a.Run(ctx); close(done) }()
	waitFor(t, func() bool { return web.calls.Load() == 1 })
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Run kept going after its context ended")
	}
}

func TestRunStopsDuringATick(t *testing.T) {
	started := make(chan struct{})
	web := newFakeWeb(t, func(n int, w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done() // a tick that takes its time
	})
	a, sink, _ := testSender(web.URL)
	a.sleep = sleepCtx
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { a.Run(ctx); close(done) }()
	<-started
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Run waited for the tick after its context ended")
	}
	// Shutting down is not a failure of the web app.
	if sink.count("tick failed") != 0 || a.failures != 0 {
		t.Errorf("shutdown counted as a failure; log:\n%s", sink.all())
	}
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("condition not met in 2 s")
		}
		time.Sleep(5 * time.Millisecond)
	}
}
