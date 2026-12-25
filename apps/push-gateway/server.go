package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Server holds the routes of the contract.
type Server struct {
	cfg        Config
	registry   *Registry // nil in static mode
	sender     Sender    // nil until the Apple key (or Gorush) is configured
	challenges *challengeStore
	limiter    *ipLimiter
	checker    *addressChecker
	now        func() time.Time
}

func newServer(cfg Config) (*Server, error) {
	s := &Server{
		cfg:        cfg,
		challenges: newChallengeStore(),
		limiter:    newIPLimiter(registrationLimit, registrationWindow),
		checker:    newAddressChecker(cfg.AllowPrivateAddresses),
		now:        time.Now,
	}
	if cfg.Mode() == modeRegistry {
		reg, err := OpenRegistry(cfg.DataDir)
		if err != nil {
			return nil, err
		}
		s.registry = reg
	}
	switch {
	case cfg.Sender == senderGorush && cfg.GorushURL != "":
		s.sender = newGorushSender(cfg.GorushURL, cfg.GorushSandboxURL)
	case cfg.Sender == senderAPNS && cfg.APNSKey != nil:
		s.sender = newAPNSSender(cfg.APNSKey, cfg.APNSKeyID, cfg.APNSTeamID, cfg.TestAPNSURL)
	}
	return s, nil
}

// describe is the start-up log line's detail.
func (s *Server) describe() string {
	parts := []string{"mode " + s.cfg.Mode(), "sender " + s.cfg.Sender}
	switch {
	case s.sender != nil:
		parts = append(parts, "ready to send")
	case s.cfg.Sender == senderGorush:
		parts = append(parts, "not sending: GORUSH_URL is not set")
	default:
		parts = append(parts, "not sending: "+s.cfg.appleKeyProblem)
	}
	if s.cfg.Mode() == modeRegistry {
		if s.cfg.RegistrationOpen {
			parts = append(parts, "registration open")
		} else {
			parts = append(parts, "registration closed")
		}
	}
	if s.cfg.AllowPrivateAddresses {
		parts = append(parts, "TEST: private addresses allowed")
	}
	if s.cfg.TestAPNSURL != "" {
		parts = append(parts, "TEST: fake Apple service")
	}
	return strings.Join(parts, ", ")
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.handleHealth)
	mux.HandleFunc("POST /v1/push", s.handlePush)
	mux.HandleFunc("GET /v1/whoami", s.handleWhoami)
	mux.HandleFunc("POST /v1/installs/challenge", s.handleChallenge)
	mux.HandleFunc("POST /v1/installs", s.handleRegister)
	mux.HandleFunc("POST /v1/installs/rotate", s.handleRotate)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, errorBody{Error: "not_found"})
	})
	return recoverPanics(mux)
}

// recoverPanics answers 500 instead of dropping the connection. The panic
// value is not logged: it could hold request content.
func recoverPanics(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				log.Printf("internal error on %s %s", r.Method, r.URL.Path)
				writeJSON(w, http.StatusInternalServerError, errorBody{Error: "internal"})
			}
		}()
		next.ServeHTTP(w, r)
	})
}

type errorBody struct {
	Error  string `json:"error"`
	Detail string `json:"detail,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func badRequest(w http.ResponseWriter, detail string) {
	writeJSON(w, http.StatusBadRequest, errorBody{Error: "bad_request", Detail: detail})
}

func internalError(w http.ResponseWriter, what string, err error) {
	log.Printf("%s: %v", what, err)
	writeJSON(w, http.StatusInternalServerError, errorBody{Error: "internal"})
}

// ---- health ----

type healthBody struct {
	Status   string `json:"status"`
	AppleKey bool   `json:"apple_key"`
	Mode     string `json:"mode"`
	Sender   string `json:"sender"`
	Version  string `json:"version"`
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ready := s.sender != nil
	status := "ok"
	if !ready {
		status = "degraded"
	}
	writeJSON(w, http.StatusOK, healthBody{
		Status:   status,
		AppleKey: ready,
		Mode:     s.cfg.Mode(),
		Sender:   s.cfg.Sender,
		Version:  version,
	})
}

// ---- auth ----

// authenticate answers 401 itself when the key is unknown or revoked.
func (s *Server) authenticate(w http.ResponseWriter, r *http.Request) (Install, bool) {
	key := bearerKey(r)
	if key != "" {
		if s.registry == nil {
			h := hashKey(key)
			var found Install
			ok := false
			for _, st := range s.cfg.StaticInstalls {
				if sameHash(st.keyHash, h) && !ok {
					// A publisher's own gateway serves its own builds,
					// debug builds included.
					found = Install{ID: "in_" + st.name, Name: st.name, SandboxAllowed: true}
					ok = true
				}
			}
			if ok {
				return found, true
			}
		} else {
			inst, ok, err := s.registry.Authenticate(key)
			if err != nil {
				log.Printf("registry re-read failed, using the copy in memory: %v", err)
			}
			if ok {
				return inst, true
			}
		}
	}
	writeJSON(w, http.StatusUnauthorized, errorBody{Error: "key"})
	return Install{}, false
}

// ---- whoami ----

type whoamiBody struct {
	InstallID      string   `json:"install_id"`
	Name           string   `json:"name"`
	Address        *string  `json:"address"`
	SandboxAllowed bool     `json:"sandbox_allowed"`
	Topics         []string `json:"topics"`
	Mode           string   `json:"mode"`
}

func (s *Server) handleWhoami(w http.ResponseWriter, r *http.Request) {
	inst, ok := s.authenticate(w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, whoamiBody{
		InstallID:      inst.ID,
		Name:           inst.Name,
		Address:        inst.Address,
		SandboxAllowed: inst.SandboxAllowed,
		Topics:         s.cfg.Topics,
		Mode:           s.cfg.Mode(),
	})
}

// ---- registration ----

const maxSmallBody = 4 << 10

// registrationGate answers for the cases where registration is not on offer
// and applies the rate limit. It returns false when it has answered.
func (s *Server) registrationGate(w http.ResponseWriter, r *http.Request) bool {
	if s.registry == nil {
		writeJSON(w, http.StatusNotFound, errorBody{Error: "not_found"})
		return false
	}
	if !s.cfg.RegistrationOpen {
		writeJSON(w, http.StatusForbidden, errorBody{Error: "registration_closed"})
		return false
	}
	if ok, wait := s.limiter.Allow(clientIP(r), s.now()); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		writeJSON(w, http.StatusTooManyRequests, errorBody{Error: "rate_limited"})
		return false
	}
	return true
}

func decodeSmall(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxSmallBody)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		badRequest(w, "body is not valid JSON")
		return false
	}
	return true
}

func (s *Server) handleChallenge(w http.ResponseWriter, r *http.Request) {
	if !s.registrationGate(w, r) {
		return
	}
	var body struct {
		Address string `json:"address"`
	}
	if !decodeSmall(w, r, &body) {
		return
	}
	address, err := normalizeAddress(body.Address, s.cfg.AllowPrivateAddresses)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, errorBody{Error: "bad_address", Detail: err.Error()})
		return
	}
	taken, err := s.registry.AddressTaken(address)
	if err != nil {
		log.Printf("registry re-read failed, using the copy in memory: %v", err)
	}
	if taken {
		writeJSON(w, http.StatusConflict, errorBody{Error: "address_taken"})
		return
	}
	c, err := s.challenges.New(address, s.now())
	if errors.Is(err, errTooManyChallenges) {
		writeJSON(w, http.StatusServiceUnavailable, errorBody{Error: "busy", Detail: "too many open challenges, try again later"})
		return
	}
	if err != nil {
		internalError(w, "challenge", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"challenge_id": c.ID,
		"token":        c.Token,
		"path":         challengePath + c.Token,
		"expires_in_s": int(challengeTTL.Seconds()),
	})
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	if !s.registrationGate(w, r) {
		return
	}
	var body struct {
		ChallengeID string `json:"challenge_id"`
	}
	if !decodeSmall(w, r, &body) {
		return
	}
	if body.ChallengeID == "" {
		badRequest(w, "challenge_id is missing")
		return
	}
	c, ok := s.challenges.Get(body.ChallengeID, s.now())
	if !ok {
		writeJSON(w, http.StatusNotFound, errorBody{Error: "unknown_challenge"})
		return
	}
	if taken, _ := s.registry.AddressTaken(c.Address); taken {
		writeJSON(w, http.StatusConflict, errorBody{Error: "address_taken"})
		return
	}
	if err := s.checker.Check(r.Context(), c.Address, c.Token); err != nil {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody{Error: "check_failed", Detail: err.Error()})
		return
	}
	address := c.Address
	inst, key, err := s.registry.Add(installNameFor(address), &address)
	if errors.Is(err, errAddressTaken) {
		writeJSON(w, http.StatusConflict, errorBody{Error: "address_taken"})
		return
	}
	if err != nil {
		internalError(w, "registry", err)
		return
	}
	s.challenges.Delete(c.ID)
	writeJSON(w, http.StatusCreated, map[string]string{"install_id": inst.ID, "key": key})
}

// installNameFor names a self-registered install after its host.
func installNameFor(address string) string {
	if u, err := url.Parse(address); err == nil && u.Hostname() != "" {
		return u.Hostname()
	}
	return address
}

func (s *Server) handleRotate(w http.ResponseWriter, r *http.Request) {
	if s.registry == nil {
		writeJSON(w, http.StatusNotFound, errorBody{Error: "not_found"})
		return
	}
	inst, ok := s.authenticate(w, r)
	if !ok {
		return
	}
	key, err := s.registry.Rotate(inst.ID)
	if err != nil {
		internalError(w, "rotate", fmt.Errorf("install %s: %w", inst.ID, err))
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"key": key})
}
