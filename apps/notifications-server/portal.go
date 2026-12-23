package main

// The patient bot's side of the patient portal (Phase 3). The web app decides, the bot relays
// (D20): every text a patient gets comes from the web app's answer, in their language, and is
// sent as it is. This file holds the four relays:
//
//   - /portal and /start portal ask /api/portal-bot/link and send the sign-in link reply;
//   - a typed 6-digit code (or /start pp_<code>) goes to /api/portal-bot/pairing/claim before
//     the link-code check (D23);
//   - a tap on a pp: button goes to /api/portal-bot/callback (pp:open asks for a link);
//   - a save-message answer with a reply gets that reply sent (handlers.go).
//
// Contract: docs/features/patient-portal/contract.md → "Bot ↔ web". Logs carry the route, the
// chat, statuses and sizes: never a code, a link, a text or a name.

import (
	"context"
	"log"
	"strconv"
	"strings"
	"unicode"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
)

const (
	portalLinkPath         = "/api/portal-bot/link"
	portalPairingClaimPath = "/api/portal-bot/pairing/claim"
	portalCallbackPath     = "/api/portal-bot/callback"

	// Every portal button's data starts with this; other taps are only acknowledged.
	portalCallbackPrefix = "pp:"
	// "Open my portal" under a notice or a reply: asks for a fresh sign-in link.
	portalOpenData = "pp:open"
	// Deep link payload of the QR on the sign-in screen: pp_<6 digits>.
	portalStartPrefix = "pp_"
	portalCodeDigits  = 6
	// Telegram's limits: callback data 1-64 bytes, a callback answer 0-200 characters.
	callbackDataMaxBytes   = 64
	callbackAnswerMaxRunes = 200

	// The bot's one text of its own (contract → "Bot ↔ web"): for a web app that can't answer
	// or doesn't have the portal routes yet.
	portalFallbackText = "Something went wrong. Please try again in a few minutes."
)

// portalTelegram is the part of *bot.Bot the portal relays use.
type portalTelegram interface {
	SendMessage(ctx context.Context, params *bot.SendMessageParams) (*models.Message, error)
	EditMessageText(ctx context.Context, params *bot.EditMessageTextParams) (*models.Message, error)
	AnswerCallbackQuery(ctx context.Context, params *bot.AnswerCallbackQueryParams) (bool, error)
}

// isPortalCommand matches /portal and /start portal in a private chat (the handler that
// newPatientBot registers). Anything else, and these words in a group, take today's path.
func isPortalCommand(update *models.Update) bool {
	msg := update.Message
	if msg == nil || msg.Chat.Type != models.ChatTypePrivate {
		return false
	}
	return portalCommandText(msg.Text)
}

func portalCommandText(text string) bool {
	fields := strings.Fields(text)
	switch len(fields) {
	case 1:
		cmd := strings.ToLower(fields[0])
		return cmd == "/portal" || strings.HasPrefix(cmd, "/portal@")
	case 2:
		return fields[0] == "/start" && fields[1] == "portal"
	}
	return false
}

// handlePortalCommand answers /portal, /start portal and a pp:open tap with the web app's
// sign-in link reply, or the fallback text when the web app can't give one.
func handlePortalCommand(ctx context.Context, tg portalTelegram, chatID int64) {
	var out portalLinkAnswer
	status, err := apiClient.PortalBotPost(ctx, portalLinkPath, portalLinkRequest{ChatID: formatID(chatID)}, &out)
	if err != nil || out.Reply == nil || strings.TrimSpace(out.Reply.Text) == "" {
		if status == 404 {
			log.Printf("ℹ️ Portal link | chat: %d | the web app has no portal routes (older version)", chatID)
		} else {
			log.Printf("⚠️ Portal link failed | chat: %d | status: %d | %s", chatID, status, safeError(err))
		}
		sendPortalReply(ctx, tg, chatID, &BotReply{Text: portalFallbackText})
		return
	}
	sendPortalReply(ctx, tg, chatID, out.Reply)
}

// pairingCodeFrom says whether a text is a portal sign-in code and what to hand to the claim
// route: the text as typed for a typed code (6 digits, Western or Arabic-Indic, spaces
// anywhere; the web normalizes), the digits for a /start pp_<digits> deep link.
func pairingCodeFrom(text string) (string, bool) {
	trimmed := strings.TrimSpace(text)
	if strings.HasPrefix(trimmed, "/") {
		fields := strings.Fields(trimmed)
		if len(fields) != 2 || fields[0] != "/start" || !strings.HasPrefix(fields[1], portalStartPrefix) {
			return "", false
		}
		digits := strings.TrimPrefix(fields[1], portalStartPrefix)
		if len(digits) != portalCodeDigits {
			return "", false
		}
		for _, r := range digits {
			if r < '0' || r > '9' {
				return "", false
			}
		}
		return digits, true
	}
	n := 0
	for _, r := range trimmed {
		switch {
		case unicode.IsSpace(r):
		case isCodeDigit(r):
			n++
		default:
			return "", false
		}
	}
	return text, n == portalCodeDigits
}

// isCodeDigit: 0-9, Arabic-Indic ٠-٩ and Extended Arabic-Indic ۰-۹ (Persian, Dari, Pashto, Urdu).
func isCodeDigit(r rune) bool {
	return (r >= '0' && r <= '9') || (r >= '\u0660' && r <= '\u0669') || (r >= '\u06F0' && r <= '\u06F9')
}

// handlePairingCode hands a sign-in code to the web app. It returns true when the code matched
// a sign-in screen: the web app's question was sent and nothing else happens. Otherwise today's
// handling runs (link code, thread, save), after the web app's reply if it sent one. A web app
// that can't answer, or has no portal yet, gets no patient-facing text here: the message is
// saved as it is today.
func handlePairingCode(ctx context.Context, tg portalTelegram, chatID int64, code string) bool {
	var out portalPairingClaimAnswer
	status, err := apiClient.PortalBotPost(ctx, portalPairingClaimPath,
		portalPairingClaimRequest{ChatID: formatID(chatID), Code: code}, &out)
	if err != nil {
		if status != 404 {
			log.Printf("⚠️ Portal pairing claim failed | chat: %d | status: %d | %s", chatID, status, safeError(err))
		}
		return false
	}
	if out.Reply != nil {
		sendPortalReply(ctx, tg, chatID, out.Reply)
	}
	if out.Matched {
		log.Printf("🔐 Portal sign-in code matched | chat: %d", chatID)
		return true
	}
	return false
}

// handlePortalCallback relays a button tap, as StaffBot.handleCallback does: private chats
// only, and every tap is answered (Telegram shows a progress bar until it is).
func handlePortalCallback(ctx context.Context, tg portalTelegram, q *models.CallbackQuery) {
	answer := func(text string) {
		if _, err := tg.AnswerCallbackQuery(ctx, &bot.AnswerCallbackQueryParams{
			CallbackQueryID: q.ID,
			Text:            truncateRunes(text, callbackAnswerMaxRunes),
		}); err != nil {
			log.Printf("⚠️ Portal: answer callback failed | %s", safeError(err))
		}
	}
	chat, messageID, ok := callbackChat(q)
	if !ok || chat.Type != models.ChatTypePrivate || q.From.ID == 0 ||
		!strings.HasPrefix(q.Data, portalCallbackPrefix) {
		answer("")
		return
	}
	chatID := chat.ID

	if q.Data == portalOpenData {
		answer("")
		handlePortalCommand(ctx, tg, chatID)
		return
	}

	var out portalCallbackAnswer
	status, err := apiClient.PortalBotPost(ctx, portalCallbackPath, portalCallbackRequest{
		ChatID:    formatID(chatID),
		FromID:    formatID(q.From.ID),
		Data:      q.Data,
		MessageID: messageID,
	}, &out)
	if err != nil {
		log.Printf("⚠️ Portal tap not relayed | chat: %d | status: %d | %s", chatID, status, safeError(err))
		answer(portalFallbackText)
		return
	}
	answer(out.Answer)
	if out.EditText != "" {
		// Without reply_markup the edit also takes the buttons away, so a tap counts once.
		if _, err := tg.EditMessageText(ctx, &bot.EditMessageTextParams{
			ChatID:             chatID,
			MessageID:          messageID,
			Text:               truncateRunes(out.EditText, maxMessageRunes),
			LinkPreviewOptions: &models.LinkPreviewOptions{IsDisabled: bot.True()},
		}); err != nil {
			log.Printf("⚠️ Portal: edit after tap failed | chat: %d | %s", chatID, safeError(err))
		}
	}
	if out.Reply != nil {
		sendPortalReply(ctx, tg, chatID, out.Reply)
	}
}

// callbackChat is the chat and message a tap came from. Telegram hands over an "inaccessible"
// message (chat and id only) when the bot can no longer read it, e.g. an old notice: its
// "Open my portal" button must still work. Taps on inline-mode messages have neither.
func callbackChat(q *models.CallbackQuery) (models.Chat, int, bool) {
	if m := q.Message.Message; m != nil {
		return m.Chat, m.ID, true
	}
	if m := q.Message.InaccessibleMessage; m != nil && m.Chat.ID != 0 {
		return m.Chat, m.MessageID, true
	}
	return models.Chat{}, 0, false
}

// sendSaveReply sends the reply a save-message answer carries (a portal patient wrote on
// Telegram: the message is kept, and they get a pointer to the portal).
func sendSaveReply(ctx context.Context, tg portalTelegram, chatID int64, saved *MessageSaveResponse) {
	if saved == nil || saved.Reply == nil {
		return
	}
	sendPortalReply(ctx, tg, chatID, saved.Reply)
}

// sendPortalReply sends a BotReply as plain text with no link preview. Telegram refuses some
// button URLs (http, localhost in development): the link then goes in the text, as
// StaffBot.replyWithButton does, and the callback buttons stay.
func sendPortalReply(ctx context.Context, tg portalTelegram, chatID int64, r *BotReply) {
	if r == nil || strings.TrimSpace(r.Text) == "" {
		return
	}
	url, label := "", ""
	if r.URLButton != nil {
		url, label = strings.TrimSpace(r.URLButton.URL), strings.TrimSpace(r.URLButton.Label)
	}
	params := &bot.SendMessageParams{
		ChatID:             chatID,
		Text:               truncateRunes(r.Text, maxMessageRunes),
		LinkPreviewOptions: &models.LinkPreviewOptions{IsDisabled: bot.True()},
	}
	inText := url != "" && label == "" // no label to put on a button
	if inText {
		params.Text = linkInText(r.Text, url)
		url = ""
	}
	params.ReplyMarkup = portalReplyMarkup(url, label, r.CallbackButtons)

	_, err := tg.SendMessage(ctx, params)
	if err != nil && url != "" && isButtonURLError(err) {
		params.Text = linkInText(r.Text, url)
		params.ReplyMarkup = portalReplyMarkup("", "", r.CallbackButtons)
		_, err = tg.SendMessage(ctx, params)
	}
	if err != nil {
		log.Printf("⚠️ Portal reply not sent | chat: %d | %s", chatID, safeError(err))
	}
}

func linkInText(text, url string) string {
	return truncateRunes(text, maxMessageRunes-len([]rune(url))-2) + "\n\n" + url
}

// portalReplyMarkup is the URL button's row (when url is set), then the callback rows. Buttons
// Telegram would refuse (no text, no data, data over 64 bytes) are left out. nil = no keyboard.
func portalReplyMarkup(url, label string, rows [][]CallbackButton) models.ReplyMarkup {
	var keyboard [][]models.InlineKeyboardButton
	if url != "" {
		keyboard = append(keyboard, []models.InlineKeyboardButton{{Text: label, URL: url}})
	}
	for _, r := range rows {
		row := make([]models.InlineKeyboardButton, 0, len(r))
		for _, b := range r {
			if strings.TrimSpace(b.Text) == "" || b.Data == "" || len(b.Data) > callbackDataMaxBytes {
				continue
			}
			row = append(row, models.InlineKeyboardButton{Text: b.Text, CallbackData: b.Data})
		}
		if len(row) > 0 {
			keyboard = append(keyboard, row)
		}
	}
	if len(keyboard) == 0 {
		return nil
	}
	return &models.InlineKeyboardMarkup{InlineKeyboard: keyboard}
}

func formatID(id int64) string { return strconv.FormatInt(id, 10) }

// safeError is an error for a log line: without a request address, and with configured secrets
// replaced (logsafe.go; main's log writer does this too).
func safeError(err error) string {
	if err == nil {
		return "no usable answer"
	}
	return secrets.Clean(withoutAddress(err).Error())
}
