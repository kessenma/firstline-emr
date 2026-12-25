package main

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

// Registration is open to anyone, so its two routes share a limit per client
// IP: 10 requests an hour (contract). Nothing else is limited (plan Q8).
const (
	registrationLimit  = 10
	registrationWindow = time.Hour
	maxTrackedIPs      = 10000
)

// ipLimiter is a sliding window per client: the times of its recent requests.
type ipLimiter struct {
	mu     sync.Mutex
	limit  int
	window time.Duration
	hits   map[string][]time.Time
}

func newIPLimiter(limit int, window time.Duration) *ipLimiter {
	return &ipLimiter{limit: limit, window: window, hits: map[string][]time.Time{}}
}

// Allow records a request from ip at now. When over the limit it returns
// false and how long until the oldest request leaves the window.
func (l *ipLimiter) Allow(ip string, now time.Time) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	cutoff := now.Add(-l.window)
	recent := l.hits[ip][:0]
	for _, t := range l.hits[ip] {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= l.limit {
		l.hits[ip] = recent
		return false, recent[0].Sub(cutoff)
	}
	l.hits[ip] = append(recent, now)

	if len(l.hits) > maxTrackedIPs {
		for k, ts := range l.hits {
			if len(ts) == 0 || !ts[len(ts)-1].After(cutoff) {
				delete(l.hits, k)
			}
		}
	}
	return true, 0
}

// clientIP is the address the limit counts. Behind Coolify's proxy the TCP
// peer is the proxy on a private network; then the last X-Forwarded-For
// entry (the one the proxy itself added) is the client. A peer on a public
// address is taken as the client and its X-Forwarded-For is ignored, so a
// caller can't pick its own bucket. IPv6 clients count per /64.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	peer = peer.Unmap()
	ip := peer
	if peer.IsLoopback() || peer.IsPrivate() {
		if fwd := lastForwarded(r); fwd.IsValid() {
			ip = fwd
		}
	}
	if ip.Is6() {
		p, _ := ip.Prefix(64)
		return p.String()
	}
	return ip.String()
}

func lastForwarded(r *http.Request) netip.Addr {
	values := r.Header.Values("X-Forwarded-For")
	if len(values) == 0 {
		return netip.Addr{}
	}
	parts := strings.Split(values[len(values)-1], ",")
	ip, err := netip.ParseAddr(strings.TrimSpace(parts[len(parts)-1]))
	if err != nil {
		return netip.Addr{}
	}
	return ip.Unmap()
}
