package main

import (
	"context"
	"time"
)

// Result statuses (contract table).
const (
	statusSent    = "sent"
	statusDead    = "dead"
	statusRetry   = "retry"
	statusRefused = "refused"
)

// Refusal reasons the gateway itself gives (Apple's own reasons pass through).
const (
	reasonTopic    = "topic"
	reasonSandbox  = "sandbox"
	reasonPlatform = "platform"
	reasonBadItem  = "bad_item"
)

// Result is one entry of the /v1/push answer.
type Result struct {
	Status string `json:"status"`
	Reason string `json:"reason,omitempty"`
}

// Alert is the visible part of an alert push.
type Alert struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Sound string `json:"sound,omitempty"`
	Badge *int   `json:"badge,omitempty"`
}

// Notification is one checked item, ready for a sender.
type Notification struct {
	Token       string
	Environment string // envProd or envDev
	Kind        string // kindAlert or kindVoip
	Topic       string // already ends in ".voip" for a call ring
	Alert       *Alert // nil for a call ring
	Data        map[string]string
	CollapseID  string
	Priority    int       // 10 or 5
	Expiration  time.Time // zero: no apns-expiration header (Apple's default)
	ExpireNow   bool      // send apns-expiration 0: try once, don't store
}

// Sender delivers one notification and says what happened. It never returns
// an error: every failure is a Result (retry or refused).
type Sender interface {
	Name() string
	Send(ctx context.Context, n Notification) Result
}

// sendWorkers is how many items of one request are sent at the same time.
// Apple multiplexes them over one HTTP/2 connection per environment.
const sendWorkers = 16

// perItemTimeout bounds one Apple round trip (a var so tests can shorten it).
var perItemTimeout = 8 * time.Second

// batchTimeout bounds one /v1/push request. Items not sent by then answer
// retry/timeout, so a slow Apple can't hold a request past the server's
// write timeout.
var batchTimeout = 25 * time.Second
