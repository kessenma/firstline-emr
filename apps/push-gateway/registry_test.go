package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestRegistrySurvivesRestart(t *testing.T) {
	h := newHarness(t, nil)
	in, key := h.addInstall("clinic", true)
	if _, err := h.srv.registry.MoveAddress(in.ID, "https://emr.example.org"); err != nil {
		t.Fatal(err)
	}

	// A new server on the same folder: same install, same key.
	h2 := newHarness(t, map[string]string{"GATEWAY_DATA_DIR": h.dir})
	who := h2.do("GET", "/v1/whoami", key, nil)
	if who.Code != 200 || who.JSON["install_id"] != in.ID || who.JSON["address"] != "https://emr.example.org" || who.JSON["sandbox_allowed"] != true {
		t.Fatalf("after restart: %d %s", who.Code, who.Raw)
	}
}

// A change made by the CLI (another process, here another Registry on the
// same file) is seen by the running server on its next request.
func TestServerSeesCLIChanges(t *testing.T) {
	h := newHarness(t, nil)
	in, key := h.addInstall("clinic", false)
	if r := h.do("GET", "/v1/whoami", key, nil); r.Code != 200 {
		t.Fatal(r.Raw)
	}
	cli, err := OpenRegistry(h.dir)
	if err != nil {
		t.Fatal(err)
	}
	if err := cli.SetSandbox(in.ID, true); err != nil {
		t.Fatal(err)
	}
	if r := h.do("GET", "/v1/whoami", key, nil); r.JSON["sandbox_allowed"] != true {
		t.Errorf("sandbox change not seen: %s", r.Raw)
	}
	if err := cli.Revoke(in.ID); err != nil {
		t.Fatal(err)
	}
	if r := h.do("GET", "/v1/whoami", key, nil); r.Code != 401 {
		t.Errorf("revoke not seen: %d", r.Code)
	}
}

// Writers in two "processes" at once lose nothing (file lock + re-read).
func TestRegistryConcurrentWriters(t *testing.T) {
	dir := t.TempDir()
	a, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	b, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		reg := a
		if i%2 == 1 {
			reg = b
		}
		go func(i int, reg *Registry) {
			defer wg.Done()
			if _, _, err := reg.Add(fmt.Sprintf("install-%d", i), nil); err != nil {
				t.Error(err)
			}
		}(i, reg)
	}
	wg.Wait()
	c, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	list, _ := c.List()
	if len(list) != 20 {
		t.Fatalf("%d installs saved, want 20", len(list))
	}
	leftovers, _ := filepath.Glob(filepath.Join(dir, ".installs-*"))
	if len(leftovers) != 0 {
		t.Errorf("temp files left: %v", leftovers)
	}
}

func TestRegistryRefusesBrokenFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, registryFileName)
	if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := OpenRegistry(dir); err == nil {
		t.Fatal("opened a broken registry")
	}
	raw, _ := os.ReadFile(path)
	if string(raw) != "{not json" {
		t.Error("broken file was changed")
	}
}

func TestRegistryAddressRules(t *testing.T) {
	reg, err := OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	addr := "https://emr.example.org"
	a, _, err := reg.Add("a", &addr)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := reg.Add("b", &addr); err != errAddressTaken {
		t.Fatalf("second add: %v", err)
	}
	b, _, _ := reg.Add("b", nil)
	prev, err := reg.MoveAddress(b.ID, addr)
	if err != nil || prev != a.ID {
		t.Fatalf("move: %q %v", prev, err)
	}
	if taken, _ := reg.AddressTaken(addr); !taken {
		t.Error("address not held after move")
	}
	if err := reg.Revoke(b.ID); err != nil {
		t.Fatal(err)
	}
	if taken, _ := reg.AddressTaken(addr); taken {
		t.Error("a revoked install still holds its address")
	}
	if err := reg.Revoke(b.ID); err != errAlreadyRevoked {
		t.Errorf("second revoke: %v", err)
	}
	if _, err := reg.Rotate(b.ID); err != errRevoked {
		t.Errorf("rotate revoked: %v", err)
	}
	if err := reg.Revoke("in_nope"); err != errUnknownID {
		t.Errorf("unknown: %v", err)
	}
}

func cliRun(t *testing.T, env map[string]string, args ...string) (int, string, string) {
	t.Helper()
	var out, errOut bytes.Buffer
	code := runCLI(args, func(k string) string { return env[k] }, &out, &errOut)
	return code, out.String(), errOut.String()
}

func TestCLI(t *testing.T) {
	dir := t.TempDir()
	env := map[string]string{"GATEWAY_DATA_DIR": dir}

	code, out, _ := cliRun(t, env, "installs", "add", "--name", "acme", "--address", "https://EMR.acme.example.org/")
	if code != 0 || !strings.Contains(out, "install_id in_") || !strings.Contains(out, "key        "+installKeyPrefix) {
		t.Fatalf("add: %d %q", code, out)
	}
	var id, key string
	for _, line := range strings.Split(out, "\n") {
		f := strings.Fields(line)
		if len(f) == 2 && f[0] == "install_id" {
			id = f[1]
		}
		if len(f) == 2 && f[0] == "key" {
			key = f[1]
		}
	}

	code, out, _ = cliRun(t, env, "installs", "list")
	if code != 0 || !strings.Contains(out, id) || !strings.Contains(out, "https://emr.acme.example.org") || strings.Contains(out, key) {
		t.Fatalf("list: %d %q", code, out)
	}
	if !strings.HasPrefix(out, "ID") || !strings.Contains(out, "SANDBOX") {
		t.Errorf("list header: %q", out)
	}

	if code, _, _ := cliRun(t, env, "installs", "add", "--name", "other", "--address", "https://emr.acme.example.org"); code != 1 {
		t.Errorf("duplicate address: %d", code)
	}
	code, _, _ = cliRun(t, env, "installs", "add", "--name", "second")
	if code != 0 {
		t.Fatal("add second")
	}
	reg, _ := OpenRegistry(dir)
	list, _ := reg.List()
	second := list[1].ID

	if code, out, _ := cliRun(t, env, "installs", "move-address", second, "https://emr.acme.example.org"); code != 0 || !strings.Contains(out, "taken from "+id) {
		t.Errorf("move-address: %d %q", code, out)
	}
	if code, _, _ := cliRun(t, env, "installs", "allow-sandbox", second, "on"); code != 0 {
		t.Error("allow-sandbox")
	}
	if code, _, _ := cliRun(t, env, "installs", "revoke", id); code != 0 {
		t.Error("revoke")
	}
	inst, ok, _ := reg.Authenticate(key)
	if ok {
		t.Errorf("revoked key still authenticates: %+v", inst)
	}
	list, _ = reg.List()
	if list[0].RevokedAt == nil || !list[1].SandboxAllowed || list[1].Address == nil {
		t.Errorf("state after CLI: %+v", list)
	}

	for _, args := range [][]string{
		{"installs"},
		{"installs", "add"},
		{"installs", "add", "--name", "bad name"},
		{"installs", "add", "--name", "x", "--address", "http://x.example.org"},
		{"installs", "revoke"},
		{"installs", "allow-sandbox", second, "maybe"},
		{"installs", "move-address", second},
		{"installs", "frobnicate"},
		{"frobnicate"},
	} {
		if code, _, _ := cliRun(t, env, args...); code != 2 {
			t.Errorf("%v: exit %d, want 2", args, code)
		}
	}
	if code, _, _ := cliRun(t, env, "installs", "revoke", "in_nope"); code != 1 {
		t.Errorf("unknown id: %d", code)
	}
	if code, out, _ := cliRun(t, env, "version"); code != 0 || strings.TrimSpace(out) != "dev" {
		t.Errorf("version: %d %q", code, out)
	}
}
