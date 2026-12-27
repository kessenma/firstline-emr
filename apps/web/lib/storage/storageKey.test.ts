// apps/web/lib/storage/storageKey.test.ts
//
// How FIRSTLINE_STORAGE_KEY and FIRSTLINE_STORAGE_KEY_FILE are read, and the refusal
// a server without a usable key gives. Values are made when the test runs.

import { afterEach, describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import {
  STORAGE_KEY_MIN_LENGTH,
  StorageKeyRefusedError,
  isStorageKeyRefusedError,
  keyFromSetting,
  previousStorageKeyState,
  readPreviousStorageKey,
  readStorageKey,
  requireStorageKey,
  storageKeyFingerprint,
  storageKeyFor,
} from "./storageKey";
import { wrappingKeyId } from "./fileCrypto";

const hex64 = () => crypto.randomBytes(32).toString("hex");
const generated = () => crypto.randomBytes(48).toString("base64url").slice(0, 64); // like an installer's value

describe("the storage key setting", () => {
  test("64 hex characters are the key itself; longer random values are hashed", () => {
    const hex = hex64();
    expect((keyFromSetting(hex) as Buffer).equals(Buffer.from(hex, "hex"))).toBe(true);
    const value = generated();
    expect((keyFromSetting(value) as Buffer).equals(crypto.createHash("sha256").update(value).digest())).toBe(true);
    expect((keyFromSetting(` ${value}\n`) as Buffer).equals(keyFromSetting(value) as Buffer)).toBe(true);
    expect(keyFromSetting("x".repeat(STORAGE_KEY_MIN_LENGTH - 1))).toHaveProperty("problem");
  });

  test("missing, set from the setting, set from a file", () => {
    expect(readStorageKey({})).toEqual({ state: "missing" });
    const value = generated();
    const fromSetting = readStorageKey({ FIRSTLINE_STORAGE_KEY: value });
    expect(fromSetting.state).toBe("set");
    const fromFile = readStorageKey({ FIRSTLINE_STORAGE_KEY_FILE: "/run/secrets/k" }, (p) =>
      p === "/run/secrets/k" ? `${value}\n` : "",
    );
    expect(fromFile.state === "set" && fromFile.source).toBe("file");
    if (fromSetting.state !== "set" || fromFile.state !== "set") throw new Error("unreachable");
    expect(fromFile.key.key.equals(fromSetting.key.key)).toBe(true);
    expect(fromFile.fingerprint).toBe(fromSetting.fingerprint);
  });

  test("both set, a short value or an unreadable file is a problem, never a key", () => {
    const both = readStorageKey({ FIRSTLINE_STORAGE_KEY: generated(), FIRSTLINE_STORAGE_KEY_FILE: "/k" }, () => generated());
    expect(both.state).toBe("invalid");
    expect(readStorageKey({ FIRSTLINE_STORAGE_KEY: "short" }).state).toBe("invalid");
    const unreadable = readStorageKey({ FIRSTLINE_STORAGE_KEY_FILE: "/nope" }, () => {
      throw new Error("ENOENT");
    });
    expect(unreadable).toEqual({ state: "invalid", problem: "the file FIRSTLINE_STORAGE_KEY_FILE names can't be read" });
  });

  test("the fingerprint is the key id in four groups and shows nothing of the key", () => {
    const state = readStorageKey({ FIRSTLINE_STORAGE_KEY: hex64() });
    if (state.state !== "set") throw new Error("not set");
    expect(state.fingerprint).toMatch(/^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/);
    expect(state.fingerprint).toBe(storageKeyFingerprint(wrappingKeyId(state.key.key)));
    expect(state.key.key.toString("hex")).not.toContain(state.fingerprint.replace(/ /g, ""));
  });

  test("the refusal says what to do, as a 503, and names no value", () => {
    const error = new StorageKeyRefusedError("no FIRSTLINE_STORAGE_KEY");
    expect(error.status).toBe(503);
    expect(error.body.error).toContain("FIRSTLINE_STORAGE_KEY");
    expect(error.body.error).toContain("Server setup");
    expect(isStorageKeyRefusedError(error)).toBe(true);
    const lookalike = new Error("x");
    lookalike.name = "StorageKeyRefusedError";
    expect(isStorageKeyRefusedError(lookalike)).toBe(true);
    expect(isStorageKeyRefusedError(new Error("other"))).toBe(false);
  });
});

describe("the previous key during a rotation", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  });

  test("missing, set, the same key as the current one, too short", () => {
    const current = readStorageKey({ FIRSTLINE_STORAGE_KEY: hex64() });
    expect(readPreviousStorageKey("", current)).toEqual({ state: "missing" });
    const value = generated();
    const previous = readPreviousStorageKey(value, current);
    expect(previous.state).toBe("set");
    if (previous.state !== "set") throw new Error("unreachable");
    expect(previous.key.key.equals(keyFromSetting(value) as Buffer)).toBe(true);
    const sameValue = hex64();
    const same = readPreviousStorageKey(sameValue, readStorageKey({ FIRSTLINE_STORAGE_KEY: sameValue }));
    expect(same.state).toBe("same");
    expect(readPreviousStorageKey("short", current).state).toBe("invalid");
  });

  test("readers open files on either key; new files only ever use the current one", () => {
    const oldValue = hex64();
    const newValue = hex64();
    process.env.FIRSTLINE_STORAGE_KEY = newValue;
    delete process.env.FIRSTLINE_STORAGE_KEY_FILE;
    process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS = oldValue;
    const oldId = wrappingKeyId(Buffer.from(oldValue, "hex"));
    const newId = wrappingKeyId(Buffer.from(newValue, "hex"));
    expect(storageKeyFor(oldId)?.equals(Buffer.from(oldValue, "hex"))).toBe(true);
    expect(storageKeyFor(newId)?.equals(Buffer.from(newValue, "hex"))).toBe(true);
    expect(requireStorageKey().id.equals(newId)).toBe(true);
    expect(previousStorageKeyState().state).toBe("set");
    delete process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS;
    expect(storageKeyFor(oldId)).toBeNull();
  });
});
