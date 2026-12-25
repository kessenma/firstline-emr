package main

import "time"

// TelegramMessage represents a message to save to the backend
type TelegramMessage struct {
	Text      string    `json:"text"`
	Sender    string    `json:"sender"`
	Timestamp time.Time `json:"timestamp"`
	Type      string    `json:"type"` // "text", "image", "video", "audio"
	MediaURL  string    `json:"mediaUrl"`
	ChatID    string    `json:"chatId"`
}

// ThreadCreationRequest for creating new telegram threads
type ThreadCreationRequest struct {
	TelegramChatID string `json:"telegramChatId"`
	Language       string `json:"language"`
}

// ThreadCreationResponse from the backend
type ThreadCreationResponse struct {
	Success  bool   `json:"success"`
	ThreadID string `json:"threadId,omitempty"`
	Message  string `json:"message,omitempty"`
}

// MessageSaveResponse from the backend
type MessageSaveResponse struct {
	Success      bool          `json:"success"`
	SavedMessage *SavedMessage `json:"savedMessage,omitempty"`
	Message      string        `json:"message,omitempty"`
}

// SavedMessage represents a message saved in the database
type SavedMessage struct {
	ID             string    `json:"_id"`
	TelegramChatID string    `json:"telegramChatId"`
	Text           string    `json:"text"`
	Sender         string    `json:"sender"`
	Timestamp      time.Time `json:"timestamp"`
	Type           string    `json:"type"`
	MediaURL       string    `json:"mediaUrl"`
}

// IntakeURLResponse for /url command
type IntakeURLResponse struct {
	Token string `json:"token"`
}

// FollowUpThread represents a thread needing follow-up
type FollowUpThread struct {
	ID       string            `json:"_id"`
	ChatID   string            `json:"chatId"`
	Messages []TelegramMessage `json:"messages,omitempty"`
}

// FollowUpResponse from CRON endpoint
type FollowUpResponse struct {
	FollowUps []FollowUpThread `json:"followUps"`
	// OrgName is the organization's display name (Organization Profile in the
	// admin dashboard). Empty from older web servers.
	OrgName string `json:"orgName"`
}

// LinkPatientRequest for linking a patient to a Telegram chat via code
type LinkPatientRequest struct {
	Code           string `json:"code"`
	TelegramChatID string `json:"telegramChatId"`
}

// LinkPatientResponse from the backend
type LinkPatientResponse struct {
	Success     bool   `json:"success"`
	Pending     bool   `json:"pending,omitempty"`
	PatientID   string `json:"patientId,omitempty"`
	PatientName string `json:"patientName,omitempty"`
	SkipIntake  bool   `json:"skipIntake,omitempty"`
	Error       string `json:"error,omitempty"`
	BotMessage  string `json:"botMessage,omitempty"` // Localized message for the bot to send
}
