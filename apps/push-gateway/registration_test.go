package main

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// challengeSite is an install's web server answering the challenge path.
type challengeSite struct {
	srv   *httptest.Server
	mu    sync.Mutex
	token string
}

func newChallengeSite(t *testing.T) *challengeSite {
	t.Helper()
	c := &challengeSite{}
	c.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c.mu.Lock()
		token := c.token
		c.mu.Unlock()
		if token == "" || r.URL.Path != challengePath+token {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte(token))
	}))
	t.Cleanup(c.srv.Close)
	return c
}

func (c *challengeSite) serve(token string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.token = token
}

func TestRegistrationHappyPath(t *testing.T) {
	h := newHarness(t, map[string]string{"GATEWAY_ALLOW_PRIVATE_ADDRESSES": "true"})
	site := newChallengeSite(t)

	r := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": site.srv.URL + "/"})
	if r.Code != 200 {
		t.Fatalf("challenge: %d %s", r.Code, r.Raw)
	}
	token, _ := r.JSON["token"].(string)
	chID, _ := r.JSON["challenge_id"].(string)
	if len(token) != 32 || !strings.HasPrefix(chID, "ch_") || r.JSON["path"] != challengePath+token || r.JSON["expires_in_s"] != float64(600) {
		t.Fatalf("challenge body: %s", r.Raw)
	}

	// Not served yet: the check fails, the challenge stays open.
	r = h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": chID})
	if r.Code != 422 || r.JSON["error"] != "check_failed" {
		t.Fatalf("unserved: %d %s", r.Code, r.Raw)
	}

	site.serve(token)
	r = h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": chID})
	if r.Code != 201 {
		t.Fatalf("register: %d %s", r.Code, r.Raw)
	}
	key, _ := r.JSON["key"].(string)
	id, _ := r.JSON["install_id"].(string)
	if !strings.HasPrefix(id, "in_") || !strings.HasPrefix(key, installKeyPrefix) {
		t.Fatalf("register body: %s", r.Raw)
	}
	if r.Header.Get("Cache-Control") != "no-store" {
		t.Error("the key answer may be cached")
	}

	who := h.do("GET", "/v1/whoami", key, nil)
	if who.Code != 200 || who.JSON["install_id"] != id || who.JSON["address"] != site.srv.URL || who.JSON["sandbox_allowed"] != false {
		t.Fatalf("whoami: %d %s", who.Code, who.Raw)
	}

	// The challenge is used up.
	if r := h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": chID}); r.Code != 404 {
		t.Errorf("reused challenge: %d %s", r.Code, r.Raw)
	}

	// Stored as a hash only, D6 fields only.
	raw, err := os.ReadFile(filepath.Join(h.dir, registryFileName))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), key) || !strings.Contains(string(raw), hashKey(key)) {
		t.Error("registry does not hold just the key's hash")
	}
	for _, field := range []string{`"id"`, `"name"`, `"address"`, `"key_sha256"`, `"created_at"`, `"revoked_at"`, `"sandbox_allowed"`} {
		if !strings.Contains(string(raw), field) {
			t.Errorf("registry lacks %s", field)
		}
	}
	info, _ := os.Stat(filepath.Join(h.dir, registryFileName))
	if info.Mode().Perm() != 0o600 {
		t.Errorf("registry mode %v", info.Mode().Perm())
	}
}

func TestRegistrationSameAddressGetsNewKey(t *testing.T) {
	h := newHarness(t, map[string]string{"GATEWAY_ALLOW_PRIVATE_ADDRESSES": "true"})
	site := newChallengeSite(t)

	register := func() resp {
		r := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": site.srv.URL})
		if r.Code != 200 {
			t.Fatalf("challenge: %d %s", r.Code, r.Raw)
		}
		site.serve(r.JSON["token"].(string))
		return h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": r.JSON["challenge_id"].(string)})
	}
	first := register()
	if first.Code != 201 || first.JSON["reissued"] != false {
		t.Fatalf("first: %d %s", first.Code, first.Raw)
	}
	// A server restored without its stored key proves the address again: same install, new key.
	second := register()
	if second.Code != 201 || second.JSON["reissued"] != true || second.JSON["install_id"] != first.JSON["install_id"] {
		t.Fatalf("second: %d %s", second.Code, second.Raw)
	}
	if r := h.do("GET", "/v1/whoami", first.JSON["key"].(string), nil); r.Code != 401 {
		t.Errorf("old key after re-registration: %d", r.Code)
	}
	if r := h.do("GET", "/v1/whoami", second.JSON["key"].(string), nil); r.Code != 200 {
		t.Errorf("new key: %d %s", r.Code, r.Raw)
	}
	if list, _ := h.srv.registry.List(); len(list) != 1 {
		t.Errorf("installs = %d, want 1", len(list))
	}
}

func TestRegistrationRateLimit(t *testing.T) {
	h := newHarness(t, nil)
	body := map[string]string{"address": "https://emr.example.org"}
	for i := 0; i < registrationLimit; i++ {
		// Alternate the two routes: they share one limit.
		path := "/v1/installs/challenge"
		var b any = body
		if i%2 == 1 {
			path, b = "/v1/installs", map[string]string{"challenge_id": "ch_nope"}
		}
		if r := h.do("POST", path, "", b, "198.51.100.20:1000"); r.Code == 429 {
			t.Fatalf("request %d limited too early", i+1)
		}
	}
	r := h.do("POST", "/v1/installs/challenge", "", body, "198.51.100.20:1000")
	if r.Code != 429 || r.JSON["error"] != "rate_limited" || r.Header.Get("Retry-After") == "" {
		t.Fatalf("11th: %d %s", r.Code, r.Raw)
	}
	if r := h.do("POST", "/v1/installs/challenge", "", body, "198.51.100.21:1000"); r.Code != 200 {
		t.Errorf("another IP: %d %s", r.Code, r.Raw)
	}

	// Behind the proxy (private peer) the last X-Forwarded-For entry counts.
	for i := 0; i < registrationLimit; i++ {
		h.do("POST", "/v1/installs/challenge", "", body, "10.0.1.5:80", "1.1.1.1, 192.0.2.50")
	}
	if r := h.do("POST", "/v1/installs/challenge", "", body, "10.0.1.5:80", "192.0.2.50"); r.Code != 429 {
		t.Errorf("forwarded client not limited: %d", r.Code)
	}
	if r := h.do("POST", "/v1/installs/challenge", "", body, "10.0.1.5:80", "192.0.2.51"); r.Code != 200 {
		t.Errorf("other forwarded client: %d", r.Code)
	}
	// A public peer can't choose its bucket with X-Forwarded-For.
	if r := h.do("POST", "/v1/installs/challenge", "", body, "198.51.100.20:1000", "192.0.2.99"); r.Code != 429 {
		t.Errorf("spoofed header escaped the limit: %d", r.Code)
	}
}

func TestIPLimiterWindow(t *testing.T) {
	l := newIPLimiter(2, time.Hour)
	t0 := time.Unix(1000, 0)
	l.Allow("a", t0)
	l.Allow("a", t0.Add(time.Minute))
	if ok, wait := l.Allow("a", t0.Add(2*time.Minute)); ok || wait <= 0 || wait > time.Hour {
		t.Fatalf("third allowed=%v wait=%s", ok, wait)
	}
	if ok, _ := l.Allow("a", t0.Add(time.Hour+time.Second)); !ok {
		t.Error("not allowed after the window moved")
	}
}

func TestClientIPv6Per64(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "[2001:4860:1:2:3::9]:443"
	if got := clientIP(r); got != "2001:4860:1:2::/64" {
		t.Errorf("clientIP = %q", got)
	}
}

func TestRegistrationAddressRulesOverHTTP(t *testing.T) {
	h := newHarness(t, nil)
	for _, addr := range []string{
		"http://emr.example.org",
		"https://127.0.0.1",
		"https://[::1]",
		"https://emr.example.org:8443",
		"https://emr.example.org/emr",
		"https://localhost",
		"",
	} {
		r := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": addr}, "198.51.100.30:1")
		if r.Code != 400 || r.JSON["error"] != "bad_address" {
			t.Errorf("%q: %d %s", addr, r.Code, r.Raw)
		}
		h.srv.limiter = newIPLimiter(registrationLimit, registrationWindow)
	}

	// A name that resolves to a private address fails the check (422).
	h.srv.checker.resolver = fakeResolver{"emr.example.org": {"10.1.2.3"}}
	r := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": "https://EMR.example.org/"})
	if r.Code != 200 {
		t.Fatalf("challenge: %d %s", r.Code, r.Raw)
	}
	r = h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": r.JSON["challenge_id"].(string)})
	if r.Code != 422 || !strings.Contains(r.JSON["detail"].(string), "private") {
		t.Errorf("private name: %d %s", r.Code, r.Raw)
	}
	if r := h.do("POST", "/v1/installs", "", map[string]string{"challenge_id": "ch_unknown"}); r.Code != 404 {
		t.Errorf("unknown challenge: %d", r.Code)
	}
	if r := h.do("POST", "/v1/installs", "", map[string]string{}); r.Code != 400 {
		t.Errorf("no challenge id: %d", r.Code)
	}
}

func TestNormalizeAddress(t *testing.T) {
	good := map[string]string{
		"https://emr.example.org":   "https://emr.example.org",
		"https://EMR.Example.org/":  "https://emr.example.org",
		" https://a.b.example.org ": "https://a.b.example.org",
	}
	for in, want := range good {
		got, err := normalizeAddress(in, false)
		if err != nil || got != want {
			t.Errorf("%q: got %q, %v", in, got, err)
		}
	}
	bad := []string{
		"http://emr.example.org", "ftp://emr.example.org", "emr.example.org",
		"https://10.0.0.1", "https://[fd00::1]", "https://8.8.8.8",
		"https://emr.example.org:443", "https://emr.example.org/x", "https://emr.example.org/?a=1",
		"https://emr.example.org/#x", "https://user:pw@emr.example.org", "https://localhost",
		"https://printer.local", "https://intranet", "https://emr.example.123", "https://-x.example.org",
		"https://emr_x.example.org", "https://" + strings.Repeat("a", 300) + ".org",
	}
	for _, in := range bad {
		if got, err := normalizeAddress(in, false); err == nil {
			t.Errorf("%q accepted as %q", in, got)
		}
	}
	// The test flag allows plain http, IPs and ports.
	if got, err := normalizeAddress("http://127.0.0.1:18093", true); err != nil || got != "http://127.0.0.1:18093" {
		t.Errorf("test flag: %q %v", got, err)
	}
}

func TestPublicIP(t *testing.T) {
	for _, s := range []string{
		"127.0.0.1", "10.0.0.1", "172.16.5.4", "192.168.1.1", "169.254.169.254", "100.64.0.1",
		"0.0.0.0", "::1", "fe80::1", "fd00::1", "fc00::5", "::ffff:10.0.0.1", "::ffff:127.0.0.1",
		"64:ff9b::a00:1", "224.0.0.1", "255.255.255.255", "::",
	} {
		if publicIP(netip.MustParseAddr(s)) {
			t.Errorf("%s counted as public", s)
		}
	}
	for _, s := range []string{"8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "178.104.93.199"} {
		if !publicIP(netip.MustParseAddr(s)) {
			t.Errorf("%s counted as not public", s)
		}
	}
}

type fakeResolver map[string][]string

func (f fakeResolver) LookupIPAddr(_ context.Context, host string) ([]net.IPAddr, error) {
	ips, ok := f[strings.ToLower(host)]
	if !ok {
		return nil, errors.New("no such host")
	}
	var out []net.IPAddr
	for _, s := range ips {
		out = append(out, net.IPAddr{IP: net.ParseIP(s)})
	}
	return out, nil
}

func TestCheckRefusesNonPublicResolutions(t *testing.T) {
	c := newAddressChecker(false)
	c.resolver = fakeResolver{
		"loop.example.org":   {"127.0.0.1"},
		"priv.example.org":   {"192.168.0.10"},
		"link.example.org":   {"169.254.169.254"},
		"ula.example.org":    {"fd12:3456::1"},
		"v6loop.example.org": {"::1"},
		"mixed.example.org":  {"8.8.8.8", "10.0.0.8"},
	}
	for host := range c.resolver.(fakeResolver) {
		err := c.Check(context.Background(), "https://"+host, "tok")
		if err == nil || !strings.Contains(err.Error(), "private") {
			t.Errorf("%s: %v", host, err)
		}
	}
	if err := c.Check(context.Background(), "https://nxdomain.example.org", "tok"); err == nil || !strings.Contains(err.Error(), "resolve") {
		t.Errorf("unresolvable: %v", err)
	}
}

// The fetch dials the IP it checked and still verifies TLS for the name:
// "example.com" resolves (in this test only) to the local TLS server.
func TestCheckDialsCheckedIP(t *testing.T) {
	const token = "challenge-token"
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == challengePath+token {
			_, _ = w.Write([]byte(token + "\n"))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	_, port, _ := net.SplitHostPort(srv.Listener.Addr().String())

	pool := x509.NewCertPool()
	pool.AddCert(srv.Certificate())
	c := newAddressChecker(false)
	c.tlsConfig = &tls.Config{RootCAs: pool}
	c.ipAllowed = func(ip netip.Addr) bool { return ip.IsLoopback() } // stand-in for "public"
	c.resolver = fakeResolver{"example.com": {"127.0.0.1"}, "other.example.net": {"127.0.0.1"}}

	if err := c.Check(context.Background(), "https://example.com:"+port, token); err != nil {
		t.Fatalf("check: %v", err)
	}
	// Same IP, but the certificate is not for this name.
	if err := c.Check(context.Background(), "https://other.example.net:"+port, token); err == nil || !strings.Contains(err.Error(), "TLS") {
		t.Errorf("wrong name: %v", err)
	}
}

func TestCheckAnswers(t *testing.T) {
	const token = "tok123"
	mux := http.NewServeMux()
	mux.HandleFunc("/redirect"+challengePath+token, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/ok"+challengePath+token, http.StatusFound)
	})
	mux.HandleFunc("/big"+challengePath+token, func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(token + strings.Repeat(" ", 2000)))
	})
	mux.HandleFunc("/wrong"+challengePath+token, func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("something else"))
	})
	mux.HandleFunc("/slow"+challengePath+token, func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-time.After(3 * time.Second):
		case <-r.Context().Done():
		}
		_, _ = w.Write([]byte(token))
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	// The flag lets the checker reach the local server; the answer rules
	// still apply.
	c := newAddressChecker(true)
	c.timeout = 500 * time.Millisecond
	cases := map[string]string{
		"/redirect": "redirects are not followed",
		"/big":      "longer than 1 KB",
		"/wrong":    "does not match",
		"/slow":     "did not answer",
		"/missing":  "answered 404",
	}
	for prefix, want := range cases {
		err := c.Check(context.Background(), srv.URL+prefix, token)
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v, want %q", prefix, err, want)
		}
	}
}

func TestRegistrationClosedAndStaticMode(t *testing.T) {
	h := newHarness(t, map[string]string{"GATEWAY_REGISTRATION": "closed"})
	r := h.do("POST", "/v1/installs/challenge", "", map[string]string{"address": "https://emr.example.org"})
	if r.Code != 403 || r.JSON["error"] != "registration_closed" {
		t.Errorf("closed: %d %s", r.Code, r.Raw)
	}
	_, key := h.addInstall("by-hand", false)
	if r := h.do("POST", "/v1/installs/rotate", key, nil); r.Code != 200 {
		t.Errorf("rotate with registration closed: %d", r.Code)
	}

	staticKey := "static-" + tok("static")[:24]
	s := newHarness(t, map[string]string{"GATEWAY_INSTALL_KEYS": "acme:" + staticKey})
	for _, path := range []string{"/v1/installs/challenge", "/v1/installs", "/v1/installs/rotate"} {
		if r := s.do("POST", path, staticKey, map[string]string{"address": "https://emr.example.org"}); r.Code != 404 {
			t.Errorf("static %s: %d %s", path, r.Code, r.Raw)
		}
	}
	who := s.do("GET", "/v1/whoami", staticKey, nil)
	if who.Code != 200 || who.JSON["mode"] != "static" || who.JSON["name"] != "acme" || who.JSON["address"] != nil || who.JSON["sandbox_allowed"] != true {
		t.Errorf("static whoami: %d %s", who.Code, who.Raw)
	}
	if r := s.do("GET", "/v1/whoami", staticKey+"x", nil); r.Code != 401 {
		t.Errorf("static wrong key: %d", r.Code)
	}
	if got := results(t, s.do("POST", "/v1/push", staticKey, pushBody(alertItem(tok("s"))))); got[0].Status != statusSent {
		t.Errorf("static push: %+v", got)
	}
	if hr := s.do("GET", "/health", "", nil); hr.JSON["mode"] != "static" {
		t.Errorf("static health: %s", hr.Raw)
	}
	if _, err := os.Stat(filepath.Join(s.dir, registryFileName)); err == nil {
		t.Error("static mode wrote a registry")
	}
}

func TestRotate(t *testing.T) {
	h := newHarness(t, nil)
	in, oldKey := h.addInstall("clinic", false)
	r := h.do("POST", "/v1/installs/rotate", oldKey, nil)
	if r.Code != 200 {
		t.Fatalf("rotate: %d %s", r.Code, r.Raw)
	}
	newKey, _ := r.JSON["key"].(string)
	if newKey == "" || newKey == oldKey {
		t.Fatalf("new key: %s", r.Raw)
	}
	if r := h.do("GET", "/v1/whoami", oldKey, nil); r.Code != 401 {
		t.Errorf("old key still works: %d", r.Code)
	}
	if r := h.do("GET", "/v1/whoami", newKey, nil); r.Code != 200 || r.JSON["install_id"] != in.ID {
		t.Errorf("new key: %d %s", r.Code, r.Raw)
	}
	if r := h.do("POST", "/v1/installs/rotate", "", nil); r.Code != 401 {
		t.Errorf("rotate without key: %d", r.Code)
	}
}
