package main

import (
	"errors"
	"io"
	"net/url"
	"strings"
)

// The Telegram library, and Go's HTTP client under it, put the request
// address into their errors, and a Bot API address holds the bot token. This
// file keeps configured secrets out of anything this server logs or stores.

const redactedMark = "[redacted]"

// secretRedactor replaces known secret values in text.
type secretRedactor struct {
	secrets []string
}

// newSecretRedactor ignores empty values, so unset settings cost nothing.
func newSecretRedactor(secrets ...string) *secretRedactor {
	r := &secretRedactor{}
	for _, s := range secrets {
		if s != "" {
			r.secrets = append(r.secrets, s)
		}
	}
	return r
}

// Clean returns s with every known secret replaced.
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

// secrets is set once in main from the loaded config. Until then (and in
// tests that never load one) it cleans nothing.
var secrets = newSecretRedactor()

// withoutAddress drops the request address from an HTTP client error and
// keeps the cause ("connection refused", "context deadline exceeded").
func withoutAddress(err error) error {
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return urlErr.Err
	}
	return err
}
