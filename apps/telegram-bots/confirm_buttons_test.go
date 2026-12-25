package main

import (
	"strings"
	"testing"

	"github.com/go-telegram/bot/models"
)

func TestButtonMarkupCallbackRows(t *testing.T) {
	d := &Delivery{CallbackButtons: [][]CallbackButton{
		{{Text: "12", Data: "c:id:12"}, {Text: "47", Data: "c:id:47"}, {Text: "88", Data: "c:id:88"}},
		{{Text: "Not me", Data: "c:id:no"}},
	}}
	m, ok := buttonMarkup(d).(*models.InlineKeyboardMarkup)
	if !ok {
		t.Fatalf("want an inline keyboard")
	}
	if len(m.InlineKeyboard) != 2 || len(m.InlineKeyboard[0]) != 3 || len(m.InlineKeyboard[1]) != 1 {
		t.Fatalf("rows: %+v", m.InlineKeyboard)
	}
	if b := m.InlineKeyboard[0][1]; b.Text != "47" || b.CallbackData != "c:id:47" || b.URL != "" {
		t.Fatalf("button: %+v", b)
	}
}

func TestButtonMarkupSkipsBadCallbackButtons(t *testing.T) {
	d := &Delivery{CallbackButtons: [][]CallbackButton{
		{{Text: "", Data: "c:id:1"}, {Text: "x", Data: strings.Repeat("a", 65)}},
	}, ButtonURL: "https://emr.example.org/app", ButtonLabel: "Open"}
	m, ok := buttonMarkup(d).(*models.InlineKeyboardMarkup)
	if !ok || m.InlineKeyboard[0][0].URL != "https://emr.example.org/app" {
		t.Fatalf("invalid callback buttons should fall back to the URL button: %+v", m)
	}
}

func TestButtonMarkupNoneRemovesKeyboard(t *testing.T) {
	if buttonMarkup(&Delivery{}) != nil {
		t.Fatalf("an edit without buttons must send no markup, so Telegram removes the old buttons")
	}
}
