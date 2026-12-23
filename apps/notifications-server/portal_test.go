package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
)

// Patient portal relays (portal.go) against a fake Telegram Bot API and an httptest web app
// that answers as docs/features/patient-portal/contract.md says. Nothing here reaches the
// network or a real bot.

const testPortalChat = int64(900000201)

// ---- fake Telegram Bot API ----

type botCall struct {
	Method string
	Fields map[string]string
}

// fakeBotAPI answers like Telegram and records every call. queueError makes the next call of a
// method fail with Telegram's error shape.
type fakeBotAPI struct {
	*httptest.Server
	mu     sync.Mutex
	calls  []botCall
	errors map[string][]string
	nextID int
}

func newFakeBotAPI(t *testing.T) *fakeBotAPI {
	t.Helper()
	f := &fakeBotAPI{errors: map[string][]string{}}
	f.Server = httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(f.Close)
	return f
}

func (f *fakeBotAPI) queueError(method string, code int, description string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	body, _ := json.Marshal(map[string]any{"ok": false, "error_code": code, "description": description})
	f.errors[method] = append(f.errors[method], string(body))
}

func (f *fakeBotAPI) serve(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(r.URL.Path, "/")
	method := parts[len(parts)-1]
	fields := map[string]string{}
	if err := r.ParseMultipartForm(1 << 20); err == nil {
		for k, v := range r.MultipartForm.Value {
			fields[k] = v[0]
		}
	}
	f.mu.Lock()
	f.calls = append(f.calls, botCall{Method: method, Fields: fields})
	var resp string
	if q := f.errors[method]; len(q) > 0 {
		resp, f.errors[method] = q[0], q[1:]
	} else {
		f.nextID++
		switch method {
		case "getMe":
			resp = `{"ok":true,"result":{"id":4242000,"is_bot":true,"first_name":"Clinic","username":"clinic_test_bot"}}`
		case "answerCallbackQuery":
			resp = `{"ok":true,"result":true}`
		default:
			resp = fmt.Sprintf(`{"ok":true,"result":{"message_id":%d,"date":1,"chat":{"id":%s,"type":"private"}}}`,
				f.nextID, orDefault(fields["chat_id"], "1"))
		}
	}
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	io.WriteString(w, resp)
}

// sent lists the calls after bot start-up (getMe left out).
func (f *fakeBotAPI) sent() []botCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []botCall
	for _, c := range f.calls {
		if c.Method != "getMe" {
			out = append(out, c)
		}
	}
	return out
}

func (f *fakeBotAPI) methods() string {
	var names []string
	for _, c := range f.sent() {
		names = append(names, c.Method)
	}
	return strings.Join(names, ",")
}

func orDefault(s, d string) string {
	if s == "" {
		return d
	}
	return s
}

// keyboard decodes a call's reply_markup (nil when there is none).
func keyboard(t *testing.T, c botCall) [][]models.InlineKeyboardButton {
	t.Helper()
	raw, ok := c.Fields["reply_markup"]
	if !ok || raw == "" || raw == "null" {
		return nil
	}
	var m models.InlineKeyboardMarkup
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		t.Fatalf("reply_markup %q: %v", raw, err)
	}
	return m.InlineKeyboard
}

func previewDisabled(c botCall) bool {
	var o models.LinkPreviewOptions
	if json.Unmarshal([]byte(c.Fields["link_preview_options"]), &o) != nil || o.IsDisabled == nil {
		return false
	}
	return *o.IsDisabled
}

// ---- stub web app ----

type webCall struct {
	Route string // "link", "claim", "callback", "save-message", "new-thread", "link-patient"
	Auth  string
	Body  map[string]any
}

// stubWeb answers the bot's routes. Each portal route answers with status and body set per test;
// the existing routes answer as an up-to-date web app does for a linked patient.
type stubWeb struct {
	*httptest.Server
	mu      sync.Mutex
	calls   []webCall
	answers map[string]stubAnswer
}

type stubAnswer struct {
	status int
	body   string
}

func newStubWeb(t *testing.T) *stubWeb {
	t.Helper()
	s := &stubWeb{answers: map[string]stubAnswer{
		"new-thread":   {200, `{"success":true,"threadId":"t-1"}`},
		"save-message": {200, `{"success":true,"savedMessage":{"_id":"m-1","sender":"patient","type":"text"}}`},
		"link-patient": {200, `{"success":false,"error":"already_linked"}`},
	}}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	t.Cleanup(s.Close)
	return s
}

func (s *stubWeb) answer(route string, status int, body string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.answers[route] = stubAnswer{status, body}
}

func (s *stubWeb) serve(w http.ResponseWriter, r *http.Request) {
	var route string
	switch p := r.URL.Path; {
	case p == portalLinkPath && r.Method == http.MethodPost:
		route = "link"
	case p == portalPairingClaimPath && r.Method == http.MethodPost:
		route = "claim"
	case p == portalCallbackPath && r.Method == http.MethodPost:
		route = "callback"
	case p == "/api/telegram-thread/new-thread":
		route = "new-thread"
	case p == "/api/telegram-thread/link-patient":
		route = "link-patient"
	case strings.HasPrefix(p, "/api/telegram-thread/") && strings.HasSuffix(p, "/save-message"):
		route = "save-message"
	default:
		http.NotFound(w, r)
		return
	}
	body := map[string]any{}
	data, _ := io.ReadAll(r.Body)
	json.Unmarshal(data, &body)
	s.mu.Lock()
	s.calls = append(s.calls, webCall{Route: route, Auth: r.Header.Get("Authorization"), Body: body})
	a, ok := s.answers[route]
	s.mu.Unlock()
	if !ok {
		http.NotFound(w, r) // an older web app without the portal routes
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(a.status)
	io.WriteString(w, a.body)
}

func (s *stubWeb) routes() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	var names []string
	for _, c := range s.calls {
		names = append(names, c.Route)
	}
	return strings.Join(names, ",")
}

func (s *stubWeb) call(t *testing.T, route string) webCall {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.calls {
		if c.Route == route {
			return c
		}
	}
	t.Fatalf("no %s call; calls: %+v", route, s.calls)
	return webCall{}
}

// ---- set-up ----

// portalEnv points the bot's globals at the stub web app and builds the patient bot as main
// does, against the fake Bot API.
func portalEnv(t *testing.T) (*fakeBotAPI, *stubWeb, *bot.Bot) {
	t.Helper()
	web := newStubWeb(t)
	tg := newFakeBotAPI(t)
	oldConfig, oldClient := config, apiClient
	config = &Config{APIBaseURL: web.URL, ServiceKey: testServiceKey, TelegramToken: testBotToken, TelegramAPIURL: tg.URL}
	apiClient = NewAPIClient(config)
	t.Cleanup(func() { config, apiClient = oldConfig, oldClient })
	var b *bot.Bot
	var err error
	captureLog(t, func() { b, err = newPatientBot(config) })
	if err != nil {
		t.Fatalf("newPatientBot: %v", err)
	}
	return tg, web, b
}

var privateChat = models.Chat{ID: testPortalChat, Type: models.ChatTypePrivate}

func textUpdate(chat models.Chat, text string) *models.Update {
	return &models.Update{Message: &models.Message{
		ID: 10, Date: 1766500000, Chat: chat, Text: text,
		From: &models.User{ID: chat.ID, FirstName: "Rania", Username: "rania_madeup"},
	}}
}

func tapUpdate(chat models.Chat, data string) *models.Update {
	return &models.Update{CallbackQuery: &models.CallbackQuery{
		ID: "cb-1", Data: data,
		From:    models.User{ID: chat.ID, FirstName: "Rania"},
		Message: models.MaybeInaccessibleMessage{Message: &models.Message{ID: 77, Date: 1766500000, Chat: chat}},
	}}
}

// process runs one update through the bot's handlers and returns what was logged.
func process(t *testing.T, b *bot.Bot, u *models.Update) string {
	t.Helper()
	return captureLog(t, func() { b.ProcessUpdate(context.Background(), u) })
}

// A made-up sign-in address, built at run time.
func testSignInURL(scheme string) string {
	return scheme + "://emr.example.org/portal/open#" + strings.Repeat("Zq", 4)
}

func linkAnswer(url string) string {
	return fmt.Sprintf(`{"reply":{"text":"Here is your sign-in link. It works once, for 10 minutes.","urlButton":{"label":"Open my portal","url":%q}}}`, url)
}

// ---- /portal ----

func TestPortalCommandText(t *testing.T) {
	yes := []string{"/portal", " /portal ", "/portal@clinic_test_bot", "/PORTAL", "/start portal"}
	no := []string{"/portals", "/portal now", "/start Portal", "/start", "portal", "/start pp_123456", ""}
	for _, s := range yes {
		if !portalCommandText(s) {
			t.Errorf("%q should be the portal command", s)
		}
	}
	for _, s := range no {
		if portalCommandText(s) {
			t.Errorf("%q should not be the portal command", s)
		}
	}
}

func TestPortalCommandSendsTheLinkReply(t *testing.T) {
	for _, cmd := range []string{"/portal", "/start portal"} {
		tg, web, b := portalEnv(t)
		url := testSignInURL("https")
		web.answer("link", 200, linkAnswer(url))

		out := process(t, b, textUpdate(privateChat, cmd))

		if got := web.routes(); got != "link" {
			t.Fatalf("%s: web calls = %s, want link only (no thread, no save)", cmd, got)
		}
		c := web.call(t, "link")
		if c.Auth != "Bearer "+testServiceKey || c.Body["chatId"] != "900000201" || len(c.Body) != 1 {
			t.Errorf("%s: link call = %+v", cmd, c)
		}
		sent := tg.sent()
		if len(sent) != 1 || sent[0].Method != "sendMessage" {
			t.Fatalf("%s: Telegram calls = %s, want one sendMessage", cmd, tg.methods())
		}
		m := sent[0]
		if m.Fields["text"] != "Here is your sign-in link. It works once, for 10 minutes." || m.Fields["parse_mode"] != "" {
			t.Errorf("%s: text/parse mode = %q/%q", cmd, m.Fields["text"], m.Fields["parse_mode"])
		}
		kb := keyboard(t, m)
		if len(kb) != 1 || len(kb[0]) != 1 || kb[0][0].URL != url || kb[0][0].Text != "Open my portal" {
			t.Errorf("%s: keyboard = %+v, want one URL button", cmd, kb)
		}
		if !previewDisabled(m) {
			t.Errorf("%s: link preview should be off", cmd)
		}
		mustNotContain(t, "log of /portal", out, url, "ZqZq", "sign-in link", "Rania", "rania_madeup")
	}
}

func TestPortalCommandButtonURLRefused(t *testing.T) {
	tg, web, b := portalEnv(t)
	url := testSignInURL("http")
	web.answer("link", 200, fmt.Sprintf(
		`{"reply":{"text":"Your link:","urlButton":{"label":"Open my portal","url":%q},"callbackButtons":[[{"text":"Help","data":"pp:help"}]]}}`, url))
	tg.queueError("sendMessage", 400, "Bad Request: BUTTON_URL_INVALID")

	out := process(t, b, textUpdate(privateChat, "/portal"))

	sent := tg.sent()
	if len(sent) != 2 || sent[1].Method != "sendMessage" {
		t.Fatalf("Telegram calls = %s, want the refused send and one retry", tg.methods())
	}
	if kb := keyboard(t, sent[0]); len(kb) != 2 || kb[0][0].URL != url || kb[1][0].CallbackData != "pp:help" {
		t.Errorf("first try keyboard = %+v, want the URL row then the callback row", kb)
	}
	retry := sent[1]
	if retry.Fields["text"] != "Your link:\n\n"+url {
		t.Errorf("retry text = %q, want the link in the text", retry.Fields["text"])
	}
	if kb := keyboard(t, retry); len(kb) != 1 || kb[0][0].CallbackData != "pp:help" || kb[0][0].URL != "" {
		t.Errorf("retry keyboard = %+v, want the callback row only", kb)
	}
	if !previewDisabled(retry) {
		t.Error("a link in the text must not get a preview")
	}
	mustNotContain(t, "log of a refused button", out, url, "ZqZq")
}

func TestPortalCommandFallbackText(t *testing.T) {
	cases := []struct {
		name   string
		status int
		body   string
		down   bool
	}{
		{"older web app (404)", 0, "", false},
		{"web app error", 500, `{"error":"boom"}`, false},
		{"refused key", 401, `{"error":"Unauthorized"}`, false},
		{"no reply in the answer", 200, `{}`, false},
		{"empty text", 200, `{"reply":{"text":"  "}}`, false},
		{"not JSON", 200, `<html>`, false},
		{"web app down", 0, "", true},
	}
	for _, c := range cases {
		tg, web, b := portalEnv(t)
		if c.status != 0 {
			web.answer("link", c.status, c.body)
		}
		if c.down {
			web.Close()
		}
		out := process(t, b, textUpdate(privateChat, "/portal"))
		sent := tg.sent()
		if len(sent) != 1 || sent[0].Fields["text"] != portalFallbackText || keyboard(t, sent[0]) != nil {
			t.Errorf("%s: Telegram calls = %+v, want the fallback text alone", c.name, sent)
		}
		mustNotContain(t, "log of "+c.name, out, web.URL, testServiceKey)
	}
}

func TestPortalCommandInAGroupTakesTodaysPath(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("link", 200, linkAnswer(testSignInURL("https")))
	group := models.Chat{ID: -100777, Type: models.ChatTypeGroup}
	process(t, b, textUpdate(group, "/portal"))
	if got := web.routes(); got != "new-thread,save-message" {
		t.Errorf("web calls = %s, want today's thread and save only", got)
	}
	if got := tg.methods(); got != "" {
		t.Errorf("Telegram calls = %s, want none", got)
	}
}

// ---- pairing codes ----

func TestPairingCodeFrom(t *testing.T) {
	cases := []struct {
		text, want string
		ok         bool
	}{
		{"123456", "123456", true},
		{" 123 456 ", " 123 456 ", true}, // as typed: the web normalizes
		{"1 2 3 4 5 6", "1 2 3 4 5 6", true},
		{"١٢٣٤٥٦", "١٢٣٤٥٦", true},             // Arabic-Indic
		{"١٢٣ ٤٥٦", "١٢٣ ٤٥٦", true},           // Arabic-Indic with a space
		{"۱۲۳۴۵۶", "۱۲۳۴۵۶", true},             // Extended Arabic-Indic (Persian, Dari, Pashto)
		{"12٣4٥6", "12٣4٥6", true},             // mixed
		{"123\u00a0456", "123\u00a0456", true}, // no-break space
		{"/start pp_123456", "123456", true},
		{"/start pp_12345", "", false},
		{"/start pp_1234567", "", false},
		{"/start pp_12345a", "", false},
		{"/start pp_١٢٣٤٥٦", "", false}, // start parameters are ASCII
		{"/start ABC234", "", false},
		{"/start portal", "", false},
		{"12345", "", false},
		{"1234567", "", false},
		{"123-456", "", false},
		{"12a456", "", false},
		{"ABC234", "", false},
		{"", "", false},
	}
	for _, c := range cases {
		got, ok := pairingCodeFrom(c.text)
		if ok != c.ok || (ok && got != c.want) {
			t.Errorf("pairingCodeFrom(%q) = %q, %v; want %q, %v", c.text, got, ok, c.want, c.ok)
		}
	}
}

const pairingQuestion = `{"matched":true,"reply":{"text":"Sign in on Chrome on Windows? Only say yes if that screen is in front of you now.","callbackButtons":[[{"text":"Yes, it's me","data":"pp:y:pairing-1"},{"text":"No","data":"pp:n:pairing-1"}]]}}`

func TestPairingCodeMatchedStopsThere(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("claim", 200, pairingQuestion)

	out := process(t, b, textUpdate(privateChat, "482913"))

	if got := web.routes(); got != "claim" {
		t.Fatalf("web calls = %s, want the claim only (no link code, no thread, no save)", got)
	}
	c := web.call(t, "claim")
	if c.Body["chatId"] != "900000201" || c.Body["code"] != "482913" || c.Auth != "Bearer "+testServiceKey {
		t.Errorf("claim call = %+v", c)
	}
	sent := tg.sent()
	if len(sent) != 1 {
		t.Fatalf("Telegram calls = %s, want one sendMessage", tg.methods())
	}
	kb := keyboard(t, sent[0])
	if len(kb) != 1 || len(kb[0]) != 2 || kb[0][0].CallbackData != "pp:y:pairing-1" || kb[0][1].CallbackData != "pp:n:pairing-1" {
		t.Errorf("keyboard = %+v, want Yes and No", kb)
	}
	mustNotContain(t, "log of a matched code", out, "482913", "Chrome", "Rania")
	if !strings.Contains(out, "900000201") {
		t.Errorf("log should name the chat:\n%s", out)
	}
}

// A 6-digit text that is no sign-in code: the web app's short reply, then today's handling,
// link-code check included, and the text is saved (nothing lost, D23).
func TestPairingCodeNotMatchedIsStillSaved(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("claim", 200, `{"matched":false,"reply":{"text":"That number doesn't match a sign-in screen."}}`)

	out := process(t, b, textUpdate(privateChat, "234567")) // also a link-code shape

	if got := web.routes(); got != "claim,link-patient,new-thread,save-message" {
		t.Errorf("web calls = %s, want claim first, then today's link-code check, thread and save", got)
	}
	if got := web.call(t, "save-message").Body["text"]; got != "234567" {
		t.Errorf("saved text = %v, want the number as typed", got)
	}
	sent := tg.sent()
	if len(sent) != 1 || sent[0].Fields["text"] != "That number doesn't match a sign-in screen." {
		t.Errorf("Telegram calls = %+v, want the web app's reply only", sent)
	}
	mustNotContain(t, "log of a wrong code", out, "234567", "doesn't match")
}

func TestPairingCodeNotMatchedWithoutReply(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
	}{
		{"chat not on the portal", 200, `{"matched":false}`},
		{"older web app", 0, ""},
		{"web app error", 500, `{"error":"x"}`},
	} {
		tg, web, b := portalEnv(t)
		if tc.status != 0 {
			web.answer("claim", tc.status, tc.body)
		}
		process(t, b, textUpdate(privateChat, "١٢٣ ٤٥٦"))
		if got := web.routes(); got != "claim,new-thread,save-message" {
			t.Errorf("%s: web calls = %s, want claim then today's thread and save", tc.name, got)
		}
		if got := web.call(t, "claim").Body["code"]; got != "١٢٣ ٤٥٦" {
			t.Errorf("%s: claim code = %v, want the text as typed", tc.name, got)
		}
		if got := tg.methods(); got != "" {
			t.Errorf("%s: Telegram calls = %s, want none (no fallback text for a typed number)", tc.name, got)
		}
	}
}

func TestPairingDeepLink(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("claim", 200, pairingQuestion)
	process(t, b, textUpdate(privateChat, "/start pp_482913"))
	if got := web.call(t, "claim").Body["code"]; got != "482913" {
		t.Errorf("claim code = %v, want the digits of the start parameter", got)
	}
	if web.routes() != "claim" || len(tg.sent()) != 1 {
		t.Errorf("web %s, Telegram %s: want claim and one question", web.routes(), tg.methods())
	}
}

func TestPairingCodeInAGroupIsNotClaimed(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("claim", 200, pairingQuestion)
	process(t, b, textUpdate(models.Chat{ID: -100777, Type: models.ChatTypeSupergroup}, "482913"))
	if got := web.routes(); got != "new-thread,save-message" {
		t.Errorf("web calls = %s, want today's handling only", got)
	}
	if got := tg.methods(); got != "" {
		t.Errorf("Telegram calls = %s, want none", got)
	}
}

// ---- taps ----

func TestTapIsRelayed(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("callback", 200, `{"answer":"Signed in","editText":"You said yes. The other screen is signing in."}`)

	out := process(t, b, tapUpdate(privateChat, "pp:y:pairing-1"))

	c := web.call(t, "callback")
	if c.Body["chatId"] != "900000201" || c.Body["fromId"] != "900000201" || c.Body["data"] != "pp:y:pairing-1" ||
		c.Body["messageId"] != float64(77) || c.Auth != "Bearer "+testServiceKey {
		t.Errorf("callback call = %+v", c)
	}
	if got := tg.methods(); got != "answerCallbackQuery,editMessageText" {
		t.Fatalf("Telegram calls = %s, want the answer then the edit", got)
	}
	sent := tg.sent()
	if sent[0].Fields["callback_query_id"] != "cb-1" || sent[0].Fields["text"] != "Signed in" {
		t.Errorf("answer = %+v", sent[0].Fields)
	}
	edit := sent[1]
	if edit.Fields["chat_id"] != "900000201" || edit.Fields["message_id"] != "77" ||
		edit.Fields["text"] != "You said yes. The other screen is signing in." || keyboard(t, edit) != nil {
		t.Errorf("edit = %+v, want the new text and no buttons", edit.Fields)
	}
	mustNotContain(t, "log of a tap", out, "Signed in", "You said yes", "Rania")
}

func TestTapAnswerWithReply(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("callback", 200, `{"answer":"","reply":{"text":"You chose the portal.","callbackButtons":[[{"text":"Open my portal","data":"pp:open"}]]}}`)
	process(t, b, tapUpdate(privateChat, "pp:ch:portal"))
	if got := tg.methods(); got != "answerCallbackQuery,sendMessage" {
		t.Fatalf("Telegram calls = %s, want the answer then the reply", got)
	}
	sent := tg.sent()
	if sent[0].Fields["text"] != "" {
		t.Errorf("an empty answer should send no text: %+v", sent[0].Fields)
	}
	if kb := keyboard(t, sent[1]); len(kb) != 1 || kb[0][0].CallbackData != "pp:open" {
		t.Errorf("reply keyboard = %+v", kb)
	}
}

func TestTapsThatAreNotThePortals(t *testing.T) {
	cases := []struct {
		name string
		u    *models.Update
	}{
		{"other data", tapUpdate(privateChat, "c:id:12")},
		{"group chat", tapUpdate(models.Chat{ID: -100777, Type: models.ChatTypeGroup}, "pp:y:pairing-1")},
		{"channel", tapUpdate(models.Chat{ID: -100778, Type: models.ChatTypeChannel}, "pp:open")},
		{"inline message", &models.Update{CallbackQuery: &models.CallbackQuery{ID: "cb-1", Data: "pp:open", From: models.User{ID: 5}, InlineMessageID: "in-1"}}},
		{"no sender", &models.Update{CallbackQuery: &models.CallbackQuery{ID: "cb-1", Data: "pp:open",
			Message: models.MaybeInaccessibleMessage{Message: &models.Message{ID: 1, Chat: privateChat}}}}},
	}
	for _, c := range cases {
		tg, web, b := portalEnv(t)
		web.answer("callback", 200, `{"answer":"should not be used"}`)
		web.answer("link", 200, linkAnswer(testSignInURL("https")))
		process(t, b, c.u)
		if got := web.routes(); got != "" {
			t.Errorf("%s: web calls = %s, want none", c.name, got)
		}
		sent := tg.sent()
		if len(sent) != 1 || sent[0].Method != "answerCallbackQuery" || sent[0].Fields["text"] != "" {
			t.Errorf("%s: Telegram calls = %+v, want one empty answer", c.name, sent)
		}
	}
}

func TestTapWhenTheWebAppFails(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
	}{{"older web app", 0}, {"error", 502}} {
		tg, web, b := portalEnv(t)
		if tc.status != 0 {
			web.answer("callback", tc.status, `{}`)
		}
		process(t, b, tapUpdate(privateChat, "pp:y:pairing-1"))
		sent := tg.sent()
		if len(sent) != 1 || sent[0].Method != "answerCallbackQuery" || sent[0].Fields["text"] != portalFallbackText {
			t.Errorf("%s: Telegram calls = %+v, want one answer with the fallback text", tc.name, sent)
		}
	}
}

func TestOpenMyPortalTapAsksForALink(t *testing.T) {
	tg, web, b := portalEnv(t)
	url := testSignInURL("https")
	web.answer("link", 200, linkAnswer(url))
	process(t, b, tapUpdate(privateChat, portalOpenData))
	if got := web.routes(); got != "link" {
		t.Errorf("web calls = %s, want link (pp:open never goes to /callback)", got)
	}
	if got := tg.methods(); got != "answerCallbackQuery,sendMessage" {
		t.Fatalf("Telegram calls = %s", got)
	}
	if kb := keyboard(t, tg.sent()[1]); len(kb) != 1 || kb[0][0].URL != url {
		t.Errorf("link reply keyboard = %+v", kb)
	}
}

// A notice older than Telegram lets the bot read arrives as an "inaccessible" message (chat and
// id only, date 0). Its button must still work.
func TestOpenMyPortalOnAnOldNotice(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("link", 200, linkAnswer(testSignInURL("https")))
	var u models.Update
	raw := `{"update_id":1,"callback_query":{"id":"cb-9","from":{"id":900000201,"is_bot":false,"first_name":"R"},` +
		`"message":{"message_id":5,"date":0,"chat":{"id":900000201,"type":"private"}},"chat_instance":"x","data":"pp:open"}}`
	if err := json.Unmarshal([]byte(raw), &u); err != nil {
		t.Fatal(err)
	}
	if u.CallbackQuery.Message.InaccessibleMessage == nil {
		t.Fatal("the library should decode date 0 as an inaccessible message")
	}
	process(t, b, &u)
	if web.routes() != "link" || tg.methods() != "answerCallbackQuery,sendMessage" {
		t.Errorf("web %s, Telegram %s: want a link reply", web.routes(), tg.methods())
	}
}

func TestCallbackAnswerIsCutToTelegramsLimit(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("callback", 200, fmt.Sprintf(`{"answer":%q}`, strings.Repeat("é", 250)))
	process(t, b, tapUpdate(privateChat, "pp:n:pairing-1"))
	if got := len([]rune(tg.sent()[0].Fields["text"])); got > callbackAnswerMaxRunes {
		t.Errorf("answer has %d characters, Telegram allows %d", got, callbackAnswerMaxRunes)
	}
}

// ---- save-message reply ----

const portalSaveAnswer = `{"success":true,"savedMessage":{"_id":"m-2","sender":"patient","type":"text"},` +
	`"reply":{"text":"Your clinic now uses the patient portal. Your message was kept.","callbackButtons":[[{"text":"Open my portal","data":"pp:open"}]]}}`

func TestSaveMessageReplyIsSent(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("save-message", 200, portalSaveAnswer)

	out := process(t, b, textUpdate(privateChat, "my knee hurts at night"))

	if got := web.routes(); got != "new-thread,save-message" {
		t.Errorf("web calls = %s", got)
	}
	sent := tg.sent()
	if len(sent) != 1 || sent[0].Fields["text"] != "Your clinic now uses the patient portal. Your message was kept." {
		t.Fatalf("Telegram calls = %+v, want the reply", sent)
	}
	if kb := keyboard(t, sent[0]); len(kb) != 1 || kb[0][0].CallbackData != "pp:open" || kb[0][0].Text != "Open my portal" {
		t.Errorf("keyboard = %+v, want Open my portal (pp:open)", kb)
	}
	mustNotContain(t, "log of a portal patient's message", out, "knee", "now uses the patient portal", "Rania")
}

func TestSaveMessageWithoutReplySendsNothing(t *testing.T) {
	tg, _, b := portalEnv(t)
	process(t, b, textUpdate(privateChat, "my knee hurts at night"))
	if got := tg.methods(); got != "" {
		t.Errorf("Telegram calls = %s, want none (Telegram-mode patient, as today)", got)
	}
}

// ---- logs ----

// A failed send to Telegram: the log line keeps the bot token and the address out.
func TestPortalSendErrorsAreFiltered(t *testing.T) {
	tg, web, b := portalEnv(t)
	web.answer("link", 200, linkAnswer(testSignInURL("https")))
	oldSecrets := secrets
	secrets = newSecretRedactor(testBotToken, testServiceKey)
	defer func() { secrets = oldSecrets }()
	tgURL := tg.URL
	tg.Close()
	out := process(t, b, textUpdate(privateChat, "/portal"))
	if !strings.Contains(out, "Portal reply not sent") {
		t.Errorf("want a line for the failed send:\n%s", out)
	}
	mustNotContain(t, "log of a failed send", out, testBotToken, tgURL, "ZqZq")
}

// ---- the whole stream (phase 3 "Done when") ----

// /portal, a pairing code, a Yes tap, and a text from a portal patient produce exactly the
// expected sends in the fake Telegram, and nothing else.
func TestScriptedPortalStream(t *testing.T) {
	tg, web, b := portalEnv(t)
	url := testSignInURL("https")
	web.answer("link", 200, linkAnswer(url))
	web.answer("claim", 200, pairingQuestion)
	web.answer("callback", 200, `{"answer":"Signed in","editText":"You said yes."}`)
	web.answer("save-message", 200, portalSaveAnswer)

	var logs strings.Builder
	for _, u := range []*models.Update{
		textUpdate(privateChat, "/portal"),
		textUpdate(privateChat, "482 913"),
		tapUpdate(privateChat, "pp:y:pairing-1"),
		textUpdate(privateChat, "Is my prescription ready?"),
	} {
		logs.WriteString(process(t, b, u))
	}

	if got := web.routes(); got != "link,claim,callback,new-thread,save-message" {
		t.Errorf("web calls = %s", got)
	}
	want := []struct{ method, text, button string }{
		{"sendMessage", "Here is your sign-in link. It works once, for 10 minutes.", url},
		{"sendMessage", "Sign in on Chrome on Windows? Only say yes if that screen is in front of you now.", "pp:y:pairing-1"},
		{"answerCallbackQuery", "Signed in", ""},
		{"editMessageText", "You said yes.", ""},
		{"sendMessage", "Your clinic now uses the patient portal. Your message was kept.", "pp:open"},
	}
	sent := tg.sent()
	if len(sent) != len(want) {
		t.Fatalf("Telegram calls = %s, want %d calls", tg.methods(), len(want))
	}
	for i, w := range want {
		c := sent[i]
		if c.Method != w.method || c.Fields["text"] != w.text {
			t.Errorf("call %d = %s %q, want %s %q", i+1, c.Method, c.Fields["text"], w.method, w.text)
		}
		var first string
		if kb := keyboard(t, c); len(kb) > 0 {
			first = kb[0][0].URL + kb[0][0].CallbackData
		}
		if first != w.button {
			t.Errorf("call %d first button = %q, want %q", i+1, first, w.button)
		}
		if c.Method == "sendMessage" && (!previewDisabled(c) || c.Fields["chat_id"] != "900000201") {
			t.Errorf("call %d: chat %q, preview off %v", i+1, c.Fields["chat_id"], previewDisabled(c))
		}
	}
	mustNotContain(t, "log of the stream", logs.String(),
		url, "ZqZq", "482", "913", "Chrome", "Signed in", "prescription", "Rania", "rania_madeup", testServiceKey)
}
