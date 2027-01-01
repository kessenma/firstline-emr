// apps/web/lib/server-config/storageKeyCheck.test.ts
// Server Setup shows the storage key's fingerprint and never the key, says plainly what a
// missing key means, and notices a telegram-bots container without the same key.
import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { readPreviousStorageKey, readStorageKey } from "@/lib/storage/storageKey";
import { checkStorageKey, notificationsKeyNote } from "./storageKeyCheck";

const setting = () => crypto.randomBytes(32).toString("hex");

describe("Server Setup: file encryption key", () => {
  test("a set key shows its fingerprint, never the key", () => {
    const value = setting();
    const state = readStorageKey({ FIRSTLINE_STORAGE_KEY: value });
    if (state.state !== "set") throw new Error("not set");
    const check = checkStorageKey(state, []);
    expect(check.ok).toBe(true);
    expect(check.detail).toContain(state.fingerprint);
    expect(check.detail).not.toContain(value.slice(0, 8));
    expect(check.detail).not.toContain(value.slice(-8));
    expect(check.detail).toContain("Keep a copy of the key offline");
  });

  test("no key: uploads are refused, older files still open", () => {
    const check = checkStorageKey({ state: "missing" }, []);
    expect(check.ok).toBe(false);
    expect(check.detail).toContain("FIRSTLINE_STORAGE_KEY");
    expect(check.detail).toContain("Files stored before still open");
  });

  test("a key that can't be used, and files made with another key, fail the check", () => {
    expect(checkStorageKey({ state: "invalid", problem: "too short" }, []).ok).toBe(false);
    const state = readStorageKey({ FIRSTLINE_STORAGE_KEY: setting() });
    const check = checkStorageKey(state, ["aaaa bbbb cccc dddd"]);
    expect(check.ok).toBe(false);
    expect(check.detail).toContain("aaaa bbbb cccc dddd");
  });

  test("the telegram-bots container: same key, no key, another key, an older build", () => {
    const web = readStorageKey({ FIRSTLINE_STORAGE_KEY: setting() });
    if (web.state !== "set") throw new Error("not set");
    const ok = { components: { storage_key: "ok" }, storage_key_fingerprint: web.fingerprint };
    expect(notificationsKeyNote(ok, web)).toBeNull();
    expect(notificationsKeyNote({ components: { storage_key: "not_configured" } }, web)).toContain("not stored");
    expect(notificationsKeyNote({ components: { storage_key: "down" } }, web)).toContain("can't be used");
    const other = notificationsKeyNote({ ...ok, storage_key_fingerprint: "0000 0000 0000 0000" }, web);
    expect(other).toContain("not the web app's");
    expect(notificationsKeyNote({ components: { database: "ok" } }, web)).toBeNull();
    expect(notificationsKeyNote(null, web)).toBeNull();
  });

  test("during a rotation: the previous key's fingerprint shows, and a telegram-bots container still on it is named", () => {
    const web = readStorageKey({ FIRSTLINE_STORAGE_KEY: setting() });
    const previousValue = setting();
    const previous = readPreviousStorageKey(previousValue, web);
    if (web.state !== "set" || previous.state !== "set") throw new Error("not set");
    const check = checkStorageKey(web, [], previous);
    expect(check.ok).toBe(true);
    expect(check.detail).toContain(previous.fingerprint);
    expect(check.detail).toContain("FIRSTLINE_STORAGE_KEY_PREVIOUS");
    expect(check.detail).not.toContain(previousValue.slice(0, 8));
    expect(checkStorageKey(web, [], { state: "invalid", problem: "FIRSTLINE_STORAGE_KEY_PREVIOUS is too short" }).ok).toBe(false);
    expect(checkStorageKey(web, [], { state: "same", fingerprint: web.fingerprint }).detail).toContain("remove it");
    const onPrevious = { components: { storage_key: "ok" }, storage_key_fingerprint: previous.fingerprint };
    expect(notificationsKeyNote(onPrevious, web, previous)).toContain("still uses the previous storage key");
    expect(notificationsKeyNote({ ...onPrevious, storage_key_fingerprint: web.fingerprint }, web, previous)).toBeNull();
  });
});
