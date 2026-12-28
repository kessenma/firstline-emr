package filecrypto

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"testing"
)

// Keys and contents are made when the test runs; none is written down here.
func testKey(t *testing.T) *Key {
	t.Helper()
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		t.Fatal(err)
	}
	k, err := KeyFromSetting(hex.EncodeToString(raw))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(k.Key, raw) {
		t.Fatal("64 hex characters must be the key itself")
	}
	return k
}

func randomBytes(t *testing.T, n int) []byte {
	t.Helper()
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return b
}

func finder(keys ...*Key) func([]byte) []byte {
	return func(id []byte) []byte {
		for _, k := range keys {
			if bytes.Equal(k.ID, id) {
				return k.Key
			}
		}
		return nil
	}
}

func TestSizesAtChunkEdges(t *testing.T) {
	for _, n := range []int64{0, 1, ChunkBytes - 1, ChunkBytes, ChunkBytes + 1, 3 * ChunkBytes, 3*ChunkBytes + 7} {
		s := SealedSize(n)
		got, ok := PlainSize(s)
		if !ok || got != n {
			t.Errorf("PlainSize(SealedSize(%d)) = %d, %v", n, got, ok)
		}
	}
	if _, ok := PlainSize(HeaderBytes + 3); ok {
		t.Error("a stored size shorter than one tag is no file")
	}
}

func TestRoundTripsAndRanges(t *testing.T) {
	k := testKey(t)
	for _, n := range []int{0, 1, ChunkBytes, ChunkBytes + 1, 2*ChunkBytes + 99} {
		plain := randomBytes(t, n)
		sealed, err := Seal(plain, k, "prod/images/1/a.jpg")
		if err != nil {
			t.Fatal(err)
		}
		if int64(len(sealed)) != SealedSize(int64(n)) || !IsSealed(sealed) {
			t.Fatalf("%d bytes: wrong stored size or header", n)
		}
		if n > 16 && bytes.Contains(sealed, plain[:16]) {
			t.Fatalf("%d bytes: plain bytes visible in the stored file", n)
		}
		got, err := Open(sealed, finder(k), "prod/images/1/a.jpg")
		if err != nil || !bytes.Equal(got, plain) {
			t.Fatalf("%d bytes: round trip failed: %v", n, err)
		}
		if n > 10 {
			start, end := int64(n/3), int64(n-2)
			part, err := OpenRange(sealed, finder(k), "prod/images/1/a.jpg", start, end)
			if err != nil || !bytes.Equal(part, plain[start:end+1]) {
				t.Fatalf("%d bytes: range %d-%d failed: %v", n, start, end, err)
			}
		}
	}
}

func TestRefusesWhatWasChanged(t *testing.T) {
	k := testKey(t)
	plain := randomBytes(t, 3*ChunkBytes+5)
	sealed, _ := Seal(plain, k, "prod/audio/9/v.ogg")

	if _, err := Open(sealed, finder(k), "prod/audio/9/other.ogg"); !errors.Is(err, ErrDamaged) {
		t.Errorf("another path: %v", err)
	}
	if _, err := Open(sealed, finder(testKey(t)), "prod/audio/9/v.ogg"); !errors.Is(err, ErrUnknownKey) {
		t.Errorf("another key: %v", err)
	}
	flipped := append([]byte(nil), sealed...)
	flipped[HeaderBytes+10] ^= 1
	if _, err := Open(flipped, finder(k), "prod/audio/9/v.ogg"); !errors.Is(err, ErrDamaged) {
		t.Errorf("a changed byte: %v", err)
	}
	// Cut after the first full chunk: the remaining last chunk is not marked last.
	cut := sealed[:HeaderBytes+sealedChunk]
	if _, err := Open(cut, finder(k), "prod/audio/9/v.ogg"); err == nil {
		t.Error("a file cut at a chunk edge opened")
	}
	// Two chunks swapped.
	swapped := append([]byte(nil), sealed...)
	a := swapped[HeaderBytes : HeaderBytes+sealedChunk]
	b := append([]byte(nil), swapped[HeaderBytes+sealedChunk:HeaderBytes+2*sealedChunk]...)
	copy(swapped[HeaderBytes+sealedChunk:], a)
	copy(swapped[HeaderBytes:], b)
	if _, err := Open(swapped, finder(k), "prod/audio/9/v.ogg"); !errors.Is(err, ErrDamaged) {
		t.Errorf("swapped chunks: %v", err)
	}
}

func TestKeyFromSetting(t *testing.T) {
	if _, err := KeyFromSetting(""); err == nil {
		t.Error("empty setting accepted")
	}
	if _, err := KeyFromSetting("short-value"); err == nil {
		t.Error("short setting accepted")
	}
	long := hex.EncodeToString(randomBytes(t, 24)) // 48 characters: hashed
	k1, err := KeyFromSetting("  " + long + "\n")
	if err != nil {
		t.Fatal(err)
	}
	k2, _ := KeyFromSetting(long)
	if !bytes.Equal(k1.Key, k2.Key) || len(k1.Key) != 32 {
		t.Error("surrounding spaces must not change the key")
	}
	if len(Fingerprint(k1)) != 19 {
		t.Errorf("fingerprint %q", Fingerprint(k1))
	}
}
