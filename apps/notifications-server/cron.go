package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-telegram/bot"
)

// FollowUpCron handles scheduled follow-up messages
type FollowUpCron struct {
	bot       *bot.Bot
	apiClient *APIClient
	config    *Config
}

// A future caller must first ask the web app for each patient's channel (portal patients: F12).
func NewFollowUpCron(b *bot.Bot, api *APIClient, cfg *Config) *FollowUpCron {
	return &FollowUpCron{
		bot:       b,
		apiClient: api,
		config:    cfg,
	}
}

// Run executes the follow-up job
func (fc *FollowUpCron) Run(ctx context.Context) error {
	log.Println("🔄 Starting follow-up CRON job")

	// Fetch threads needing follow-up
	threads, orgName, err := fc.fetchFollowUpThreads(ctx)
	if err != nil {
		return fmt.Errorf("failed to fetch threads: %w", err)
	}

	if len(threads) == 0 {
		log.Println("✅ No follow-ups needed")
		return nil
	}

	log.Printf("📋 Processing %d follow-ups", len(threads))

	for _, thread := range threads {
		if err := fc.sendFollowUp(ctx, thread, orgName); err != nil {
			log.Printf("❌ Failed to send follow-up to %s: %v", thread.ChatID, err)
			continue
		}
	}

	log.Println("✅ Follow-up CRON job completed")
	return nil
}

// fetchFollowUpThreads retrieves threads needing follow-up
func (fc *FollowUpCron) fetchFollowUpThreads(ctx context.Context) ([]FollowUpThread, string, error) {
	url := fmt.Sprintf("%s/api/telegram-thread/CRON/v1-chat-follow-up", fc.config.APIBaseURL)
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, "", err
	}

	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", fc.config.ServiceKey))

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		return nil, "", fmt.Errorf("API returned status %d", resp.StatusCode)
	}

	var result FollowUpResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, "", err
	}

	return result.FollowUps, result.OrgName, nil
}

// sendFollowUp sends a follow-up message to a thread
func (fc *FollowUpCron) sendFollowUp(ctx context.Context, thread FollowUpThread, orgName string) error {
	// Check if follow-up already sent
	if fc.hasFollowUp(thread) {
		log.Printf("ℹ️ Chat %s already has follow-up, skipping", thread.ChatID)
		return nil
	}

	// Follow-up message template
	followUpText := followUpMessage(orgName)

	// Send message on Telegram
	chatID, err := strconv.ParseInt(thread.ChatID, 10, 64)
	if err != nil {
		return fmt.Errorf("invalid chat ID: %w", err)
	}

	_, err = fc.bot.SendMessage(ctx, &bot.SendMessageParams{
		ChatID: chatID,
		Text:   followUpText,
	})
	if err != nil {
		return fmt.Errorf("failed to send telegram message: %w", err)
	}

	log.Printf("📤 Follow-up sent to chat %s", thread.ChatID)

	// Save message to backend
	telegramMsg := &TelegramMessage{
		Text:      followUpText,
		Sender:    "bot", // Backend is expected to relabel this to followUpSenderName
		Timestamp: time.Now(),
		Type:      "text",
		MediaURL:  "",
		ChatID:    thread.ChatID,
	}

	_, err = fc.apiClient.SaveMessage(ctx, thread.ChatID, telegramMsg)
	if err != nil {
		return fmt.Errorf("failed to save message: %w", err)
	}

	// Save follow-up record
	if err := fc.saveFollowUpRecord(ctx, thread.ChatID, thread.ID, followUpText); err != nil {
		return fmt.Errorf("failed to save follow-up record: %w", err)
	}

	return nil
}

// followUpSenders are the sender labels a follow-up may have been stored under.
//
// The rebrand changed the label, but rows written before it still carry the old
// one. Matching only the current label would make every pre-rebrand thread look
// like it had never been followed up, and the cron would message those patients
// a second time. Keep the old label here until those rows are migrated.
var followUpSenders = []string{followUpSenderName, "MedFlow Team"}

// followUpSenderName is the display name follow-up reminders are attributed to.
const followUpSenderName = "Firstline Team"

// defaultOrgName is used when the web server doesn't send the organization's name.
const defaultOrgName = "Firstline"

// followUpMessage is the reminder text, naming the organization that runs the
// server. It must keep starting with followUpTextPrefix.
func followUpMessage(orgName string) string {
	name := strings.TrimSpace(orgName)
	if name == "" {
		name = defaultOrgName
	}
	return "Hi! This is a friendly reminder from the " + name + ` team.

We noticed you started a conversation with us, and we'd love to help you complete your registration.

If you have any questions or need assistance, please don't hesitate to reach out!`
}

// followUpTextPrefix is the leading text used to recognise a follow-up message.
// It stops before the brand name so the check survives renames.
const followUpTextPrefix = "Hi! This is a friend"

// hasFollowUp checks if thread already received a follow-up
func (fc *FollowUpCron) hasFollowUp(thread FollowUpThread) bool {
	for _, msg := range thread.Messages {
		matchesSender := false
		for _, sender := range followUpSenders {
			if msg.Sender == sender {
				matchesSender = true
				break
			}
		}
		if !matchesSender {
			continue
		}
		// The prefix is deliberately short and brand-free so it still matches
		// reminders sent before the rebrand. Guard the full prefix length --
		// the previous bound was > 10, so an 11-to-19 character message
		// panicked on the slice.
		if msg.Text == "" || (len(msg.Text) >= len(followUpTextPrefix) &&
			msg.Text[:len(followUpTextPrefix)] == followUpTextPrefix) {
			return true
		}
	}
	return false
}

// saveFollowUpRecord saves the follow-up to PatientFollowUp model
func (fc *FollowUpCron) saveFollowUpRecord(ctx context.Context, chatID, threadID, message string) error {
	payload := map[string]interface{}{
		"chatId":           chatID,
		"telegramThreadId": threadID,
		"message":          message,
	}

	jsonData, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	url := fmt.Sprintf("%s/api/telegram-thread/save-follow-up", fc.config.APIBaseURL)
	req, err := http.NewRequestWithContext(ctx, "PATCH", url, bytes.NewBuffer(jsonData))
	if err != nil {
		return err
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", fc.config.ServiceKey))

	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("API error %d: %s", resp.StatusCode, string(body))
	}

	log.Printf("💾 Follow-up record saved for chat %s", chatID)
	return nil
}
