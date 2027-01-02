package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-telegram/bot"
)

// Outbox tests run against a real Postgres with the web app's schema and a
// fake Telegram Bot API. They are skipped unless TEST_DATABASE_URL is set to a
// throwaway database whose name contains "test":
//
//	TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/stafftest?sslmode=disable go test ./...
//
// The tables they touch are emptied first.

const (
	testBotID   = int64(777)
	testUserA   = "bbbbbbbb-0000-0000-0000-00000000000a"
	testUserB   = "bbbbbbbb-0000-0000-0000-00000000000b"
	testChatA   = int64(5001)
	testChatB   = int64(5002)
	testPending = "bbbbbbbb-0000-0000-0000-00000000000c"
)

// fakeTelegram records requests and answers with a queued response per method.
type fakeTelegram struct {
	mu        sync.Mutex
	requests  []fakeRequest
	responses map[string][]string // method -> queued JSON responses
	nextID    int
}

type fakeRequest struct {
	Method string
	Body   map[string]any
}

func (f *fakeTelegram) queue(method, response string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.responses[method] = append(f.responses[method], response)
}

func (f *fakeTelegram) sent(method string) []fakeRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []fakeRequest
	for _, r := range f.requests {
		if r.Method == method {
			out = append(out, r)
		}
	}
	return out
}

func (f *fakeTelegram) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Path, "/")
	method := parts[len(parts)-1]
	body := map[string]any{}
	if err := r.ParseMultipartForm(1 << 20); err == nil {
		for k, v := range r.MultipartForm.Value {
			body[k] = v[0]
		}
	} else {
		data, _ := io.ReadAll(r.Body)
		json.Unmarshal(data, &body)
	}

	f.mu.Lock()
	f.requests = append(f.requests, fakeRequest{Method: method, Body: body})
	var resp string
	if q := f.responses[method]; len(q) > 0 {
		resp = q[0]
		f.responses[method] = q[1:]
	} else {
		f.nextID++
		resp = fmt.Sprintf(`{"ok":true,"result":{"message_id":%d,"date":0,"chat":{"id":1,"type":"private"}}}`, f.nextID)
		if method == "deleteMessage" {
			resp = `{"ok":true,"result":true}`
		}
	}
	f.mu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, resp)
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	if !strings.Contains(url, "test") {
		t.Fatal("TEST_DATABASE_URL must name a throwaway database containing \"test\"")
	}
	db, err := sql.Open("postgres", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })

	mustExec(t, db, `DELETE FROM notification_deliveries`)
	mustExec(t, db, `DELETE FROM staff_bot_links`)
	mustExec(t, db, `DELETE FROM staff_bot_settings`)
	mustExec(t, db, `DELETE FROM users WHERE id IN ($1, $2, $3)`, testUserA, testUserB, testPending)
	mustExec(t, db, `INSERT INTO users (id, email, first_name, last_name, account_type, authorized) VALUES
		($1, 'a@outbox.test', 'A', 'Test', 'Clinician', true),
		($2, 'b@outbox.test', 'B', 'Test', 'Clinician', true),
		($3, 'c@outbox.test', 'C', 'Pending', 'Clinician', NULL)`, testUserA, testUserB, testPending)
	mustExec(t, db, `INSERT INTO staff_bot_settings (id, enabled, bot_id) VALUES (1, true, $1)`, testBotID)
	link(t, db, testUserA, testChatA, "active")
	link(t, db, testUserB, testChatB, "active")
	return db
}

func mustExec(t *testing.T, db *sql.DB, q string, args ...any) {
	t.Helper()
	if _, err := db.Exec(q, args...); err != nil {
		t.Fatalf("%s: %v", strings.Fields(q)[0], err)
	}
}

func link(t *testing.T, db *sql.DB, userID string, chatID int64, status string) {
	t.Helper()
	mustExec(t, db, `INSERT INTO staff_bot_links (user_id, telegram_user_id, chat_id, bot_id, status)
		VALUES ($1, $2, $2, $3, $4)`, userID, chatID, testBotID, status)
}

type enqueueOpts struct {
	kind, text, button string
	priority           int
	expiresIn          time.Duration
	chatID             int64
}

func enqueue(t *testing.T, db *sql.DB, userID string, o enqueueOpts) string {
	t.Helper()
	if o.kind == "" {
		o.kind = "message"
	}
	if o.text == "" {
		o.text = "New internal message"
	}
	if o.expiresIn == 0 {
		o.expiresIn = time.Hour
	}
	if o.priority == 0 {
		o.priority = 1
	}
	if o.kind == "call_invite" {
		o.priority = 0
	}
	var id string
	err := db.QueryRow(`INSERT INTO notification_deliveries
		(user_id, kind, text, button_url, priority, expires_at, chat_id)
		VALUES ($1, $2, $3, NULLIF($4, ''), $5, now() + make_interval(secs => $6), NULLIF($7, 0)) RETURNING id`,
		userID, o.kind, o.text, o.button, o.priority, o.expiresIn.Seconds(), o.chatID).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func newTestOutbox(t *testing.T, db *sql.DB) (*Outbox, *fakeTelegram) {
	t.Helper()
	fake := &fakeTelegram{responses: map[string][]string{}}
	srv := httptest.NewServer(fake)
	t.Cleanup(srv.Close)
	b, err := bot.New("123:test", bot.WithServerURL(srv.URL), bot.WithSkipGetMe())
	if err != nil {
		t.Fatal(err)
	}
	// The limiter runs on a fake clock that sleeping advances, so pauses are
	// instant but still observable. The database still uses real time.
	clock := &fakeClock{t: time.Now()}
	o := NewOutbox(db, b, NewRateLimiter(25, clock.now), func() int64 { return testBotID })
	o.sleep = func(_ context.Context, d time.Duration) bool {
		o.slept = append(o.slept, d)
		clock.advance(d)
		return true
	}
	return o, fake
}

type rowState struct {
	Status, DropReason, LastError string
	Text                          sql.NullString
	Attempts                      int
	MessageID                     sql.NullInt64
	NextAttemptIn                 time.Duration
}

func state(t *testing.T, db *sql.DB, id string) rowState {
	t.Helper()
	var s rowState
	var secs float64
	err := db.QueryRow(`SELECT status, COALESCE(drop_reason, ''), COALESCE(last_error, ''), text, attempts,
		provider_message_id, EXTRACT(EPOCH FROM next_attempt_at - now())
		FROM notification_deliveries WHERE id = $1`, id).
		Scan(&s.Status, &s.DropReason, &s.LastError, &s.Text, &s.Attempts, &s.MessageID, &secs)
	if err != nil {
		t.Fatal(err)
	}
	s.NextAttemptIn = time.Duration(secs * float64(time.Second))
	return s
}

func linkStatus(t *testing.T, db *sql.DB, userID string) string {
	t.Helper()
	var s string
	if err := db.QueryRow(`SELECT status FROM staff_bot_links WHERE user_id = $1`, userID).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestOutboxSendsAndForgetsText(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	id := enqueue(t, db, testUserA, enqueueOpts{button: "https://emr.example.org/go/x"})

	if n := o.Drain(context.Background()); n != 1 {
		t.Fatalf("drained %d, want 1", n)
	}
	s := state(t, db, id)
	if s.Status != "sent" || s.Text.Valid || !s.MessageID.Valid {
		t.Fatalf("got %+v, want sent with text cleared and a message id", s)
	}
	reqs := fake.sent("sendMessage")
	if len(reqs) != 1 {
		t.Fatalf("%d sendMessage calls, want 1", len(reqs))
	}
	body := reqs[0].Body
	if fmt.Sprint(body["chat_id"]) != fmt.Sprint(testChatA) {
		t.Errorf("chat_id %v, want %d", body["chat_id"], testChatA)
	}
	if fmt.Sprint(body["protect_content"]) != "true" {
		t.Errorf("protect_content %v, want true", body["protect_content"])
	}
	if !strings.Contains(fmt.Sprint(body["reply_markup"]), "https://emr.example.org/go/x") {
		t.Errorf("reply_markup %v, want the button URL", body["reply_markup"])
	}
}

func TestOutboxCallInviteJumpsTheQueue(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	for i := 0; i < 3; i++ {
		enqueue(t, db, testUserA, enqueueOpts{kind: "admin_notification", priority: 2, text: "bulk"})
	}
	enqueue(t, db, testUserB, enqueueOpts{kind: "call_invite", text: "call"})

	o.Drain(context.Background())
	reqs := fake.sent("sendMessage")
	if len(reqs) == 0 || reqs[0].Body["text"] != "call" {
		t.Fatalf("first message %v, want the call invite", reqs)
	}
}

func TestOutboxSameChatIsSpacedNotSkipped(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	first := enqueue(t, db, testUserA, enqueueOpts{text: "one"})
	second := enqueue(t, db, testUserA, enqueueOpts{text: "two"})

	o.Drain(context.Background())
	if got := len(fake.sent("sendMessage")); got != 1 {
		t.Fatalf("%d sent right away, want 1 (same chat within a second)", got)
	}
	if s := state(t, db, first); s.Status != "sent" {
		t.Fatalf("first: %+v", s)
	}
	s := state(t, db, second)
	if s.Status != "pending" || s.Attempts != 0 || s.NextAttemptIn <= 0 || s.NextAttemptIn > time.Second {
		t.Fatalf("second: %+v, want pending within 1s, no attempt counted", s)
	}
}

func TestOutboxBlockedUser(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	fake.queue("sendMessage", `{"ok":false,"error_code":403,"description":"Forbidden: bot was blocked by the user"}`)
	id := enqueue(t, db, testUserA, enqueueOpts{})

	o.Drain(context.Background())
	if s := state(t, db, id); s.Status != "dropped" || s.DropReason != "blocked" {
		t.Fatalf("row %+v, want dropped/blocked", s)
	}
	if got := linkStatus(t, db, testUserA); got != "blocked" {
		t.Fatalf("link %q, want blocked", got)
	}
	// Later notices are dropped without calling Telegram.
	next := enqueue(t, db, testUserA, enqueueOpts{})
	o.Drain(context.Background())
	if s := state(t, db, next); s.DropReason != "blocked" || len(fake.sent("sendMessage")) != 1 {
		t.Fatalf("next %+v after %d calls, want dropped without a call", s, len(fake.sent("sendMessage")))
	}
}

func TestOutboxDeactivatedAccountNeedsRelink(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	fake.queue("sendMessage", `{"ok":false,"error_code":403,"description":"Forbidden: user is deactivated"}`)
	enqueue(t, db, testUserA, enqueueOpts{})
	o.Drain(context.Background())
	if got := linkStatus(t, db, testUserA); got != "needs_relink" {
		t.Fatalf("link %q, want needs_relink", got)
	}
}

func TestOutboxTooManyRequestsPausesWithoutCountingAttempt(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	fake.queue("sendMessage", `{"ok":false,"error_code":429,"description":"Too Many Requests: retry after 3","parameters":{"retry_after":3}}`)
	id := enqueue(t, db, testUserA, enqueueOpts{})
	other := enqueue(t, db, testUserB, enqueueOpts{})

	o.Drain(context.Background())
	s := state(t, db, id)
	if s.Status != "pending" || s.Attempts != 0 || s.NextAttemptIn < 2*time.Second {
		t.Fatalf("row %+v, want pending ~3s later with no attempt counted", s)
	}
	if len(o.slept) == 0 || o.slept[0] < 3*time.Second {
		t.Fatalf("slept %v, want the whole worker paused ~3s", o.slept)
	}
	// After the pause it carried on with the next row; the limited row waits
	// for its own retry time.
	if s := state(t, db, other); s.Status != "sent" {
		t.Fatalf("other row %+v, want sent after the pause", s)
	}
}

func TestOutboxRetriesServerErrorsThenFails(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	fake.queue("sendMessage", `{"ok":false,"error_code":502,"description":"Bad Gateway"}`)
	id := enqueue(t, db, testUserA, enqueueOpts{})

	o.Drain(context.Background())
	s := state(t, db, id)
	if s.Status != "pending" || s.Attempts != 1 || s.NextAttemptIn < 4*time.Second {
		t.Fatalf("after one failure %+v, want pending, 1 attempt, retry in ~5s", s)
	}

	mustExec(t, db, `UPDATE notification_deliveries SET attempts = $2, next_attempt_at = now() WHERE id = $1`, id, outboxMaxAttempts-1)
	o.limiter = NewRateLimiter(25, nil) // same chat again straight away
	fake.queue("sendMessage", `{"ok":false,"error_code":502,"description":"Bad Gateway"}`)
	o.Drain(context.Background())
	if s := state(t, db, id); s.Status != "failed" || s.Text.Valid {
		t.Fatalf("after last attempt %+v, want failed with text cleared", s)
	}
}

func TestOutboxDropsWithoutSending(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)

	expired := enqueue(t, db, testUserA, enqueueOpts{expiresIn: -time.Second})
	pending := enqueue(t, db, testPending, enqueueOpts{})
	link(t, db, testPending, 5003, "active")

	mustExec(t, db, `DELETE FROM staff_bot_links WHERE user_id = $1`, testUserB)
	unlinked := enqueue(t, db, testUserB, enqueueOpts{})

	o.Drain(context.Background())
	for id, want := range map[string]string{expired: "expired", pending: "user_inactive", unlinked: "unlinked"} {
		if s := state(t, db, id); s.Status != "dropped" || s.DropReason != want {
			t.Errorf("row %+v, want dropped/%s", s, want)
		}
	}
	if n := len(fake.sent("sendMessage")); n != 0 {
		t.Errorf("%d messages sent, want 0", n)
	}
}

func TestOutboxDisabledStillSendsLinkMessages(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	mustExec(t, db, `UPDATE staff_bot_settings SET enabled = false`)
	notice := enqueue(t, db, testUserA, enqueueOpts{})
	test := enqueue(t, db, testUserB, enqueueOpts{kind: "test", text: "test"})
	// A pending user's link message goes to the chat on the row.
	welcome := enqueue(t, db, testPending, enqueueOpts{kind: "link_event", text: "welcome", chatID: 5003})

	o.Drain(context.Background())
	if s := state(t, db, notice); s.DropReason != "disabled" {
		t.Errorf("notice %+v, want dropped/disabled", s)
	}
	for _, id := range []string{test, welcome} {
		if s := state(t, db, id); s.Status != "sent" {
			t.Errorf("row %+v, want sent", s)
		}
	}
	if n := len(fake.sent("sendMessage")); n != 2 {
		t.Errorf("%d sent, want 2", n)
	}
}

func TestOutboxOtherBotsLinksAreNotUsed(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	mustExec(t, db, `UPDATE staff_bot_links SET bot_id = 1 WHERE user_id = $1`, testUserA)
	id := enqueue(t, db, testUserA, enqueueOpts{})
	o.Drain(context.Background())
	if s := state(t, db, id); s.DropReason != "unlinked" || len(fake.sent("sendMessage")) != 0 {
		t.Fatalf("row %+v, want dropped/unlinked and nothing sent", s)
	}
}

func TestOutboxBadButtonURLFallsBackToText(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	fake.queue("sendMessage", `{"ok":false,"error_code":400,"description":"Bad Request: inline keyboard button URL 'http://localhost:3000/go/x' is invalid: Wrong HTTP URL"}`)
	id := enqueue(t, db, testUserA, enqueueOpts{text: "hello", button: "http://localhost:3000/go/x"})

	o.Drain(context.Background())
	if s := state(t, db, id); s.Status != "sent" {
		t.Fatalf("row %+v, want sent", s)
	}
	reqs := fake.sent("sendMessage")
	if len(reqs) != 2 || reqs[1].Body["reply_markup"] != nil ||
		!strings.Contains(fmt.Sprint(reqs[1].Body["text"]), "http://localhost:3000/go/x") {
		t.Fatalf("retry %v, want no button and the URL in the text", reqs)
	}
}

func TestOutboxReclaimsStuckRows(t *testing.T) {
	db := testDB(t)
	o, _ := newTestOutbox(t, db)
	id := enqueue(t, db, testUserA, enqueueOpts{})
	mustExec(t, db, `UPDATE notification_deliveries SET status = 'sending', locked_at = now() - interval '10 minutes' WHERE id = $1`, id)

	o.reclaimStale(context.Background())
	o.Drain(context.Background())
	if s := state(t, db, id); s.Status != "sent" {
		t.Fatalf("row %+v, want sent after reclaim", s)
	}
}

func TestOutboxEditsAndDeletesEarlierMessage(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	first := enqueue(t, db, testUserA, enqueueOpts{kind: "call_invite", text: "Call from Dr. A"})
	o.Drain(context.Background())

	var edit string
	err := db.QueryRow(`INSERT INTO notification_deliveries (user_id, kind, text, action, target_delivery_id, priority, expires_at)
		VALUES ($1, 'call_invite', 'Missed call from Dr. A', 'edit', $2, 0, now() + interval '1 hour') RETURNING id`,
		testUserA, first).Scan(&edit)
	if err != nil {
		t.Fatal(err)
	}
	o.limiter = NewRateLimiter(25, nil) // let the same chat go again at once
	o.Drain(context.Background())

	if s := state(t, db, edit); s.Status != "sent" {
		t.Fatalf("edit %+v, want sent", s)
	}
	edits := fake.sent("editMessageText")
	if len(edits) != 1 || edits[0].Body["text"] != "Missed call from Dr. A" {
		t.Fatalf("edits %v", edits)
	}
}

func TestWriteStaffBotIdentityMarksOtherBotsLinks(t *testing.T) {
	db := testDB(t)
	// The old Apple push column stays in the schema until a later release drops it; this
	// server no longer writes it (push moved to apps/push-gateway).
	mustExec(t, db, `UPDATE staff_bot_settings SET apns_configured = true WHERE id = 1`)
	if err := writeStaffBotIdentity(context.Background(), db, 888, "new_bot", "12…ab"); err != nil {
		t.Fatal(err)
	}
	var old bool
	db.QueryRow(`SELECT apns_configured FROM staff_bot_settings WHERE id = 1`).Scan(&old)
	if !old {
		t.Fatal("writeStaffBotIdentity changed the old push column")
	}
	if got := linkStatus(t, db, testUserA); got != "needs_relink" {
		t.Fatalf("link %q, want needs_relink after a bot change", got)
	}
	var username, hint string
	db.QueryRow(`SELECT bot_username, bot_token_hint FROM staff_bot_settings WHERE id = 1`).Scan(&username, &hint)
	if username != "new_bot" || hint != "12…ab" {
		t.Fatalf("settings %q %q", username, hint)
	}
}

func TestTokenHint(t *testing.T) {
	if got := tokenHint("7123456789:AAHxyzQ"); got != "71…zQ" {
		t.Errorf("tokenHint = %q", got)
	}
	if got := tokenHint("short"); got != "…" {
		t.Errorf("short tokenHint = %q", got)
	}
}

func TestStaffCodeRegex(t *testing.T) {
	for in, want := range map[string]bool{
		"12345678": true, "1234 5678": true, "1234-5678": true,
		"1234567": false, "123456789": false, "ABC234": false, "abcd efgh": false,
	} {
		if got := staffCodeRegex.MatchString(in); got != want {
			t.Errorf("%q: %v, want %v", in, got, want)
		}
	}
	// A staff code can never be mistaken for a patient link code.
	if linkCodeRegex.MatchString("12345678") {
		t.Error("patient link code regex matches an 8-digit staff code")
	}
}

func TestOutboxDeletesReadNotices(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	mustExec(t, db, `DELETE FROM patient_message_notices WHERE user_id IN ($1, $2)`, testUserA, testUserB)
	t.Cleanup(func() { db.Exec(`DELETE FROM patient_message_notices WHERE user_id IN ($1, $2)`, testUserA, testUserB) })

	opened := enqueue(t, db, testUserA, enqueueOpts{kind: "patient_message"})
	unopened := enqueue(t, db, testUserB, enqueueOpts{kind: "patient_message"})
	mustExec(t, db, `UPDATE notification_deliveries SET collapse_key = 'thread:555' WHERE id IN ($1, $2)`, opened, unopened)
	o.Drain(context.Background())
	// B hasn't opened the thread yet: their marker is still there.
	mustExec(t, db, `INSERT INTO patient_message_notices (chat_id, user_id) VALUES ('555', $1)`, testUserB)

	if n := o.sweepRead(context.Background()); n != 0 {
		t.Fatalf("sweep with delete_on_read off queued %d", n)
	}
	mustExec(t, db, `UPDATE staff_bot_settings SET delete_on_read = true WHERE id = 1`)
	if n := o.sweepRead(context.Background()); n != 1 {
		t.Fatalf("sweep queued %d deletes, want 1 (the opened thread)", n)
	}
	if n := o.sweepRead(context.Background()); n != 0 {
		t.Fatalf("second sweep queued %d, want 0", n)
	}
	// A fresh limiter: chat A just had a message, and the per-chat gap runs on
	// the test clock.
	o2, fake2 := newTestOutbox(t, db)
	o2.Drain(context.Background())
	_ = fake
	dels := fake2.sent("deleteMessage")
	if len(dels) != 1 || fmt.Sprint(dels[0].Body["chat_id"]) != fmt.Sprint(testChatA) {
		t.Fatalf("deleteMessage calls %+v, want one in chat A", dels)
	}
}

func TestOutboxSwitchedBackOnIsNotDroppedFromCache(t *testing.T) {
	db := testDB(t)
	o, fake := newTestOutbox(t, db)
	mustExec(t, db, `UPDATE staff_bot_settings SET enabled = false WHERE id = 1`)
	off := enqueue(t, db, testUserA, enqueueOpts{})
	o.Drain(context.Background())
	if s := state(t, db, off); s.DropReason != "disabled" {
		t.Fatalf("while off: %+v, want dropped/disabled", s)
	}
	mustExec(t, db, `UPDATE staff_bot_settings SET enabled = true WHERE id = 1`)
	on := enqueue(t, db, testUserB, enqueueOpts{})
	o.Drain(context.Background())
	if s := state(t, db, on); s.Status != "sent" || len(fake.sent("sendMessage")) != 1 {
		t.Fatalf("right after switching on: %+v, want sent", s)
	}
}
