package main

import (
	"errors"
	"io"
	"net/url"
	"strings"
)

// The gateway logs start-up, errors and Apple failure reasons with a token's
// last 6 characters (plan D6). Two guards keep anything else out:
//
//   - every log line passes through a writer that replaces configured secrets
//     (the Apple key, static install keys);
//   - HTTP client errors quote the request address, and an Apple address
//     holds the full device token, so errors are logged through
//     withoutAddress and cleanToken.

const redactedMark = "[redacted]"

type secretRedactor struct {
	secrets []string
}

// newSecretRedactor ignores empty values.
func newSecretRedactor(secrets ...string) *secretRedactor {
	r := &secretRedactor{}
	for _, s := range secrets {
		if s != "" {
			r.secrets = append(r.secrets, s)
		}
	}
	return r
}

func (r *secretRedactor) Clean(s string) string {
	if r == nil {
		return s
	}
	for _, secret := range r.secrets {
		s = strings.ReplaceAll(s, secret, redactedMark)
	}
	return s
}

// Writer wraps a log destination so each line is cleaned on its way out.
func (r *secretRedactor) Writer(out io.Writer) io.Writer {
	return &redactingWriter{out: out, redactor: r}
}

type redactingWriter struct {
	out      io.Writer
	redactor *secretRedactor
}

func (w *redactingWriter) Write(p []byte) (int, error) {
	if _, err := io.WriteString(w.out, w.redactor.Clean(string(p))); err != nil {
		return 0, err
	}
	return len(p), nil
}

// withoutAddress drops the request address from an HTTP client error and
// keeps the cause ("connection refused", "context deadline exceeded").
func withoutAddress(err error) error {
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return urlErr.Err
	}
	return err
}

// tokenTail is the only part of a device token that may be logged.
func tokenTail(token string) string {
	if len(token) <= 6 {
		return "…"
	}
	return "…" + token[len(token)-6:]
}

// cleanToken replaces a full token in an error text with its tail.
func cleanToken(text, token string) string {
	if token == "" {
		return text
	}
	return strings.ReplaceAll(text, token, tokenTail(token))
}
