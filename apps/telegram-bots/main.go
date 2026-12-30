// Docs: https://docs.firstline.care/services/telegram-bot/
package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/go-telegram/bot"
	"github.com/go-telegram/bot/models"
	_ "github.com/lib/pq"

	"telegram-bots/filecrypto"
)

var (
	config     *Config
	apiClient  *APIClient
	httpClient = &http.Client{Timeout: 30 * time.Second}
	db         *sql.DB
	autoSender *AutoSender
)

func main() {
	// Configure logging
	log.SetFlags(log.LstdFlags | log.Lmicroseconds)
	log.SetPrefix("[TELEGRAM-BOTS] ")

	// Load configuration
	var err error
	config, err = LoadConfig()
	if err != nil {
		log.Fatalf("❌ Configuration error: %v", err)
	}

	// From here on, no log line carries a bot token or a key (logsafe.go).
	secrets = newSecretRedactor(config.TelegramToken, config.StaffBotToken, config.ServiceKey, config.StorageSecret)
	log.SetOutput(secrets.Writer(os.Stderr))

	// Initialize API client
	apiClient = NewAPIClient(config)

	// Initialize database connection
	if config.DatabaseURL != "" {
		db, err = sql.Open("postgres", config.DatabaseURL)
		if err != nil {
			log.Fatalf("❌ Failed to connect to database: %v", err)
		}
		defer db.Close()

		// Test database connection
		if err := db.Ping(); err != nil {
			log.Fatalf("❌ Failed to ping database: %v", err)
		}
		log.Println("✅ Database connected")
	} else {
		log.Println("⚠️ No DATABASE_URL provided: the staff bot will not run")
	}

	log.Printf("🔗 Backend API: %s", config.APIBaseURL)
	log.Printf("🌍 Environment: %s", config.Environment)

	// Stop on Ctrl-C and on SIGTERM (docker stop, a redeploy).
	ctx, cancel := signal.NotifyContext(context.Background(), shutdownSignals...)
	defer cancel()

	// The automatic-sending ticker (Phase 6) runs whatever bot tokens are set.
	// Built before the health server starts, which reads it.
	autoSender = NewAutoSender(config.APIBaseURL, config.ServiceKey)

	// Start the health server in background
	go startHealthServer()

	tickerDone := make(chan struct{})
	go func() {
		defer close(tickerDone)
		autoSender.Run(ctx)
	}()
	// On the way out, let the ticker finish its current call (it is cancelled with ctx).
	defer waitStopped(cancel, tickerDone, shutdownWait)

	// The staff bot is optional and independent of the patient bot.
	startStaffBot(ctx)

	// The patient bot is optional: a server can run for the staff bot alone.
	if config.TelegramToken == "" {
		log.Println("ℹ️ No TELEGRAM_BOT_TOKEN: patient Telegram bot disabled")
		<-ctx.Done()
		log.Println("🛑 Telegram bots shutting down gracefully")
		return
	}

	b, err := newPatientBot(config)
	if err != nil {
		log.Fatalf("❌ Failed to create bot: %v", err)
	}

	patientBotRunning.Store(true)
	log.Println("✅ Telegram bot started successfully")

	// Start bot (blocking)
	b.Start(ctx)

	patientBotRunning.Store(false)
	log.Println("🛑 Telegram bot shutting down gracefully")
}

// shutdownSignals stop the server gracefully: Ctrl-C locally, SIGTERM from docker stop and
// redeploys (without it SIGTERM ended the process at once, cutting a tick off mid-call).
var shutdownSignals = []os.Signal{os.Interrupt, syscall.SIGTERM}

// shutdownWait bounds how long the exit waits for the background loops; docker's own stop
// timeout (10 s) is longer.
const shutdownWait = 5 * time.Second

// waitStopped cancels the shared context and waits for done, at most max.
func waitStopped(cancel context.CancelFunc, done <-chan struct{}, max time.Duration) bool {
	cancel()
	select {
	case <-done:
		return true
	case <-time.After(max):
		log.Printf("⚠️ Background loops still running after %s; exiting anyway", max)
		return false
	}
}

// startStaffBot runs the staff bot in the background when it's configured.
func startStaffBot(ctx context.Context) {
	if config.StaffBotToken == "" {
		log.Println("ℹ️ No STAFF_BOT_TOKEN: staff bot disabled")
		return
	}
	if db == nil {
		log.Println("⚠️ STAFF_BOT_TOKEN is set but there is no DATABASE_URL: staff bot disabled")
		return
	}
	sb, err := NewStaffBot(config, db)
	if err != nil {
		log.Printf("❌ Staff bot: %v", err)
		recordStaffBotError(ctx, db, "Could not start the staff bot: "+err.Error())
		return
	}
	go sb.Start(ctx)
}

// patientBotRunning is reported by /health.
var patientBotRunning atomic.Bool

// telegramBotOptions are the options every bot this server runs shares.
func telegramBotOptions(cfg *Config) []bot.Option {
	if cfg.TelegramAPIURL == "" {
		return nil
	}
	return []bot.Option{bot.WithServerURL(cfg.TelegramAPIURL)}
}

// newPatientBot creates the patient-facing bot with its handlers.
func newPatientBot(cfg *Config) (*bot.Bot, error) {
	log.Printf("🚀 Initializing Telegram bot")

	opts := append(telegramBotOptions(cfg), bot.WithDefaultHandler(messageHandler))
	b, err := bot.New(cfg.TelegramToken, opts...)
	if err != nil {
		return nil, err
	}

	// Register /url command handler
	b.RegisterHandler(bot.HandlerTypeMessageText, "/url", bot.MatchTypeExact,
		func(ctx context.Context, b *bot.Bot, update *models.Update) {
			if update.Message != nil {
				handleURLCommand(ctx, b, update.Message)
			}
		},
	)
	return b, nil
}

// linkCodeRegex matches 6-char codes from any supported alphabet
// (keep in sync with LATIN_ALPHABET / ARABIC_ALPHABET in apps/web/lib/telegram-db-helpers.ts):
// - Latin: A-Z minus O and I, digits 2-9
// - Arabic: ب ت ج د ر س ع ف ك ل م ن ه + Arabic-Indic digits ٢-٩
// Ordinary words can still match (e.g. "THANKS"); the API answers
// "already_linked" for chats that belong to a patient, and the message is saved.
var linkCodeRegex = regexp.MustCompile(`^[A-HJ-NP-Z2-9بتجدرسعفكلمنه٢٣٤٥٦٧٨٩]{6}$`)

// messageHandler handles all incoming messages
func messageHandler(ctx context.Context, b *bot.Bot, update *models.Update) {
	// Ignore non-message updates
	if update.Message == nil {
		return
	}

	msg := update.Message
	chatID := fmt.Sprintf("%d", msg.Chat.ID)

	// Log incoming message
	logIncomingMessage(msg)

	// Check for link code BEFORE creating a thread (to avoid creating a duplicate patient).
	// Only in a private chat with the bot: a link ties the chat to one patient's record.
	if msg.Text != "" && msg.Chat.Type == models.ChatTypePrivate {
		code := extractLinkCode(msg.Text)
		if code != "" {
			if handleLinkCode(ctx, b, msg, chatID, code) {
				return // Link code handled — don't create new thread/patient
			}
			// Link code failed — fall through to normal flow
		}
	}

	// Create/update thread for every message
	if err := saveTelegramThread(ctx, chatID, "en"); err != nil {
		log.Printf("⚠️ Failed to save thread for chat %s: %v", chatID, err)
	}

	// Route message based on type
	if msg.Text != "" {
		handleTextMessage(ctx, b, msg)
	} else if msg.Photo != nil {
		handlePhotoMessage(ctx, b, msg)
	} else if msg.Video != nil {
		handleVideoMessage(ctx, b, msg)
	} else if msg.Audio != nil || msg.Voice != nil {
		handleAudioMessage(ctx, b, msg)
	}
}

// extractLinkCode extracts a link code from message text
// Supports: plain 6-char code, /start CODE deep link
func extractLinkCode(text string) string {
	trimmed := strings.TrimSpace(text)

	// Handle /start CODE deep link (from QR code / t.me link)
	if strings.HasPrefix(trimmed, "/start ") {
		parts := strings.Fields(trimmed)
		if len(parts) == 2 {
			candidate := strings.ToUpper(parts[1])
			if linkCodeRegex.MatchString(candidate) {
				return candidate
			}
		}
		return ""
	}

	// Handle plain code typed by user
	candidate := strings.ToUpper(trimmed)
	if linkCodeRegex.MatchString(candidate) {
		return candidate
	}

	return ""
}

// handleLinkCode attempts to link a patient via code
// Returns true if the code was handled (success or pending), false to fall through
func handleLinkCode(ctx context.Context, b *bot.Bot, msg *models.Message, chatID, code string) bool {
	// A code links a chat to a patient's record: it stays out of the log.
	log.Printf("🔗 Link code detected | chat: %s", chatID)

	result, err := apiClient.LinkPatient(ctx, code, chatID)
	if err != nil {
		log.Printf("❌ Link patient API error: %v", err)
		return false // Fall through to normal flow
	}

	if result.Success {
		// Use localized message from API, fallback to English
		welcomeMsg := result.BotMessage
		if welcomeMsg == "" {
			welcomeMsg = fmt.Sprintf(
				"Your Telegram is now linked to your medical record. Welcome, %s!",
				result.PatientName,
			)
		}
		b.SendMessage(ctx, &bot.SendMessageParams{
			ChatID: msg.Chat.ID,
			Text:   welcomeMsg,
		})
		log.Printf("✅ Patient linked | chat: %s | patient: %s", chatID, result.PatientID)
		return true
	}

	if result.Pending {
		// Use localized message from API, fallback to English
		pendingMsg := result.BotMessage
		if pendingMsg == "" {
			pendingMsg = "Code not yet registered. Please try again shortly."
		}
		b.SendMessage(ctx, &bot.SendMessageParams{
			ChatID: msg.Chat.ID,
			Text:   pendingMsg,
		})
		log.Printf("⏳ Link code pending | chat: %s", chatID)
		return true
	}

	if result.Error == "rate_limited" {
		rateLimitMsg := result.BotMessage
		if rateLimitMsg == "" {
			rateLimitMsg = "Too many attempts. Please try again later."
		}
		b.SendMessage(ctx, &bot.SendMessageParams{
			ChatID: msg.Chat.ID,
			Text:   rateLimitMsg,
		})
		return true
	}

	// Chat already belongs to a patient: this was an ordinary message that
	// happens to look like a code. Save it like any other message.
	if result.Error == "already_linked" {
		return false
	}

	// Invalid/expired code — fall through to normal flow
	log.Printf("⚠️ Invalid link code | chat: %s | error: %s", chatID, result.Error)
	return false
}

// logIncomingMessage notes that a message arrived: its kind, its chat and its
// size. Who wrote it and what it says stay out of the log.
func logIncomingMessage(msg *models.Message) {
	kind := "unknown"
	size := len([]rune(msg.Text))
	if msg.Text != "" {
		kind = "text"
		if strings.HasPrefix(msg.Text, "/") {
			kind = "command"
		}
	} else if len(msg.Photo) > 0 {
		kind = "photo"
		size = len([]rune(msg.Caption))
	} else if msg.Video != nil {
		kind = "video"
		size = len([]rune(msg.Caption))
	} else if msg.Audio != nil {
		kind = "audio"
	} else if msg.Voice != nil {
		kind = "voice"
	}

	log.Printf("📨 Type: %s | Chat: %d | Characters: %d", kind, msg.Chat.ID, size)
}

// saveTelegramThread is a helper to create/update threads
func saveTelegramThread(ctx context.Context, chatID, language string) error {
	return apiClient.SaveTelegramThread(ctx, chatID, language)
}

// Global variable to track server start time
var serverStartTime = time.Now()

// HealthResponse represents the health check response
type HealthResponse struct {
	Status            string  `json:"status"`
	Service           string  `json:"service"`
	Uptime            float64 `json:"uptime"`
	Timestamp         string  `json:"timestamp"`
	DatabaseConnected bool    `json:"database_connected"`
	// Each optional part of this server, so an install that leaves one out
	// on purpose isn't reported as broken. Values: "ok", "down",
	// "not_configured".
	Components map[string]string `json:"components"`
	// Fingerprint of the storage key Telegram media is sealed with (never the key),
	// so Server Setup can tell whether it is the web app's key. Empty without a key.
	StorageKeyFingerprint string `json:"storage_key_fingerprint,omitempty"`
}

// storageKeyComponent is reported by /health: "ok" with a key, "not_configured"
// without one, "down" when the setting is there but can't be a key. Advisory: a
// restart can't fix it.
const storageKeyComponent = "storage_key"

func storageKeyState(cfg *Config) string {
	switch {
	case cfg.FileKey != nil:
		return componentOK
	case cfg.FileKeyProblem == "no FIRSTLINE_STORAGE_KEY":
		return componentNotConfigured
	default:
		return componentDown
	}
}

// Component states reported by /health.
const (
	componentOK            = "ok"
	componentDown          = "down"
	componentNotConfigured = "not_configured"
)

// advisoryComponents are reported by /health but never make the server
// unhealthy: restarting this server can't fix them. openemr_auto_send is down
// when the web app is (Phase 6, AD13), and a restart would stop the bots.
var advisoryComponents = map[string]bool{
	autoSendComponent:   true,
	storageKeyComponent: true,
}

// healthStatus is "unhealthy" only when a part that is configured is down.
func healthStatus(components map[string]string) string {
	for name, state := range components {
		if advisoryComponents[name] {
			continue
		}
		if state == componentDown {
			return "unhealthy"
		}
	}
	return "healthy"
}

// startHealthServer starts a simple HTTP server for health checks
func startHealthServer() {
	mux := http.NewServeMux()

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		// Calculate uptime in seconds
		uptime := time.Since(serverStartTime).Seconds()

		// Check database connection
		dbConnected := false
		if db != nil {
			if err := db.Ping(); err == nil {
				dbConnected = true
			}
		}

		components := map[string]string{
			"database":    componentNotConfigured,
			"patient_bot": componentNotConfigured,
			"staff_bot":   componentNotConfigured,
		}
		components[autoSendComponent] = autoSender.Health()
		if db != nil {
			components["database"] = componentDown
			if dbConnected {
				components["database"] = componentOK
			}
		}
		if config.TelegramToken != "" {
			components["patient_bot"] = componentDown
			if patientBotRunning.Load() {
				components["patient_bot"] = componentOK
			}
		}
		if config.StaffBotToken != "" {
			components["staff_bot"] = componentDown
			if staffBotRunning.Load() {
				components["staff_bot"] = componentOK
			}
		}
		components[storageKeyComponent] = storageKeyState(config)
		fingerprint := ""
		if config.FileKey != nil {
			fingerprint = filecrypto.Fingerprint(config.FileKey)
		}

		status := healthStatus(components)

		response := HealthResponse{
			Status:                status,
			Service:               "telegram-bots",
			Uptime:                uptime,
			Timestamp:             time.Now().Format(time.RFC3339),
			DatabaseConnected:     dbConnected,
			Components:            components,
			StorageKeyFingerprint: fingerprint,
		}

		w.Header().Set("Content-Type", "application/json")
		if status == "unhealthy" {
			w.WriteHeader(http.StatusServiceUnavailable)
		} else {
			w.WriteHeader(http.StatusOK)
		}
		json.NewEncoder(w).Encode(response)
	})

	addr := ":" + config.Port
	log.Printf("🏥 Health server starting on port %s", config.Port)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Printf("❌ Health server error: %v", err)
	}
}
