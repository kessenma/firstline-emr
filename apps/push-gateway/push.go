package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	maxItems       = 500
	maxPushBody    = 1 << 20 // 1 MB
	maxCollapseID  = 64
	maxExpiresIn   = 30 * 24 * 3600 // Apple keeps a push at most about 30 days
	voipExpiration = 30 * time.Second

	envProd     = "prod"
	envDev      = "dev"
	kindAlert   = "alert"
	kindVoip    = "voip"
	platformIOS = "ios"
)

type pushRequest struct {
	Topic string            `json:"topic"`
	Items []json.RawMessage `json:"items"`
}

// pushItem is one item as sent. Unknown fields are ignored so newer installs
// can add fields without breaking older gateways.
type pushItem struct {
	Token       string            `json:"token"`
	Environment string            `json:"environment"`
	Kind        string            `json:"kind"`
	Platform    string            `json:"platform"`
	Alert       *Alert            `json:"alert"`
	Data        map[string]string `json:"data"`
	CollapseID  string            `json:"collapse_id"`
	Priority    string            `json:"priority"`
	ExpiresInS  *int64            `json:"expires_in_s"`
}

// checkItem turns one raw item into a Notification, or the refusal to answer.
// Empty environment, kind and platform default to prod, alert and ios.
func checkItem(raw json.RawMessage, topic string, topicAllowed, sandboxAllowed bool, now time.Time) (Notification, *Result) {
	refuse := func(reason string) (Notification, *Result) {
		return Notification{}, &Result{Status: statusRefused, Reason: reason}
	}

	var it pushItem
	dec := json.NewDecoder(bytes.NewReader(raw))
	if err := dec.Decode(&it); err != nil {
		return refuse(reasonBadItem)
	}

	if it.Platform == "" {
		it.Platform = platformIOS
	}
	if it.Platform != platformIOS {
		return refuse(reasonPlatform)
	}
	if !topicAllowed {
		return refuse(reasonTopic)
	}

	switch it.Environment {
	case "":
		it.Environment = envProd
	case envProd, envDev:
	default:
		return refuse(reasonBadItem)
	}
	if it.Environment == envDev && !sandboxAllowed {
		return refuse(reasonSandbox)
	}

	if !validToken(it.Token) {
		return refuse(reasonBadItem)
	}
	if len(it.CollapseID) > maxCollapseID {
		return refuse(reasonBadItem)
	}
	if _, ok := it.Data["aps"]; ok {
		return refuse(reasonBadItem)
	}

	n := Notification{
		Token:       it.Token,
		Environment: it.Environment,
		Data:        it.Data,
		CollapseID:  it.CollapseID,
		Priority:    10,
	}
	switch it.Priority {
	case "", "high":
	case "normal":
		n.Priority = 5
	default:
		return refuse(reasonBadItem)
	}

	if it.ExpiresInS != nil {
		s := *it.ExpiresInS
		if s < 0 {
			return refuse(reasonBadItem)
		}
		if s > maxExpiresIn {
			s = maxExpiresIn
		}
		if s > 0 {
			n.Expiration = now.Add(time.Duration(s) * time.Second)
		}
	}

	switch it.Kind {
	case "", kindAlert:
		if it.Alert == nil || (it.Alert.Title == "" && it.Alert.Body == "") {
			return refuse(reasonBadItem)
		}
		if it.Alert.Badge != nil && *it.Alert.Badge < 0 {
			return refuse(reasonBadItem)
		}
		n.Kind = kindAlert
		n.Topic = topic
		n.Alert = it.Alert
	case kindVoip:
		if it.Alert != nil {
			return refuse(reasonBadItem)
		}
		n.Kind = kindVoip
		n.Topic = topic + ".voip"
		// A ring is worthless once stale; never let Apple hold one long.
		n.Priority = 10
		if n.Expiration.IsZero() || n.Expiration.After(now.Add(voipExpiration)) {
			n.Expiration = now.Add(voipExpiration)
		}
	default:
		return refuse(reasonBadItem)
	}
	return n, nil
}

// validToken accepts an APNs device token: hex, even length, 16 to 200
// characters. It also keeps the token safe to put in Apple's URL path.
func validToken(t string) bool {
	if len(t) < 16 || len(t) > 200 || len(t)%2 != 0 {
		return false
	}
	for i := 0; i < len(t); i++ {
		c := t[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

func (s *Server) handlePush(w http.ResponseWriter, r *http.Request) {
	inst, ok := s.authenticate(w, r)
	if !ok {
		return
	}
	if s.sender == nil {
		writeJSON(w, http.StatusServiceUnavailable, errorBody{Error: "apple_key"})
		return
	}

	var req pushRequest
	r.Body = http.MaxBytesReader(w, r.Body, maxPushBody)
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			badRequest(w, "body is over 1 MB")
			return
		}
		badRequest(w, "body is not a push request")
		return
	}
	req.Topic = strings.TrimSpace(req.Topic)
	if req.Topic == "" {
		badRequest(w, "topic is missing")
		return
	}
	if len(req.Items) == 0 {
		badRequest(w, "items: send 1 to 500")
		return
	}
	if len(req.Items) > maxItems {
		writeJSON(w, http.StatusRequestEntityTooLarge, errorBody{Error: "too_many_items"})
		return
	}

	topicAllowed := s.topicAllowed(req.Topic)
	now := s.now()
	results := make([]Result, len(req.Items))
	notes := make([]Notification, len(req.Items))
	var toSend []int
	for i, raw := range req.Items {
		n, refused := checkItem(raw, req.Topic, topicAllowed, inst.SandboxAllowed, now)
		if refused != nil {
			results[i] = *refused
			continue
		}
		notes[i] = n
		toSend = append(toSend, i)
	}

	s.sendAll(r.Context(), notes, toSend, results)
	writeJSON(w, http.StatusOK, map[string][]Result{"results": results})
}

// sendAll sends the chosen items with a small worker pool. Each worker writes
// only its own index of results, so the answer keeps the items' order.
func (s *Server) sendAll(ctx context.Context, notes []Notification, idx []int, results []Result) {
	if len(idx) == 0 {
		return
	}
	workers := sendWorkers
	if len(idx) < workers {
		workers = len(idx)
	}
	ctx, cancel := context.WithTimeout(ctx, batchTimeout)
	defer cancel()
	jobs := make(chan int)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range jobs {
				if ctx.Err() != nil {
					// Out of time (or the caller left): don't start more sends.
					results[i] = Result{Status: statusRetry, Reason: "timeout"}
					continue
				}
				results[i] = s.sender.Send(ctx, notes[i])
			}
		}()
	}
	for _, i := range idx {
		jobs <- i
	}
	close(jobs)
	wg.Wait()
}

func (s *Server) topicAllowed(topic string) bool {
	for _, t := range s.cfg.Topics {
		if t == topic {
			return true
		}
	}
	return false
}
