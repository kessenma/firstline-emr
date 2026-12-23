// Docs: https://docs.firstline.care/services/staff-bot/
package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
)

// The staff bot: a second Telegram bot, separate from the patient bot. It does
// two things: finishes a link that was started in the app, and delivers
// notices (outbox.go). Everything else happens in the app. See D1 and D12 in
// docs/features/staff-bot-plan.md.

const (
	staffBotHeartbeatEvery = 30 * time.Second
	codeAttemptsPerHour    = 5
)

// Fallback text when the web app can't be reached. Kept free of product and
// organization names: those come from the web app.
const (
	staffBotHelpText = "This bot only sends you notices from your team's app. " +
		"You can connect, pause or disconnect it in the app, under your profile's notification settings."
	staffBotAskCodeText = "To connect, open your profile in the app, choose Connect Telegram, " +
		"and tap the link it shows. Or send the 8-digit code from that screen here."
	staffBotErrorText   = "Something went wrong. Please try again from the app in a minute."
	staffBotTooManyText = "Too many codes tried. Please wait an hour, or use the link in the app instead."
)

// 8 digits, spaces or dashes allowed between them.
var staffCodeRegex = regexp.MustCompile(`^\d{4}[\s-]?\d{4}$`)

type StaffBot struct {
	cfg    *Config
	db     *sql.DB
	b      *bot.Bot
	outbox *Outbox
	botID  atomic.Int64

	attemptsMu sync.Mutex
	attempts   map[int64][]time.Time
}

// staffBotRunning is reported by /health.
var staffBotRunning atomic.Bool

func NewStaffBot(cfg *Config, db *sql.DB) (*StaffBot, error) {
	sb := &StaffBot{cfg: cfg, db: db, attempts: make(map[int64][]time.Time)}
	opts := append(telegramBotOptions(cfg),
		bot.WithDefaultHandler(sb.handleUpdate),
		bot.WithAllowedUpdates(bot.AllowedUpdates{"message", "my_chat_member", "callback_query"}),
		bot.WithErrorsHandler(func(err error) {
			// Polling errors, e.g. 409 when another server polls the same token.
			log.Printf("⚠️ Staff bot polling: %v", err)
			msg := err.Error()
			if strings.Contains(strings.ToLower(msg), "conflict") {
				msg = "Another server is using this bot token (Telegram returned 409). Use one bot per server."
			}
			recordStaffBotError(context.Background(), db, msg)
		}),
	)
	b, err := bot.New(cfg.StaffBotToken, opts...)
	if err != nil {
		return nil, err
	}
	sb.b = b
	sb.outbox = NewOutbox(db, b, NewRateLimiter(cfg.StaffBotPerSecond, nil), sb.botID.Load)
	return sb, nil
}

// Start writes the bot's identity, then runs polling, the outbox and the
// heartbeat until ctx ends.
func (sb *StaffBot) Start(ctx context.Context) {
	me, err := sb.b.GetMe(ctx)
	if err != nil {
		log.Printf("❌ Staff bot: getMe failed: %v", err)
		recordStaffBotError(ctx, sb.db, "Telegram getMe failed: "+err.Error())
		return
	}
	sb.botID.Store(me.ID)
	if err := writeStaffBotIdentity(ctx, sb.db, me.ID, me.Username, tokenHint(sb.cfg.StaffBotToken), apnsConfigured()); err != nil {
		log.Printf("❌ Staff bot: recording identity: %v", err)
	}
	log.Printf("✅ Staff bot started as @%s", me.Username)

	staffBotRunning.Store(true)
	defer staffBotRunning.Store(false)

	go sb.outbox.Run(ctx, sb.cfg.DatabaseURL)
	go sb.heartbeat(ctx)
	sb.b.Start(ctx)
}

func (sb *StaffBot) heartbeat(ctx context.Context) {
	t := time.NewTicker(staffBotHeartbeatEvery)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if _, err := sb.db.ExecContext(ctx,
				`UPDATE staff_bot_settings SET bot_heartbeat_at = now(), apns_configured = $1 WHERE id = 1`,
				apnsConfigured()); err != nil {
				log.Printf("⚠️ Staff bot heartbeat: %v", err)
			}
		}
	}
}

// writeStaffBotIdentity records which bot is running. If it's a different bot
// from last time, existing links can't work (Telegram only lets a bot message
// people who started it), so they're marked for relinking.
func writeStaffBotIdentity(ctx context.Context, db *sql.DB, botID int64, username, hint string, apns bool) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO staff_bot_settings (id, bot_id, bot_username, bot_token_hint, bot_heartbeat_at, apns_configured, bot_last_error, bot_last_error_at)
		VALUES (1, $1, $2, $3, now(), $4, NULL, NULL)
		ON CONFLICT (id) DO UPDATE SET bot_id = $1, bot_username = $2, bot_token_hint = $3,
			bot_heartbeat_at = now(), apns_configured = $4, bot_last_error = NULL, bot_last_error_at = NULL`,
		botID, username, hint, apns); err != nil {
		return err
	}
	res, err := tx.ExecContext(ctx, `
		UPDATE staff_bot_links SET status = 'needs_relink', updated_at = now()
		WHERE bot_id <> $1 AND status <> 'needs_relink'`, botID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n > 0 {
		log.Printf("⚠️ Staff bot: a different bot than before; %d link(s) now need relinking", n)
	}
	return tx.Commit()
}

// tokenHint is the first two and last two characters, e.g. "71…xQ".
func tokenHint(token string) string {
	if len(token) < 8 {
		return "…"
	}
	return token[:2] + "…" + token[len(token)-2:]
}

func apnsConfigured() bool { return voipPusher != nil }

func (sb *StaffBot) handleUpdate(ctx context.Context, b *bot.Bot, update *models.Update) {
	if update.MyChatMember != nil {
		sb.handleChatMember(ctx, update.MyChatMember)
		return
	}
	if update.CallbackQuery != nil {
		sb.handleCallback(ctx, update.CallbackQuery)
		return
	}
	msg := update.Message
	if msg == nil || msg.From == nil {
		return
	}
	// Staff notices are private. Leave any group someone adds the bot to.
	if msg.Chat.Type != models.ChatTypePrivate {
		b.LeaveChat(ctx, &bot.LeaveChatParams{ChatID: msg.Chat.ID})
		return
	}

	text := strings.TrimSpace(msg.Text)
	switch {
	case strings.HasPrefix(text, "/start"):
		payload := strings.TrimSpace(strings.TrimPrefix(text, "/start"))
		if payload == "" {
			sb.reply(ctx, msg.Chat.ID, staffBotAskCodeText)
			return
		}
		sb.claim(ctx, msg, claimRequest{Token: payload})
	case staffCodeRegex.MatchString(text):
		if !sb.allowCodeAttempt(msg.Chat.ID) {
			sb.reply(ctx, msg.Chat.ID, staffBotTooManyText)
			return
		}
		code := strings.NewReplacer(" ", "", "-", "").Replace(text)
		sb.claim(ctx, msg, claimRequest{Code: code})
	case text == "/stop":
		sb.unlink(ctx, msg)
	case text == "/app":
		sb.appLink(ctx, msg)
	default:
		sb.reply(ctx, msg.Chat.ID, staffBotHelpText)
	}
}

func (sb *StaffBot) handleChatMember(ctx context.Context, u *models.ChatMemberUpdated) {
	if u.Chat.Type != models.ChatTypePrivate {
		switch u.NewChatMember.Type {
		case models.ChatMemberTypeMember, models.ChatMemberTypeAdministrator:
			sb.b.LeaveChat(ctx, &bot.LeaveChatParams{ChatID: u.Chat.ID})
		}
		return
	}
	var err error
	switch u.NewChatMember.Type {
	case models.ChatMemberTypeBanned: // the user blocked the bot
		_, err = sb.db.ExecContext(ctx, `
			UPDATE staff_bot_links SET status = 'blocked', last_error = 'Blocked the bot in Telegram',
				last_error_at = now(), updated_at = now()
			WHERE chat_id = $1 AND status IN ('active', 'paused')`, u.Chat.ID)
	case models.ChatMemberTypeMember: // unblocked
		_, err = sb.db.ExecContext(ctx, `
			UPDATE staff_bot_links SET status = 'active', last_error = NULL, updated_at = now()
			WHERE chat_id = $1 AND status = 'blocked' AND bot_id = $2`, u.Chat.ID, sb.botID.Load())
	}
	if err != nil {
		log.Printf("❌ Staff bot: chat member update: %v", err)
	}
}

// allowCodeAttempt limits typed codes per chat: 5 an hour.
func (sb *StaffBot) allowCodeAttempt(chatID int64) bool {
	sb.attemptsMu.Lock()
	defer sb.attemptsMu.Unlock()
	cutoff := time.Now().Add(-time.Hour)
	recent := sb.attempts[chatID][:0]
	for _, t := range sb.attempts[chatID] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= codeAttemptsPerHour {
		sb.attempts[chatID] = recent
		return false
	}
	sb.attempts[chatID] = append(recent, time.Now())
	return true
}

type claimRequest struct {
	Token             string `json:"token,omitempty"`
	Code              string `json:"code,omitempty"`
	TelegramUserID    int64  `json:"telegramUserId"`
	ChatID            int64  `json:"chatId"`
	TelegramUsername  string `json:"telegramUsername,omitempty"`
	TelegramFirstName string `json:"telegramFirstName,omitempty"`
	BotID             int64  `json:"botId"`
}

type staffBotReply struct {
	Reply string `json:"reply"`
	// Optional link button under the reply.
	ButtonURL   string `json:"buttonUrl,omitempty"`
	ButtonLabel string `json:"buttonLabel,omitempty"`
}

func (sb *StaffBot) claim(ctx context.Context, msg *models.Message, req claimRequest) {
	req.TelegramUserID = msg.From.ID
	req.ChatID = msg.Chat.ID
	req.TelegramUsername = msg.From.Username
	req.TelegramFirstName = msg.From.FirstName
	req.BotID = sb.botID.Load()

	var out staffBotReply
	if err := sb.callWeb(ctx, "/api/staff-bot/internal/claim", req, &out); err != nil || out.Reply == "" {
		log.Printf("❌ Staff bot: link claim failed: %v", err)
		sb.reply(ctx, msg.Chat.ID, staffBotErrorText)
		return
	}
	sb.reply(ctx, msg.Chat.ID, out.Reply)
}

func (sb *StaffBot) unlink(ctx context.Context, msg *models.Message) {
	var out staffBotReply
	body := map[string]int64{"telegramUserId": msg.From.ID}
	if err := sb.callWeb(ctx, "/api/staff-bot/internal/unlink", body, &out); err != nil || out.Reply == "" {
		log.Printf("❌ Staff bot: unlink failed: %v", err)
		sb.reply(ctx, msg.Chat.ID, staffBotErrorText)
		return
	}
	sb.reply(ctx, msg.Chat.ID, out.Reply)
}

// confirmAnswer is the web app's decision on a confirmation tap.
type confirmAnswer struct {
	Answer   string `json:"answer"`
	EditText string `json:"editText"`
}

// handleCallback relays a tap on a confirmation button to the web app, which
// decides (organization sign-in plan, D6). The bot only shows the result.
func (sb *StaffBot) handleCallback(ctx context.Context, q *models.CallbackQuery) {
	answer := func(text string) {
		if _, err := sb.b.AnswerCallbackQuery(ctx, &bot.AnswerCallbackQueryParams{
			CallbackQueryID: q.ID,
			Text:            text,
		}); err != nil {
			log.Printf("⚠️ Staff bot: answer callback failed: %v", err)
		}
	}
	msg := q.Message.Message
	// Only buttons on the bot's own messages in a private chat.
	if msg == nil || msg.Chat.Type != models.ChatTypePrivate || q.From.ID == 0 {
		answer("")
		return
	}
	var out confirmAnswer
	body := map[string]any{"telegramUserId": q.From.ID, "data": q.Data}
	if err := sb.callWeb(ctx, "/api/staff-bot/internal/confirm", body, &out); err != nil {
		log.Printf("❌ Staff bot: confirm failed: %v", err)
		answer(staffBotErrorText)
		return
	}
	answer(out.Answer)
	if out.EditText != "" {
		if _, err := sb.b.EditMessageText(ctx, &bot.EditMessageTextParams{
			ChatID:    msg.Chat.ID,
			MessageID: msg.ID,
			Text:      out.EditText,
		}); err != nil {
			log.Printf("⚠️ Staff bot: edit after confirm failed: %v", err)
		}
	}
}

// appLink answers /app with this server's app setup page, for connected staff.
func (sb *StaffBot) appLink(ctx context.Context, msg *models.Message) {
	var out staffBotReply
	body := map[string]int64{"telegramUserId": msg.From.ID}
	if err := sb.callWeb(ctx, "/api/staff-bot/internal/app-link", body, &out); err != nil || out.Reply == "" {
		log.Printf("❌ Staff bot: app link failed: %v", err)
		sb.reply(ctx, msg.Chat.ID, staffBotErrorText)
		return
	}
	sb.replyWithButton(ctx, msg.Chat.ID, out.Reply, out.ButtonURL, out.ButtonLabel)
}

// replyWithButton is reply with an optional URL button. Telegram refuses some
// button URLs (localhost in development); the link then goes in the text.
func (sb *StaffBot) replyWithButton(ctx context.Context, chatID int64, text, url, label string) {
	if url == "" {
		sb.reply(ctx, chatID, text)
		return
	}
	d := &Delivery{ButtonURL: url, ButtonLabel: label}
	params := &bot.SendMessageParams{
		ChatID:             chatID,
		Text:               text,
		ReplyMarkup:        buttonMarkup(d),
		LinkPreviewOptions: &models.LinkPreviewOptions{IsDisabled: bot.True()},
	}
	_, err := sb.b.SendMessage(ctx, params)
	if err != nil && isButtonURLError(err) {
		params.ReplyMarkup = nil
		params.Text = text + "\n\n" + url
		_, err = sb.b.SendMessage(ctx, params)
	}
	if err != nil {
		log.Printf("⚠️ Staff bot: reply failed: %v", err)
	}
}

// reply answers a message directly. Replies are rare and one per incoming
// message, so they don't go through the outbox.
func (sb *StaffBot) reply(ctx context.Context, chatID int64, text string) {
	if _, err := sb.b.SendMessage(ctx, &bot.SendMessageParams{
		ChatID:             chatID,
		Text:               text,
		LinkPreviewOptions: &models.LinkPreviewOptions{IsDisabled: bot.True()},
	}); err != nil {
		log.Printf("⚠️ Staff bot: reply failed: %v", err)
	}
}

func (sb *StaffBot) callWeb(ctx context.Context, path string, body, out any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sb.cfg.APIBaseURL+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+sb.cfg.ServiceKey)
	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s returned %d", path, resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
