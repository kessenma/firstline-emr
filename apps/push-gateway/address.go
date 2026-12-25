package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"syscall"
	"time"
)

// Address rules for self-service registration (contract): https only, a host
// name (no IP literal), default port, no path. The check fetch resolves the
// name, refuses loopback, private, link-local and unique-local addresses (and
// other non-public ranges), dials the IP it checked (so a name that resolves
// differently a moment later can't redirect the fetch), follows no redirects,
// gives up after 5 s and reads at most 1 KB.
//
// GATEWAY_ALLOW_PRIVATE_ADDRESSES=true lifts all of this for local tests.

const (
	checkTimeout  = 5 * time.Second
	checkMaxBytes = 1024
	challengePath = "/.well-known/firstline-push/"
)

type addressError struct{ detail string }

func (e *addressError) Error() string { return e.detail }

func badAddress(format string, args ...any) error {
	return &addressError{detail: fmt.Sprintf(format, args...)}
}

// normalizeAddress checks an install address and returns it as
// scheme://host (lower case, no trailing slash).
func normalizeAddress(raw string, allowPrivate bool) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", badAddress("address is missing")
	}
	if len(raw) > 300 {
		return "", badAddress("address is too long")
	}
	u, err := url.Parse(raw)
	if err != nil || u.Opaque != "" || u.Host == "" {
		return "", badAddress("address must look like https://emr.example.org")
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "https" && !(allowPrivate && scheme == "http") {
		return "", badAddress("address must start with https://")
	}
	if u.User != nil {
		return "", badAddress("address must not hold a user name or password")
	}
	if u.RawQuery != "" || u.Fragment != "" || strings.ContainsAny(raw, "?#") {
		return "", badAddress("address must not have a query or fragment")
	}
	if u.Path != "" && u.Path != "/" {
		return "", badAddress("address must not have a path")
	}
	host := strings.ToLower(u.Hostname())
	port := u.Port()
	if !allowPrivate {
		if port != "" {
			return "", badAddress("address must use the default port")
		}
		if _, err := netip.ParseAddr(host); err == nil {
			return "", badAddress("address must be a host name, not an IP address")
		}
		if !validHostname(host) {
			return "", badAddress("address host is not a valid public host name")
		}
	}
	hostPort := host
	if port != "" {
		hostPort = net.JoinHostPort(host, port)
	} else if strings.Contains(host, ":") {
		hostPort = "[" + host + "]"
	}
	return scheme + "://" + hostPort, nil
}

// validHostname wants at least two labels of a-z, 0-9 and '-', a top-level
// label that is not all digits, and no local-only names.
func validHostname(h string) bool {
	h = strings.TrimSuffix(h, ".")
	if len(h) == 0 || len(h) > 253 {
		return false
	}
	if h == "localhost" || strings.HasSuffix(h, ".localhost") || strings.HasSuffix(h, ".local") ||
		strings.HasSuffix(h, ".internal") || strings.HasSuffix(h, ".home.arpa") {
		return false
	}
	labels := strings.Split(h, ".")
	if len(labels) < 2 {
		return false
	}
	for _, l := range labels {
		if len(l) == 0 || len(l) > 63 || l[0] == '-' || l[len(l)-1] == '-' {
			return false
		}
		for i := 0; i < len(l); i++ {
			c := l[i]
			if !((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-') {
				return false
			}
		}
	}
	tld := labels[len(labels)-1]
	allDigits := true
	for i := 0; i < len(tld); i++ {
		if tld[i] < '0' || tld[i] > '9' {
			allDigits = false
		}
	}
	return !allDigits
}

// Ranges that are never a public web server.
var nonPublicPrefixes = mustPrefixes(
	"0.0.0.0/8",       // "this network"
	"100.64.0.0/10",   // carrier-grade NAT
	"192.0.0.0/24",    // IETF protocol assignments
	"192.0.2.0/24",    // documentation
	"198.18.0.0/15",   // benchmarking
	"198.51.100.0/24", // documentation
	"203.0.113.0/24",  // documentation
	"240.0.0.0/4",     // reserved, broadcast
	"64:ff9b::/96",    // NAT64 (could wrap a private IPv4)
	"64:ff9b:1::/48",  // local-use NAT64
	"2001:db8::/32",   // documentation
	"2002::/16",       // 6to4 (could wrap a private IPv4)
	"2001::/32",       // Teredo
	"100::/64",        // discard
)

func mustPrefixes(cidrs ...string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(cidrs))
	for _, c := range cidrs {
		out = append(out, netip.MustParsePrefix(c))
	}
	return out
}

// publicIP says whether ip may be fetched during an address check.
func publicIP(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() || ip.IsMulticast() ||
		ip.IsUnspecified() {
		return false
	}
	for _, p := range nonPublicPrefixes {
		if p.Contains(ip) {
			return false
		}
	}
	return true
}

type ipResolver interface {
	LookupIPAddr(ctx context.Context, host string) ([]net.IPAddr, error)
}

// addressChecker fetches the challenge file from an install.
type addressChecker struct {
	allowPrivate bool
	resolver     ipResolver
	ipAllowed    func(netip.Addr) bool
	timeout      time.Duration
	tlsConfig    *tls.Config // nil: system roots (tests set their own)
}

func newAddressChecker(allowPrivate bool) *addressChecker {
	return &addressChecker{
		allowPrivate: allowPrivate,
		resolver:     net.DefaultResolver,
		ipAllowed:    publicIP,
		timeout:      checkTimeout,
	}
}

var errNotPublic = errors.New("address resolves to a private or local IP address")

// dial resolves host, refuses it when any of its IPs is not public, and dials
// the checked IP itself rather than the name.
func (c *addressChecker) dial(ctx context.Context, network, addr string) (net.Conn, error) {
	d := &net.Dialer{Timeout: c.timeout}
	if c.allowPrivate {
		return d.DialContext(ctx, network, addr)
	}
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}
	if _, err := netip.ParseAddr(host); err == nil {
		return nil, errNotPublic
	}
	ips, err := c.resolver.LookupIPAddr(ctx, host)
	if err != nil {
		return nil, errors.New("address does not resolve")
	}
	var checked []netip.Addr
	for _, ia := range ips {
		ip, ok := netip.AddrFromSlice(ia.IP)
		if !ok || !c.ipAllowed(ip.Unmap()) {
			return nil, errNotPublic
		}
		checked = append(checked, ip.Unmap())
	}
	if len(checked) == 0 {
		return nil, errors.New("address does not resolve")
	}
	// Second guard at connect time, in case anything rewrites the target.
	d.Control = func(_, address string, _ syscall.RawConn) error {
		ap, err := netip.ParseAddrPort(address)
		if err != nil || !c.ipAllowed(ap.Addr().Unmap()) {
			return errNotPublic
		}
		return nil
	}
	var lastErr error
	for _, ip := range checked {
		conn, err := d.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
		lastErr = err
	}
	return nil, lastErr
}

// Check fetches <address>/.well-known/firstline-push/<token> and wants the
// token back (surrounding white space ignored). The error text is safe to
// show to the install.
func (c *addressChecker) Check(ctx context.Context, address, token string) error {
	transport := &http.Transport{
		Proxy:                  nil, // a proxy would skip the IP check
		DialContext:            c.dial,
		TLSClientConfig:        c.tlsConfig,
		TLSHandshakeTimeout:    c.timeout,
		ResponseHeaderTimeout:  c.timeout,
		DisableKeepAlives:      true,
		MaxResponseHeaderBytes: 16 << 10,
	}
	defer transport.CloseIdleConnections()
	client := &http.Client{
		Transport: transport,
		Timeout:   c.timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address+challengePath+token, nil)
	if err != nil {
		return errors.New("address can't be fetched")
	}
	req.Header.Set("User-Agent", "firstline-push-gateway/"+version)
	resp, err := client.Do(req)
	if err != nil {
		return describeFetchError(err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 && resp.StatusCode < 400 {
		return fmt.Errorf("the address answered %d; redirects are not followed", resp.StatusCode)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("the address answered %d, not 200", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, checkMaxBytes+1))
	if err != nil {
		return describeFetchError(err)
	}
	if len(body) > checkMaxBytes {
		return errors.New("the answer is longer than 1 KB")
	}
	if strings.TrimSpace(string(body)) != token {
		return errors.New("the answer does not match the challenge token")
	}
	return nil
}

func describeFetchError(err error) error {
	err = withoutAddress(err)
	var netErr net.Error
	switch {
	case errors.Is(err, errNotPublic):
		return errNotPublic
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
		return errors.New("the address did not answer within 5 s")
	case strings.Contains(err.Error(), "does not resolve"):
		return errors.New("address does not resolve")
	case strings.Contains(err.Error(), "certificate"), strings.Contains(err.Error(), "tls:"):
		return errors.New("the address's TLS certificate was not accepted")
	default:
		return errors.New("the address could not be reached")
	}
}
