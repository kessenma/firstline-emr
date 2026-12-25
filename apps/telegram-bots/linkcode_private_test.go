package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
)

// A link code ties a chat to one patient's record, so only a private chat with the bot may use
// one. In a group the text is handled like any other message.
func TestLinkCodeOnlyInPrivateChats(t *testing.T) {
	cases := []struct {
		chatType  models.ChatType
		wantLinks int
	}{
		{models.ChatTypePrivate, 1},
		{models.ChatTypeGroup, 0},
		{models.ChatTypeSupergroup, 0},
	}
	for _, c := range cases {
		var mu sync.Mutex
		paths := map[string]int{}
		web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			mu.Lock()
			paths[r.URL.Path]++
			mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			if strings.HasSuffix(r.URL.Path, "/link-patient") {
				io.WriteString(w, `{"success":true,"patientId":"p-1","botMessage":"Welcome"}`)
				return
			}
			io.WriteString(w, `{"success":true}`)
		}))
		telegram := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			io.WriteString(w, `{"ok":true,"result":{"message_id":1,"date":1,"chat":{"id":-100,"type":"group"}}}`)
		}))

		oldClient := apiClient
		apiClient = NewAPIClient(&Config{APIBaseURL: web.URL, ServiceKey: "made-up-key"})
		b, err := bot.New(testBotToken, bot.WithServerURL(telegram.URL), bot.WithSkipGetMe())
		if err != nil {
			t.Fatal(err)
		}
		update := &models.Update{Message: &models.Message{
			Chat: models.Chat{ID: -100, Type: c.chatType},
			From: &models.User{ID: 42},
			Text: "ABC234",
		}}
		messageHandler(context.Background(), b, update)

		mu.Lock()
		got := paths["/api/telegram-thread/link-patient"]
		mu.Unlock()
		if got != c.wantLinks {
			t.Errorf("%s chat: link-patient called %d times, want %d", c.chatType, got, c.wantLinks)
		}
		apiClient = oldClient
		web.Close()
		telegram.Close()
	}
}
