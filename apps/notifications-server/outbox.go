// Docs: https://docs.firstline.care/services/staff-bot/
package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/rand"
	"strings"
	"sync"
	"time"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
	"github.com/lib/pq"
)

// The outbox: the web app inserts rows into notification_deliveries and sends
// pg_notify('staff_bot_outbox'); this worker claims them in priority order,
// paces them (ratelimit.go), sends, and records the result. See "Flows" and
// "Rate limits" in docs/features/staff-bot-plan.md.

const (
	outboxNotifyChannel = "staff_bot_outbox"
	outboxPollEvery     = 5 * time.Second
	outboxStaleAfter    = 2 * time.Minute
	outboxMaxAttempts   = 5
	settingsCacheFor    = 5 * time.Second
	maxMessageRunes     = 3500 // Telegram allows 4096; leave room
)

// Backoff after a failed attempt (network, 5xx). Index = attempts so far - 1.
var outboxBackoff = []time.Duration{5 * time.Second, 30 * time.Second, 2 * time.Minute, 10 * time.Minute}

// telegramSender is the part of *bot.Bot the outbox uses.
type telegramSender interface {
	SendMessage(ctx context.Context, params *bot.SendMessageParams) (*models.Message, error)
	EditMessageText(ctx context.Context, params *bot.EditMessageTextParams) (*models.Message, error)
	DeleteMessage(ctx context.Context, params *bot.DeleteMessageParams) (bool, error)
}

// Delivery is one claimed outbox row.
type Delivery struct {
	ID               string
	UserID           string
	Kind             string
	Text             string
	ButtonURL        string
	ButtonLabel      string
	Silent           bool
	Action           string
	TargetDeliveryID string
	Attempts         int
	ExpiresAt        time.Time
	ChatID           int64 // preset only for link events (no link yet / any more)
	// Buttons that answer back to the bot (confirmations), as rows.
	CallbackButtons [][]CallbackButton
}

// CallbackButton is one confirmation button: label and the data Telegram
// sends back when it's tapped.
type CallbackButton struct {
	Text string `json:"text"`
	Data string `json:"data"`
}

// Kinds that go out even when the bot is switched off or the user isn't
// approved yet: they are about the link itself.
func isLinkKind(kind string) bool { return kind == "link_event" || kind == "test" }

type Outbox struct {
	db      *sql.DB
	sender  telegramSender
	limiter *RateLimiter
	now     func() time.Time
	sleep   func(context.Context, time.Duration) bool
	wake    chan struct{}
	slept   []time.Duration // tests only

	botID func() int64

	settingsMu   sync.Mutex
	settingsAt   time.Time
	enabledCache bool
}

func NewOutbox(db *sql.DB, sender telegramSender, limiter *RateLimiter, botID func() int64) *Outbox {
	return &Outbox{
		db:      db,
		sender:  sender,
		limiter: limiter,
		now:     time.Now,
		sleep:   sleepCtx,
		wake:    make(chan struct{}, 1),
		botID:   botID,
	}
}

func sleepCtx(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// Wake makes the worker look at the queue now.
func (o *Outbox) Wake() {
	select {
	case o.wake <- struct{}{}:
	default:
	}
}

// Run drains the queue until ctx ends.
func (o *Outbox) Run(ctx context.Context, databaseURL string) {
	if databaseURL != "" {
		go o.listen(ctx, databaseURL)
	}
	lastReclaim := time.Time{}
	lastCleanup := time.Time{}
	lastSweep := time.Time{}
	for {
		if ctx.Err() != nil {
			return
		}
		if o.now().Sub(lastReclaim) > 30*time.Second {
			o.reclaimStale(ctx)
			lastReclaim = o.now()
		}
		if o.now().Sub(lastCleanup) > 6*time.Hour {
			o.cleanup(ctx)
			lastCleanup = o.now()
		}
		if o.now().Sub(lastSweep) > 30*time.Second {
			o.sweepRead(ctx)
			lastSweep = o.now()
		}
		if n := o.Drain(ctx); n > 0 {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-o.wake:
		case <-time.After(o.untilNextDue(ctx)):
		}
	}
}

func (o *Outbox) listen(ctx context.Context, databaseURL string) {
	listener := pq.NewListener(databaseURL, time.Second, time.Minute, func(ev pq.ListenerEventType, err error) {
		if err != nil {
			log.Printf("⚠️ Staff bot outbox listener: %v", err)
		}
	})
	defer listener.Close()
	if err := listener.Listen(outboxNotifyChannel); err != nil {
		log.Printf("⚠️ Staff bot outbox: LISTEN failed, polling only: %v", err)
		return
	}
	for {
		select {
		case <-ctx.Done():
			return
		case <-listener.Notify:
			o.Wake()
		case <-time.After(90 * time.Second):
			go listener.Ping()
		}
	}
}

// untilNextDue is how long until the earliest waiting row is due, capped at
// the poll interval. Rows put back for the per-chat gap or a 429 are due in
// about a second; without this they'd wait for the next poll.
func (o *Outbox) untilNextDue(ctx context.Context) time.Duration {
	var secs sql.NullFloat64
	err := o.db.QueryRowContext(ctx, `
		SELECT EXTRACT(EPOCH FROM min(next_attempt_at) - now())
		FROM notification_deliveries WHERE channel = 'staff_bot' AND status = 'pending'`).Scan(&secs)
	if err != nil || !secs.Valid {
		return outboxPollEvery
	}
	d := time.Duration(secs.Float64*float64(time.Second)) + 20*time.Millisecond
	if d < 20*time.Millisecond {
		d = 20 * time.Millisecond
	}
	if d > outboxPollEvery {
		d = outboxPollEvery
	}
	return d
}

// Drain processes every row that is due now and returns how many it handled.
func (o *Outbox) Drain(ctx context.Context) int {
	handled := 0
	for ctx.Err() == nil {
		d, err := o.claimNext(ctx)
		if err != nil {
			log.Printf("❌ Staff bot outbox: claim failed: %v", err)
			return handled
		}
		if d == nil {
			return handled
		}
		o.process(ctx, d)
		handled++
	}
	return handled
}

func (o *Outbox) claimNext(ctx context.Context) (*Delivery, error) {
	row := o.db.QueryRowContext(ctx, `
		UPDATE notification_deliveries SET status = 'sending', locked_at = now()
		WHERE id = (
			SELECT id FROM notification_deliveries
			WHERE channel = 'staff_bot' AND status = 'pending' AND next_attempt_at <= now()
			ORDER BY priority, created_at
			FOR UPDATE SKIP LOCKED
			LIMIT 1
		)
		RETURNING id, user_id, kind, COALESCE(text, ''), COALESCE(button_url, ''),
			COALESCE(button_label, ''), silent, action, COALESCE(target_delivery_id::text, ''),
			attempts, expires_at, COALESCE(chat_id, 0), COALESCE(callback_buttons::text, '')`)
	var d Delivery
	var buttons string
	err := row.Scan(&d.ID, &d.UserID, &d.Kind, &d.Text, &d.ButtonURL, &d.ButtonLabel, &d.Silent,
		&d.Action, &d.TargetDeliveryID, &d.Attempts, &d.ExpiresAt, &d.ChatID, &buttons)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if buttons != "" {
		if jerr := json.Unmarshal([]byte(buttons), &d.CallbackButtons); jerr != nil {
			log.Printf("⚠️ Staff bot outbox: bad callback_buttons on %s: %v", d.ID, jerr)
			d.CallbackButtons = nil
		}
	}
	return &d, nil
}

func (o *Outbox) enabled(ctx context.Context) bool {
	o.settingsMu.Lock()
	defer o.settingsMu.Unlock()
	// Only "on" is cached. "Off" drops the row, so check again first: an admin
	// may have just switched it back on.
	if o.enabledCache && o.now().Sub(o.settingsAt) < settingsCacheFor {
		return true
	}
	var enabled bool
	err := o.db.QueryRowContext(ctx, `SELECT enabled FROM staff_bot_settings WHERE id = 1`).Scan(&enabled)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		log.Printf("⚠️ Staff bot outbox: reading settings: %v", err)
	}
	o.enabledCache = enabled
	o.settingsAt = o.now()
	return enabled
}

// recipient is where and whether a delivery may go.
type recipient struct {
	chatID     int64
	dropReason string
}

func (o *Outbox) resolveRecipient(ctx context.Context, d *Delivery) recipient {
	var (
		authorized sql.NullBool
		status     sql.NullString
		chatID     sql.NullInt64
		linkBotID  sql.NullInt64
	)
	err := o.db.QueryRowContext(ctx, `
		SELECT u.authorized, l.status, l.chat_id, l.bot_id
		FROM users u LEFT JOIN staff_bot_links l ON l.user_id = u.id
		WHERE u.id = $1`, d.UserID).Scan(&authorized, &status, &chatID, &linkBotID)
	if errors.Is(err, sql.ErrNoRows) {
		return recipient{dropReason: "unlinked"}
	}
	if err != nil {
		return recipient{dropReason: "error:" + err.Error()}
	}

	// Link events carry their own chat: they go to whoever claimed or held
	// the link, which may no longer be linked.
	if d.Kind == "link_event" && d.ChatID != 0 {
		return recipient{chatID: d.ChatID}
	}
	if !isLinkKind(d.Kind) && !authorized.Bool {
		return recipient{dropReason: "user_inactive"}
	}
	if !status.Valid {
		return recipient{dropReason: "unlinked"}
	}
	if current := o.botID(); current != 0 && linkBotID.Int64 != current {
		return recipient{dropReason: "unlinked"}
	}
	switch status.String {
	case "active":
		return recipient{chatID: chatID.Int64}
	case "paused":
		if d.Kind == "test" {
			return recipient{chatID: chatID.Int64}
		}
		return recipient{dropReason: "paused"}
	case "blocked":
		return recipient{dropReason: "blocked"}
	default:
		return recipient{dropReason: "unlinked"}
	}
}

func (o *Outbox) process(ctx context.Context, d *Delivery) {
	if !o.now().Before(d.ExpiresAt) {
		o.drop(ctx, d, "expired")
		return
	}
	if !isLinkKind(d.Kind) && !o.enabled(ctx) {
		o.drop(ctx, d, "disabled")
		return
	}

	to := o.resolveRecipient(ctx, d)
	if strings.HasPrefix(to.dropReason, "error:") {
		o.retry(ctx, d, errors.New(strings.TrimPrefix(to.dropReason, "error:")))
		return
	}
	if to.dropReason != "" {
		o.drop(ctx, d, to.dropReason)
		return
	}

	// Edits and deletes need the earlier message.
	var targetMessageID, targetChatID int64
	if d.Action == "edit" || d.Action == "delete" {
		err := o.db.QueryRowContext(ctx, `
			SELECT COALESCE(provider_message_id, 0), COALESCE(chat_id, 0)
			FROM notification_deliveries WHERE id = $1`, d.TargetDeliveryID).
			Scan(&targetMessageID, &targetChatID)
		if err != nil || targetMessageID == 0 || targetChatID != to.chatID {
			o.drop(ctx, d, "superseded")
			return
		}
	}

	// Pace. A busy chat goes back in the queue so other chats aren't held up.
	for {
		wait, chatBusy := o.limiter.Reserve(to.chatID)
		if wait == 0 {
			break
		}
		if chatBusy {
			o.reschedule(ctx, d, wait)
			return
		}
		if !o.sleep(ctx, wait) {
			o.reschedule(ctx, d, 0)
			return
		}
	}

	var (
		messageID int64
		err       error
	)
	switch d.Action {
	case "edit":
		_, err = o.sender.EditMessageText(ctx, &bot.EditMessageTextParams{
			ChatID:      to.chatID,
			MessageID:   int(targetMessageID),
			Text:        truncateRunes(d.Text, maxMessageRunes),
			ReplyMarkup: buttonMarkup(d),
		})
		messageID = targetMessageID
	case "delete":
		_, err = o.sender.DeleteMessage(ctx, &bot.DeleteMessageParams{
			ChatID:    to.chatID,
			MessageID: int(targetMessageID),
		})
	default:
		messageID, err = o.send(ctx, to.chatID, d)
	}

	if err != nil {
		o.handleSendError(ctx, d, to.chatID, err)
		return
	}
	o.markSent(ctx, d, to.chatID, messageID)
}

func (o *Outbox) send(ctx context.Context, chatID int64, d *Delivery) (int64, error) {
	params := &bot.SendMessageParams{
		ChatID:              chatID,
		Text:                truncateRunes(d.Text, maxMessageRunes),
		ProtectContent:      true,
		DisableNotification: d.Silent,
		LinkPreviewOptions:  &models.LinkPreviewOptions{IsDisabled: bot.True()},
	}
	if markup := buttonMarkup(d); markup != nil {
		params.ReplyMarkup = markup
	}
	msg, err := o.sender.SendMessage(ctx, params)
	if err != nil && params.ReplyMarkup != nil && isButtonURLError(err) {
		// Telegram refuses some URLs in buttons (e.g. localhost in dev). Put
		// the link in the text instead.
		params.ReplyMarkup = nil
		params.Text = truncateRunes(d.Text, maxMessageRunes-len(d.ButtonURL)-2) + "\n\n" + d.ButtonURL
		msg, err = o.sender.SendMessage(ctx, params)
	}
	if err != nil {
		return 0, err
	}
	return int64(msg.ID), nil
}

func buttonMarkup(d *Delivery) models.ReplyMarkup {
	if len(d.CallbackButtons) > 0 {
		rows := make([][]models.InlineKeyboardButton, 0, len(d.CallbackButtons))
		for _, r := range d.CallbackButtons {
			row := make([]models.InlineKeyboardButton, 0, len(r))
			for _, b := range r {
				if b.Text == "" || b.Data == "" || len(b.Data) > 64 {
					continue
				}
				row = append(row, models.InlineKeyboardButton{Text: b.Text, CallbackData: b.Data})
			}
			if len(row) > 0 {
				rows = append(rows, row)
			}
		}
		if len(rows) > 0 {
			return &models.InlineKeyboardMarkup{InlineKeyboard: rows}
		}
	}
	if d.ButtonURL == "" {
		return nil
	}
	label := d.ButtonLabel
	if label == "" {
		label = "Open"
	}
	return &models.InlineKeyboardMarkup{
		InlineKeyboard: [][]models.InlineKeyboardButton{{{Text: label, URL: d.ButtonURL}}},
	}
}

func isButtonURLError(err error) bool {
	if !errors.Is(err, bot.ErrorBadRequest) {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "button_url") || strings.Contains(msg, "url host is empty") ||
		strings.Contains(msg, "wrong http url") || strings.Contains(msg, "unsupported url protocol")
}

func (o *Outbox) handleSendError(ctx context.Context, d *Delivery, chatID int64, err error) {
	var tooMany *bot.TooManyRequestsError
	switch {
	case errors.As(err, &tooMany):
		pause := time.Duration(tooMany.RetryAfter)*time.Second + time.Duration(rand.Intn(500))*time.Millisecond
		log.Printf("⏳ Staff bot: Telegram asked to slow down for %ds", tooMany.RetryAfter)
		o.limiter.Pause(pause)
		o.reschedule(ctx, d, pause)

	case errors.Is(err, bot.ErrorForbidden):
		msg := strings.ToLower(err.Error())
		status := "blocked"
		if strings.Contains(msg, "deactivated") {
			status = "needs_relink"
		}
		o.setLinkStatusByChat(ctx, chatID, status, err.Error())
		o.drop(ctx, d, "blocked")

	case errors.Is(err, bot.ErrorBadRequest):
		msg := strings.ToLower(err.Error())
		if strings.Contains(msg, "chat not found") {
			o.setLinkStatusByChat(ctx, chatID, "needs_relink", err.Error())
			o.drop(ctx, d, "unlinked")
			return
		}
		if d.Action != "send" && (strings.Contains(msg, "message is not modified") ||
			strings.Contains(msg, "message to edit not found") ||
			strings.Contains(msg, "message to delete not found") ||
			strings.Contains(msg, "message can't be deleted")) {
			o.drop(ctx, d, "superseded")
			return
		}
		o.fail(ctx, d, err)

	case errors.Is(err, bot.ErrorUnauthorized):
		// The token was revoked. Nothing will work until someone fixes it.
		recordStaffBotError(ctx, o.db, "Telegram rejected the bot token (unauthorized)")
		o.retry(ctx, d, err)

	default:
		o.retry(ctx, d, err)
	}
}

func (o *Outbox) markSent(ctx context.Context, d *Delivery, chatID, messageID int64) {
	_, err := o.db.ExecContext(ctx, `
		UPDATE notification_deliveries
		SET status = 'sent', sent_at = now(), text = NULL, locked_at = NULL,
			chat_id = $2, provider_message_id = NULLIF($3, 0), attempts = attempts + 1, last_error = NULL
		WHERE id = $1`, d.ID, chatID, messageID)
	if err != nil {
		log.Printf("❌ Staff bot outbox: marking %s sent: %v", d.ID, err)
	}
	if d.Kind != "link_event" {
		o.db.ExecContext(ctx, `UPDATE staff_bot_links SET last_delivery_at = now() WHERE user_id = $1`, d.UserID)
	}
}

func (o *Outbox) drop(ctx context.Context, d *Delivery, reason string) {
	_, err := o.db.ExecContext(ctx, `
		UPDATE notification_deliveries
		SET status = 'dropped', drop_reason = $2, text = NULL, locked_at = NULL
		WHERE id = $1`, d.ID, reason)
	if err != nil {
		log.Printf("❌ Staff bot outbox: dropping %s: %v", d.ID, err)
	}
}

func (o *Outbox) fail(ctx context.Context, d *Delivery, cause error) {
	_, err := o.db.ExecContext(ctx, `
		UPDATE notification_deliveries
		SET status = 'failed', text = NULL, locked_at = NULL, attempts = attempts + 1, last_error = $2
		WHERE id = $1`, d.ID, truncateRunes(cause.Error(), 500))
	if err != nil {
		log.Printf("❌ Staff bot outbox: failing %s: %v", d.ID, err)
	}
	log.Printf("❌ Staff bot: delivery %s failed: %v", d.ID, cause)
}

// retry puts a row back with backoff, or fails it after the last attempt.
func (o *Outbox) retry(ctx context.Context, d *Delivery, cause error) {
	attempt := d.Attempts + 1
	if attempt >= outboxMaxAttempts {
		o.fail(ctx, d, cause)
		return
	}
	wait := outboxBackoff[min(attempt-1, len(outboxBackoff)-1)]
	_, err := o.db.ExecContext(ctx, `
		UPDATE notification_deliveries
		SET status = 'pending', locked_at = NULL, attempts = attempts + 1,
			next_attempt_at = now() + make_interval(secs => $2), last_error = $3
		WHERE id = $1`, d.ID, wait.Seconds(), truncateRunes(cause.Error(), 500))
	if err != nil {
		log.Printf("❌ Staff bot outbox: rescheduling %s: %v", d.ID, err)
	}
}

// reschedule puts a row back without counting an attempt (rate limits).
func (o *Outbox) reschedule(ctx context.Context, d *Delivery, after time.Duration) {
	_, err := o.db.ExecContext(context.WithoutCancel(ctx), `
		UPDATE notification_deliveries
		SET status = 'pending', locked_at = NULL, next_attempt_at = now() + make_interval(secs => $2)
		WHERE id = $1`, d.ID, after.Seconds())
	if err != nil {
		log.Printf("❌ Staff bot outbox: rescheduling %s: %v", d.ID, err)
	}
}

func (o *Outbox) setLinkStatusByChat(ctx context.Context, chatID int64, status, reason string) {
	_, err := o.db.ExecContext(ctx, `
		UPDATE staff_bot_links
		SET status = $2, last_error = $3, last_error_at = now(), updated_at = now()
		WHERE chat_id = $1`, chatID, status, truncateRunes(reason, 500))
	if err != nil {
		log.Printf("❌ Staff bot: updating link status: %v", err)
	}
}

// reclaimStale returns rows a crashed worker left in 'sending'. Delivery is
// at least once: a crash right after Telegram accepted a message can send it
// twice.
func (o *Outbox) reclaimStale(ctx context.Context) {
	res, err := o.db.ExecContext(ctx, `
		UPDATE notification_deliveries SET status = 'pending', locked_at = NULL
		WHERE status = 'sending' AND locked_at < now() - make_interval(secs => $1)`,
		outboxStaleAfter.Seconds())
	if err != nil {
		log.Printf("⚠️ Staff bot outbox: reclaim: %v", err)
		return
	}
	if n, _ := res.RowsAffected(); n > 0 {
		log.Printf("♻️ Staff bot outbox: reclaimed %d stuck deliveries", n)
	}
}

// sweepRead queues a delete for each sent notice that has since been read in
// the app, when the admin has turned on delete_on_read. Read means the
// notification's user_notifications row is read (however it was marked: web,
// app sync or the /go link), or for a patient-message notice, that the person
// has opened the thread (their patient_message_notices row is gone). Telegram
// lets bots delete their messages for 48 hours; 47 leaves a margin. The dedupe
// key makes it run at most once per message.
func (o *Outbox) sweepRead(ctx context.Context) int64 {
	res, err := o.db.ExecContext(ctx, `
		INSERT INTO notification_deliveries
			(channel, user_id, kind, priority, action, target_delivery_id, dedupe_key, expires_at)
		SELECT 'staff_bot', d.user_id, 'read_cleanup', 2, 'delete', d.id, 'del:' || d.id::text,
			now() + interval '1 hour'
		FROM notification_deliveries d
		JOIN staff_bot_settings s ON s.id = 1 AND s.enabled AND s.delete_on_read
		WHERE d.channel = 'staff_bot' AND d.action = 'send' AND d.status = 'sent'
			AND d.provider_message_id IS NOT NULL
			AND d.created_at > now() - interval '47 hours'
			AND d.sent_at > now() - interval '47 hours'
			AND (
				(d.notification_id IS NOT NULL AND EXISTS (
					SELECT 1 FROM user_notifications un
					WHERE un.notification_id = d.notification_id AND un.user_id = d.user_id AND un.read))
				OR (d.kind = 'patient_message' AND d.collapse_key LIKE 'thread:%' AND NOT EXISTS (
					SELECT 1 FROM patient_message_notices p
					WHERE p.user_id = d.user_id AND p.chat_id = substring(d.collapse_key from 8)))
			)
		ON CONFLICT (dedupe_key) DO NOTHING`)
	if err != nil {
		log.Printf("⚠️ Staff bot outbox: read sweep: %v", err)
		return 0
	}
	n, _ := res.RowsAffected()
	if n > 0 {
		o.Wake()
	}
	return n
}

// cleanup keeps the log to 30 days and removes old link tokens.
func (o *Outbox) cleanup(ctx context.Context) {
	stmts := []string{
		`UPDATE notification_deliveries SET text = NULL
		 WHERE text IS NOT NULL AND status IN ('sent', 'failed', 'dropped')`,
		`DELETE FROM notification_deliveries WHERE created_at < now() - interval '30 days'`,
		`DELETE FROM staff_bot_link_tokens WHERE expires_at < now() - interval '1 day'`,
	}
	for _, s := range stmts {
		if _, err := o.db.ExecContext(ctx, s); err != nil {
			log.Printf("⚠️ Staff bot outbox: cleanup: %v", err)
		}
	}
}

func recordStaffBotError(ctx context.Context, db *sql.DB, message string) {
	_, err := db.ExecContext(ctx, `
		INSERT INTO staff_bot_settings (id, bot_last_error, bot_last_error_at) VALUES (1, $1, now())
		ON CONFLICT (id) DO UPDATE SET bot_last_error = $1, bot_last_error_at = now()`,
		truncateRunes(secrets.Clean(message), 500))
	if err != nil {
		log.Printf("⚠️ Staff bot: recording error: %v", err)
	}
}

func truncateRunes(s string, n int) string {
	if n <= 0 {
		return ""
	}
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n-1]) + "…"
}

// String is for logs: never includes the text.
func (d *Delivery) String() string {
	return fmt.Sprintf("delivery %s (%s, %s)", d.ID, d.Kind, d.Action)
}
