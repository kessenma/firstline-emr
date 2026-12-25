package main

import "testing"

func TestExtractLinkCode(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"ABC234", "ABC234"},
		{"abc234", "ABC234"},
		{"  XYZ789 ", "XYZ789"},
		{"/start ABC234", "ABC234"},
		{"بتجد٢٣", "بتجد٢٣"},
		// Letters the generator never uses (O, I, 0, 1) rule a word out.
		{"DOCTOR", ""},
		{"HELLO1", ""},
		{"CLINIC", ""},
		// Ordinary words can still look like codes; the API answers
		// "already_linked" for patients' chats so these messages are saved.
		{"THANKS", "THANKS"},
		{"hello", ""},
		{"ABC2345", ""},
		{"/start", ""},
	}
	for _, c := range cases {
		if got := extractLinkCode(c.in); got != c.want {
			t.Errorf("extractLinkCode(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}
