package main

import (
	"bytes"
	"context"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
)

// A made-up bot token, in the shape Telegram uses.
const testBotToken = "123456:made-up-token"

// captureLog returns what the standard logger wrote while fn ran.
func captureLog(t *testing.T, fn func()) string {
	t.Helper()
	var buf bytes.Buffer
	old := log.Writer()
	log.SetOutput(&buf)
	defer log.SetOutput(old)
	fn()
	return buf.String()
}

func mustNotContain(t *testing.T, what, text string, banned ...string) {
	t.Helper()
	for _, b := range banned {
		if strings.Contains(text, b) {
			t.Errorf("%s contains %q:\n%s", what, b, text)
		}
	}
}

// A media download address holds the bot token. Neither the log nor the
// returned error may carry it, whether the download works or not.
func TestDownloadFileKeepsTheAddressOut(t *testing.T) {
	path := "/file/bot" + testBotToken + "/photos/file_1.jpg"
	status := http.StatusOK
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		io.WriteString(w, "bytes")
	}))
	url := srv.URL + path

	var err error
	out := captureLog(t, func() { _, err = downloadFile(context.Background(), url) })
	if err != nil {
		t.Fatalf("download: %v", err)
	}
	mustNotContain(t, "log of a download", out, testBotToken, srv.URL)
	if !strings.Contains(out, "bytes: 5") {
		t.Errorf("log of a download should still say how much arrived:\n%s", out)
	}

	status = http.StatusNotFound
	out = captureLog(t, func() { _, err = downloadFile(context.Background(), url) })
	if err == nil {
		t.Fatal("download of a missing file: want an error")
	}
	mustNotContain(t, "log of a refused download", out+err.Error(), testBotToken, srv.URL)

	srv.Close() // nothing listens any more: the request itself fails
	out = captureLog(t, func() { _, err = downloadFile(context.Background(), url) })
	if err == nil {
		t.Fatal("download from a closed server: want an error")
	}
	mustNotContain(t, "log of a failed download", out, testBotToken, srv.URL)
	mustNotContain(t, "error of a failed download", err.Error(), testBotToken, srv.URL)
}

// The line for an incoming message says what kind it is and which chat, not
// who wrote it or what they wrote.
func TestLogIncomingMessageLeavesOutThePerson(t *testing.T) {
	cases := []*models.Message{
		{Chat: models.Chat{ID: 900000101}, From: &models.User{ID: 4242, FirstName: "Rania", Username: "rania_o"}, Text: "my knee hurts at night"},
		{Chat: models.Chat{ID: 900000101}, From: &models.User{ID: 4242, FirstName: "Rania", Username: "rania_o"}, Text: "/start ABC234"},
		{Chat: models.Chat{ID: 900000101}, From: &models.User{ID: 4242, FirstName: "Rania", Username: "rania_o"}, Photo: []models.PhotoSize{{FileID: "f"}}, Caption: "the scar today"},
	}
	for _, msg := range cases {
		out := captureLog(t, func() { logIncomingMessage(msg) })
		mustNotContain(t, "log of an incoming message", out, "Rania", "rania_o", "4242", "knee", "ABC234", "scar")
		if !strings.Contains(out, "900000101") {
			t.Errorf("log of an incoming message should name the chat:\n%s", out)
		}
	}
}

// Saving a message: the call carries the service key, and the log has the
// chat, the status and the size, not the text that was saved.
func TestSaveMessageCallAndLog(t *testing.T) {
	var gotAuth, gotMethod, gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth, gotMethod, gotPath = r.Header.Get("Authorization"), r.Method, r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"success":true,"savedMessage":{"id":"m1","text":"my knee hurts at night","sender":"patient"}}`)
	}))
	defer srv.Close()
	client := NewAPIClient(&Config{APIBaseURL: srv.URL, ServiceKey: "made-up-key"})

	var err error
	out := captureLog(t, func() {
		_, err = client.SaveMessage(context.Background(), "900000101", &TelegramMessage{Text: "my knee hurts at night", Sender: "patient", Type: "text", ChatID: "900000101"})
	})
	if err != nil {
		t.Fatalf("SaveMessage: %v", err)
	}
	if gotMethod != http.MethodPatch || gotPath != "/api/telegram-thread/900000101/save-message" {
		t.Errorf("call = %s %s", gotMethod, gotPath)
	}
	if gotAuth != "Bearer made-up-key" {
		t.Errorf("Authorization = %q, want the service key as a bearer token", gotAuth)
	}
	mustNotContain(t, "log of a saved message", out, "knee", "made-up-key")
	if !strings.Contains(out, "900000101") || !strings.Contains(out, "status: 200") {
		t.Errorf("log of a saved message should keep the chat and the status:\n%s", out)
	}
}

// What the Telegram library's own errors look like when a request cannot be
// made: the address, token included. The redactor takes the token out of
// what is logged (every log line passes through it) and of what is stored.
func TestRedactorCleansALibraryError(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	dead := srv.URL
	srv.Close()

	var err error
	captureLog(t, func() { _, err = bot.New(testBotToken, bot.WithServerURL(dead)) })
	if err == nil {
		t.Fatal("bot.New against a closed server: want an error")
	}
	if !strings.Contains(err.Error(), testBotToken) {
		t.Logf("the library no longer puts the token in its errors: %v", err)
	}

	r := newSecretRedactor(testBotToken, "", "made-up-key")
	cleaned := r.Clean("Could not start the staff bot: " + err.Error())
	mustNotContain(t, "cleaned error", cleaned, testBotToken)
	if !strings.Contains(cleaned, "getMe") || !strings.Contains(cleaned, redactedMark) {
		t.Errorf("cleaned error should keep the rest of the message:\n%s", cleaned)
	}

	// The same through the log, as main sets it up.
	var buf bytes.Buffer
	logger := log.New(r.Writer(&buf), "", 0)
	logger.Printf("polling: %v | key made-up-key", err)
	mustNotContain(t, "log line", buf.String(), testBotToken, "made-up-key")

	// An unset secret must not turn every gap between characters into a mark.
	if got := newSecretRedactor("", "").Clean("plain line"); got != "plain line" {
		t.Errorf("redactor without secrets changed the text: %q", got)
	}
	var none *secretRedactor
	if got := none.Clean("plain line"); got != "plain line" {
		t.Errorf("nil redactor changed the text: %q", got)
	}
	n, werr := r.Writer(io.Discard).Write([]byte("x " + testBotToken))
	if werr != nil || n != len("x "+testBotToken) {
		t.Errorf("Write = %d, %v: want the length it was given", n, werr)
	}
}

// Linking a chat by code: the log names the chat and the patient's id, not
// the code or the patient's name.
func TestHandleLinkCodeLog(t *testing.T) {
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"success":true,"patientId":"p-1","patientName":"Rania Odeh","botMessage":"Welcome"}`)
	}))
	defer web.Close()
	telegram := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"ok":true,"result":{"message_id":1,"date":1,"chat":{"id":900000101,"type":"private"}}}`)
	}))
	defer telegram.Close()

	oldClient := apiClient
	apiClient = NewAPIClient(&Config{APIBaseURL: web.URL, ServiceKey: "made-up-key"})
	defer func() { apiClient = oldClient }()
	b, err := bot.New(testBotToken, bot.WithServerURL(telegram.URL), bot.WithSkipGetMe())
	if err != nil {
		t.Fatal(err)
	}

	msg := &models.Message{Chat: models.Chat{ID: 900000101}, Text: "ABC234"}
	handled := false
	out := captureLog(t, func() { handled = handleLinkCode(context.Background(), b, msg, "900000101", "ABC234") })
	if !handled {
		t.Fatal("a linked code should be handled")
	}
	mustNotContain(t, "log of a linked code", out, "ABC234", "Rania", "Odeh")
	if !strings.Contains(out, "900000101") || !strings.Contains(out, "p-1") {
		t.Errorf("log of a linked code should keep the chat and the patient id:\n%s", out)
	}
}
