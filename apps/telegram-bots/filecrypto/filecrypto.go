// Package filecrypto writes and reads the format every stored file is kept in
// (docs/features/stored-data-encryption/plan.md, D1, D2 and "File format"). The web app
// has the same format in apps/web/lib/storage/fileCrypto.ts; its cross test runs
// cmd/flecross to check that each side opens what the other wrote.
//
//	header (80 bytes)
//	  magic "FLE1" | version 1 | key id (8)
//	  | wrapped data key: nonce (12) | AES-256-GCM(server key, data key) (32) | tag (16)
//	  | nonce prefix (7)
//	chunks
//	  AES-256-GCM(data key, nonce = prefix | chunk number (4, big-endian) | last (1),
//	              associated data = the object's path) of 64 KiB of the file, + tag (16)
//
// Only the standard library's crypto/aes and crypto/cipher are used.
package filecrypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
)

const (
	Version      = 1
	KeyIDBytes   = 8
	nonceBytes   = 12
	keyBytes     = 32
	tagBytes     = 16
	prefixBytes  = 7
	ChunkBytes   = 64 * 1024
	sealedChunk  = ChunkBytes + tagBytes
	wrapAADBytes = 4 + 1 + KeyIDBytes
	HeaderBytes  = wrapAADBytes + nonceBytes + keyBytes + tagBytes + prefixBytes

	// MetadataKey and MetadataValue mark an encrypted object in its storage metadata,
	// so a HEAD can tell its plain size. The header is what decides.
	MetadataKey   = "firstline-encryption"
	MetadataValue = "fle1"

	// MinKeyLength is the shortest setting read as a key to hash (F6 of the plan).
	MinKeyLength = 32
)

var magic = []byte("FLE1")

// ErrUnknownKey means the file names a storage key this server doesn't have.
var ErrUnknownKey = errors.New("this file was encrypted with a storage key this server doesn't have")

// ErrDamaged means the file can't be opened: damaged, cut off, moved to another path,
// or the key is wrong.
var ErrDamaged = errors.New("the stored file is damaged or the storage key does not open it")

// Key is a key that wraps data keys, with the id its files name it by.
type Key struct {
	ID  []byte
	Key []byte
}

// KeyFromSetting reads FIRSTLINE_STORAGE_KEY the way the web app does: 64 hex
// characters are the key itself; any other value of 32 or more characters is hashed
// with SHA-256 (installers make alphanumeric values).
func KeyFromSetting(value string) (*Key, error) {
	v := strings.TrimSpace(value)
	if v == "" {
		return nil, errors.New("no storage key set")
	}
	var key []byte
	if len(v) == 64 {
		if b, err := hex.DecodeString(v); err == nil {
			key = b
		}
	}
	if key == nil {
		if len(v) < MinKeyLength {
			return nil, fmt.Errorf("the storage key is too short: use %d characters or more", MinKeyLength)
		}
		sum := sha256.Sum256([]byte(v))
		key = sum[:]
	}
	return &Key{ID: KeyID(key), Key: key}, nil
}

// KeyID is the first 8 bytes of HMAC-SHA256(key, "firstline storage key id").
func KeyID(key []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("firstline storage key id"))
	return mac.Sum(nil)[:KeyIDBytes]
}

// Fingerprint is the key id as Server Setup shows it: four groups of four hex digits.
func Fingerprint(key *Key) string {
	h := hex.EncodeToString(key.ID)
	return h[0:4] + " " + h[4:8] + " " + h[8:12] + " " + h[12:16]
}

// SealedSize is the stored size of a file of plainSize bytes.
func SealedSize(plainSize int64) int64 {
	return HeaderBytes + plainSize + chunkCount(plainSize)*tagBytes
}

func chunkCount(plainSize int64) int64 {
	n := (plainSize + ChunkBytes - 1) / ChunkBytes
	if n < 1 {
		n = 1
	}
	return n
}

// PlainSize is the plain size of a stored object of storedSize bytes; ok is false when
// no file has that size.
func PlainSize(storedSize int64) (int64, bool) {
	body := storedSize - HeaderBytes
	if body < tagBytes {
		return 0, false
	}
	chunks := (body + sealedChunk - 1) / sealedChunk
	plain := body - chunks*tagBytes
	return plain, plain >= 0 && SealedSize(plain) == storedSize
}

// IsSealed reports whether these first bytes start an encrypted file.
func IsSealed(start []byte) bool {
	return len(start) >= 5 && string(start[:4]) == string(magic) && start[4] == Version
}

func gcm(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

func chunkNonce(prefix []byte, index uint32, last bool) []byte {
	nonce := make([]byte, nonceBytes)
	copy(nonce, prefix)
	binary.BigEndian.PutUint32(nonce[prefixBytes:], index)
	if last {
		nonce[nonceBytes-1] = 1
	}
	return nonce
}

// Seal encrypts a whole file for the object at path.
func Seal(plain []byte, key *Key, path string) ([]byte, error) {
	if key == nil || len(key.Key) != keyBytes || len(key.ID) != KeyIDBytes {
		return nil, errors.New("a storage key is 32 bytes with an 8-byte id")
	}
	if chunkCount(int64(len(plain))) > 1<<32 {
		return nil, errors.New("file too large")
	}
	dataKey := make([]byte, keyBytes)
	prefix := make([]byte, prefixBytes)
	wrapNonce := make([]byte, nonceBytes)
	for _, b := range [][]byte{dataKey, prefix, wrapNonce} {
		if _, err := rand.Read(b); err != nil {
			return nil, err
		}
	}
	wrap, err := gcm(key.Key)
	if err != nil {
		return nil, err
	}
	out := make([]byte, 0, SealedSize(int64(len(plain))))
	out = append(out, magic...)
	out = append(out, Version)
	out = append(out, key.ID...)
	aad := append([]byte(nil), out...)
	out = append(out, wrapNonce...)
	out = wrap.Seal(out, wrapNonce, dataKey, aad)
	out = append(out, prefix...)

	chunks, err := gcm(dataKey)
	if err != nil {
		return nil, err
	}
	n := chunkCount(int64(len(plain)))
	for i := int64(0); i < n; i++ {
		from := i * ChunkBytes
		to := from + ChunkBytes
		if to > int64(len(plain)) {
			to = int64(len(plain))
		}
		out = chunks.Seal(out, chunkNonce(prefix, uint32(i), i == n-1), plain[from:to], []byte(path))
	}
	return out, nil
}

// Opened is a file whose header has been read.
type Opened struct {
	aead   cipher.AEAD
	prefix []byte
	aad    []byte
}

// OpenHeader reads a file's header with whichever key it names.
func OpenHeader(header []byte, find func(id []byte) []byte, path string) (*Opened, error) {
	if len(header) < HeaderBytes || !IsSealed(header) {
		return nil, ErrDamaged
	}
	key := find(header[5:wrapAADBytes])
	if key == nil {
		return nil, ErrUnknownKey
	}
	wrap, err := gcm(key)
	if err != nil {
		return nil, err
	}
	at := wrapAADBytes
	nonce := header[at : at+nonceBytes]
	at += nonceBytes
	dataKey, err := wrap.Open(nil, nonce, header[at:at+keyBytes+tagBytes], header[:wrapAADBytes])
	if err != nil {
		return nil, ErrDamaged
	}
	at += keyBytes + tagBytes
	aead, err := gcm(dataKey)
	if err != nil {
		return nil, err
	}
	return &Opened{aead: aead, prefix: append([]byte(nil), header[at:at+prefixBytes]...), aad: []byte(path)}, nil
}

// OpenChunk decrypts chunk index (its stored bytes, tag included).
func (o *Opened) OpenChunk(index uint32, last bool, sealed []byte) ([]byte, error) {
	if len(sealed) < tagBytes || len(sealed) > sealedChunk || (!last && len(sealed) != sealedChunk) {
		return nil, ErrDamaged
	}
	plain, err := o.aead.Open(nil, chunkNonce(o.prefix, index, last), sealed, o.aad)
	if err != nil {
		return nil, ErrDamaged
	}
	return plain, nil
}

// Open decrypts a whole stored file.
func Open(stored []byte, find func(id []byte) []byte, path string) ([]byte, error) {
	plainSize, ok := PlainSize(int64(len(stored)))
	if !ok {
		return nil, ErrDamaged
	}
	return OpenRange(stored, find, path, 0, plainSize-1)
}

// OpenRange decrypts plain bytes start..end (inclusive) of a stored file, reading only
// the header and the chunks that hold them.
func OpenRange(stored []byte, find func(id []byte) []byte, path string, start, end int64) ([]byte, error) {
	plainSize, ok := PlainSize(int64(len(stored)))
	if !ok {
		return nil, ErrDamaged
	}
	o, err := OpenHeader(stored[:HeaderBytes], find, path)
	if err != nil {
		return nil, err
	}
	if end > plainSize-1 {
		end = plainSize - 1
	}
	final := chunkCount(plainSize) - 1
	if start < 0 || (end >= start && start >= plainSize) {
		return nil, errors.New("range outside the file")
	}
	first, last := start/ChunkBytes, end/ChunkBytes
	if end < start {
		// An empty range still checks one chunk.
		first, last = 0, 0
		if start/ChunkBytes <= final {
			first, last = start/ChunkBytes, start/ChunkBytes
		}
	}
	out := make([]byte, 0, max64(0, end-start+1))
	for i := first; i <= last; i++ {
		from := HeaderBytes + i*sealedChunk
		to := from + sealedChunk
		if to > int64(len(stored)) {
			to = int64(len(stored))
		}
		plain, err := o.OpenChunk(uint32(i), i == final, stored[from:to])
		if err != nil {
			return nil, err
		}
		lo := int64(0)
		if i == first {
			lo = start - i*ChunkBytes
		}
		hi := int64(len(plain))
		if i == last && end >= start {
			hi = end - i*ChunkBytes + 1
		}
		if lo < hi {
			out = append(out, plain[lo:hi]...)
		}
	}
	return out, nil
}

func max64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
