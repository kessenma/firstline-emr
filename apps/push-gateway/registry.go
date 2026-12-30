package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"syscall"
	"time"
)

// The registry of installs: one small JSON file, GATEWAY_DATA_DIR/installs.json
// (plan D6). Per install only id, name, address, key hash, created, revoked and
// sandbox_allowed. No counts, no last-used times.
//
// The server and the CLI (`docker exec ... push-gateway installs ...`) share
// the file:
//
//   - every change takes an exclusive flock on installs.json.lock, re-reads
//     the file, applies the change and writes a temp file that is renamed over
//     installs.json, so no change is lost and no reader sees half a file;
//   - the server checks the file before each lookup and re-reads it when it
//     was replaced (another inode, size or mtime), so a revoke from the CLI
//     takes effect on the next request without a restart.

const (
	registryFileName = "installs.json"
	registryLockName = "installs.json.lock"
	registryVersion  = 1
)

var (
	errAddressTaken   = errors.New("address_taken")
	errUnknownID      = errors.New("unknown install id")
	errRevoked        = errors.New("install is revoked")
	errAlreadyRevoked = errors.New("install is already revoked")
)

// Install is one registered install, exactly the D6 fields.
type Install struct {
	ID             string     `json:"id"`
	Name           string     `json:"name"`
	Address        *string    `json:"address"`
	KeySHA256      string     `json:"key_sha256"`
	CreatedAt      time.Time  `json:"created_at"`
	RevokedAt      *time.Time `json:"revoked_at"`
	SandboxAllowed bool       `json:"sandbox_allowed"`
}

func (in Install) active() bool { return in.RevokedAt == nil }

type registryFile struct {
	Version  int       `json:"version"`
	Installs []Install `json:"installs"`
}

type Registry struct {
	dir  string
	path string
	now  func() time.Time

	mu     sync.Mutex
	data   registryFile
	loaded os.FileInfo // nil when the file did not exist at last load
}

// OpenRegistry creates the folder if needed and loads the file. A file that
// exists but can't be read is an error: starting empty would overwrite it.
func OpenRegistry(dir string) (*Registry, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("registry folder: %w", err)
	}
	r := &Registry{
		dir:  dir,
		path: filepath.Join(dir, registryFileName),
		now:  func() time.Time { return time.Now().UTC() },
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.load(); err != nil {
		return nil, err
	}
	return r, nil
}

// load reads the file into memory. Caller holds r.mu.
func (r *Registry) load() error {
	f, err := os.Open(r.path)
	if errors.Is(err, os.ErrNotExist) {
		r.data = registryFile{Version: registryVersion}
		r.loaded = nil
		return nil
	}
	if err != nil {
		return fmt.Errorf("registry: %w", err)
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return fmt.Errorf("registry: %w", err)
	}
	var data registryFile
	if err := json.NewDecoder(f).Decode(&data); err != nil {
		return fmt.Errorf("registry: %s is not valid JSON: %w", r.path, err)
	}
	if data.Version == 0 {
		data.Version = registryVersion
	}
	r.data = data
	r.loaded = info
	return nil
}

// changedOnDisk says whether the file was replaced since the last load.
// Caller holds r.mu.
func (r *Registry) changedOnDisk() bool {
	info, err := os.Stat(r.path)
	if err != nil {
		return r.loaded != nil
	}
	if r.loaded == nil {
		return true
	}
	return !os.SameFile(info, r.loaded) || info.Size() != r.loaded.Size() || !info.ModTime().Equal(r.loaded.ModTime())
}

// refresh re-reads the file when it changed. On a read error the copy in
// memory stays in use and the error is returned for logging.
func (r *Registry) refresh() error {
	if !r.changedOnDisk() {
		return nil
	}
	return r.load()
}

// update applies fn to a fresh copy of the file under the file lock and
// writes the result atomically.
func (r *Registry) update(fn func(*registryFile) error) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	unlock, err := r.lockFile()
	if err != nil {
		return err
	}
	defer unlock()

	if err := r.load(); err != nil {
		return err
	}
	next := registryFile{Version: r.data.Version, Installs: append([]Install(nil), r.data.Installs...)}
	if err := fn(&next); err != nil {
		return err
	}
	if err := r.write(next); err != nil {
		return err
	}
	return r.load()
}

func (r *Registry) lockFile() (func(), error) {
	f, err := os.OpenFile(filepath.Join(r.dir, registryLockName), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, fmt.Errorf("registry lock: %w", err)
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, fmt.Errorf("registry lock: %w", err)
	}
	return func() {
		_ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
		f.Close()
	}, nil
}

// write saves data through a temp file in the same folder and a rename.
func (r *Registry) write(data registryFile) error {
	body, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}
	body = append(body, '\n')

	tmp, err := os.CreateTemp(r.dir, ".installs-*.json")
	if err != nil {
		return fmt.Errorf("registry write: %w", err)
	}
	tmpName := tmp.Name()
	cleanup := func() { _ = os.Remove(tmpName) }

	if _, err := tmp.Write(body); err != nil {
		tmp.Close()
		cleanup()
		return fmt.Errorf("registry write: %w", err)
	}
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		cleanup()
		return fmt.Errorf("registry write: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		cleanup()
		return fmt.Errorf("registry write: %w", err)
	}
	if err := tmp.Close(); err != nil {
		cleanup()
		return fmt.Errorf("registry write: %w", err)
	}
	if err := os.Rename(tmpName, r.path); err != nil {
		cleanup()
		return fmt.Errorf("registry write: %w", err)
	}
	if d, err := os.Open(r.dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return nil
}

// List returns every install, oldest first.
func (r *Registry) List() ([]Install, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	err := r.refresh()
	out := append([]Install(nil), r.data.Installs...)
	sort.SliceStable(out, func(i, j int) bool { return out[i].CreatedAt.Before(out[j].CreatedAt) })
	return out, err
}

// Authenticate finds the active install whose key hash matches key. Every
// active install is compared, in constant time, whatever matched first.
func (r *Registry) Authenticate(key string) (Install, bool, error) {
	if key == "" {
		return Install{}, false, nil
	}
	h := hashKey(key)
	r.mu.Lock()
	defer r.mu.Unlock()
	err := r.refresh()
	var found Install
	ok := false
	for _, in := range r.data.Installs {
		if sameHash(in.KeySHA256, h) && in.active() && !ok {
			found, ok = in, true
		}
	}
	return found, ok, err
}

// AddressTaken says whether an active install already holds address.
func (r *Registry) AddressTaken(address string) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	err := r.refresh()
	return holderOf(r.data.Installs, address) >= 0, err
}

func holderOf(installs []Install, address string) int {
	for i, in := range installs {
		if in.active() && in.Address != nil && *in.Address == address {
			return i
		}
	}
	return -1
}

// Add creates an install and returns it with its key (shown once).
// address may be nil (installs added by hand without one).
func (r *Registry) Add(name string, address *string) (Install, string, error) {
	key, err := newInstallKey()
	if err != nil {
		return Install{}, "", err
	}
	id, err := newInstallID()
	if err != nil {
		return Install{}, "", err
	}
	in := Install{
		ID:        id,
		Name:      name,
		KeySHA256: hashKey(key),
		CreatedAt: r.now().Truncate(time.Second),
	}
	if address != nil {
		a := *address
		in.Address = &a
	}
	err = r.update(func(f *registryFile) error {
		if in.Address != nil && holderOf(f.Installs, *in.Address) >= 0 {
			return errAddressTaken
		}
		f.Installs = append(f.Installs, in)
		return nil
	})
	if err != nil {
		return Install{}, "", err
	}
	return in, key, nil
}

func findInstall(installs []Install, id string) int {
	for i, in := range installs {
		if in.ID == id {
			return i
		}
	}
	return -1
}

// AddOrReissue is self-service registration after the address check passed. A new address
// gets a new install. An address an active install already holds gets that install a new key
// (the old one stops at once): passing the check proves control of the address, so a server
// restored without its stored key can register again without the operator. reissued says which.
func (r *Registry) AddOrReissue(name, address string) (in Install, key string, reissued bool, err error) {
	key, err = newInstallKey()
	if err != nil {
		return Install{}, "", false, err
	}
	id, err := newInstallID()
	if err != nil {
		return Install{}, "", false, err
	}
	err = r.update(func(f *registryFile) error {
		if h := holderOf(f.Installs, address); h >= 0 {
			f.Installs[h].KeySHA256 = hashKey(key)
			in, reissued = f.Installs[h], true
			return nil
		}
		a := address
		in = Install{ID: id, Name: name, Address: &a, KeySHA256: hashKey(key), CreatedAt: r.now().Truncate(time.Second)}
		f.Installs = append(f.Installs, in)
		return nil
	})
	if err != nil {
		return Install{}, "", false, err
	}
	return in, key, reissued, nil
}

// Revoke ends an install's key at once. Its address becomes free.
func (r *Registry) Revoke(id string) error {
	return r.update(func(f *registryFile) error {
		i := findInstall(f.Installs, id)
		if i < 0 {
			return errUnknownID
		}
		if !f.Installs[i].active() {
			return errAlreadyRevoked
		}
		t := r.now().Truncate(time.Second)
		f.Installs[i].RevokedAt = &t
		return nil
	})
}

func (r *Registry) SetSandbox(id string, allowed bool) error {
	return r.update(func(f *registryFile) error {
		i := findInstall(f.Installs, id)
		if i < 0 {
			return errUnknownID
		}
		f.Installs[i].SandboxAllowed = allowed
		return nil
	})
}

// MoveAddress gives address to install id. An active install holding it
// loses it; its id is returned (empty when nobody held it).
func (r *Registry) MoveAddress(id, address string) (string, error) {
	previous := ""
	err := r.update(func(f *registryFile) error {
		i := findInstall(f.Installs, id)
		if i < 0 {
			return errUnknownID
		}
		if !f.Installs[i].active() {
			return errRevoked
		}
		if h := holderOf(f.Installs, address); h >= 0 && h != i {
			previous = f.Installs[h].ID
			f.Installs[h].Address = nil
		}
		a := address
		f.Installs[i].Address = &a
		return nil
	})
	return previous, err
}

// Rotate gives install id a new key; the old one stops working at once.
func (r *Registry) Rotate(id string) (string, error) {
	key, err := newInstallKey()
	if err != nil {
		return "", err
	}
	err = r.update(func(f *registryFile) error {
		i := findInstall(f.Installs, id)
		if i < 0 {
			return errUnknownID
		}
		if !f.Installs[i].active() {
			return errRevoked
		}
		f.Installs[i].KeySHA256 = hashKey(key)
		return nil
	})
	if err != nil {
		return "", err
	}
	return key, nil
}
