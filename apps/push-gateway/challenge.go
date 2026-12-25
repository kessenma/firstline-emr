package main

import (
	"errors"
	"sync"
	"time"
)

// Open registration challenges, in memory only: a restart just means the
// install asks for a new one.
const (
	challengeTTL     = 10 * time.Minute
	maxOpenChallenge = 1000
)

var errTooManyChallenges = errors.New("too many open challenges")

type challenge struct {
	ID      string
	Token   string
	Address string
	Expires time.Time
}

type challengeStore struct {
	mu   sync.Mutex
	open map[string]challenge
}

func newChallengeStore() *challengeStore {
	return &challengeStore{open: map[string]challenge{}}
}

func (s *challengeStore) New(address string, now time.Time) (challenge, error) {
	id, err := randomHex(12)
	if err != nil {
		return challenge{}, err
	}
	token, err := randomHex(16) // 32 characters
	if err != nil {
		return challenge{}, err
	}
	c := challenge{ID: "ch_" + id, Token: token, Address: address, Expires: now.Add(challengeTTL)}

	s.mu.Lock()
	defer s.mu.Unlock()
	for k, old := range s.open {
		if !now.Before(old.Expires) {
			delete(s.open, k)
		}
	}
	if len(s.open) >= maxOpenChallenge {
		return challenge{}, errTooManyChallenges
	}
	s.open[c.ID] = c
	return c, nil
}

// Get returns an open, unexpired challenge.
func (s *challengeStore) Get(id string, now time.Time) (challenge, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.open[id]
	if !ok {
		return challenge{}, false
	}
	if !now.Before(c.Expires) {
		delete(s.open, id)
		return challenge{}, false
	}
	return c, true
}

func (s *challengeStore) Delete(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.open, id)
}
