// apps/web/lib/storage/storageKey.ts
//
// The server's storage key (docs/features/stored-data-encryption/plan.md, D5 and D11):
// the key every stored file's own data key is wrapped with (fileCrypto.ts).
//
// It comes from FIRSTLINE_STORAGE_KEY, made by the installer, or from a file named by
// FIRSTLINE_STORAGE_KEY_FILE (a Docker secret, a separate volume). Read like the other
// keys of this server: 64 hex characters are the key itself; any other value of 32 or
// more characters is hashed with SHA-256, so the alphanumeric values installers make
// work as they are. The notifications server reads it the same way
// (apps/notifications-server/filecrypto, KeyFromSetting).
//
// Without a key the server refuses to store files and keeps reading the plain files
// stored before (StorageKeyRefusedError). Server Setup shows the key's fingerprint
// only, never the key.

import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { wrappingKeyId, type WrappingKey } from "./fileCrypto";

export const STORAGE_KEY_MIN_LENGTH = 32;

export type StorageKeyState =
  | { state: "set"; source: "setting" | "file"; key: WrappingKey; fingerprint: string }
  | { state: "missing" }
  | { state: "invalid"; problem: string };

/** The key id as Server Setup shows it: four groups of four hex digits. */
export function storageKeyFingerprint(id: Buffer): string {
  return (id.toString("hex").match(/.{4}/g) ?? []).join(" ");
}

/** The 32-byte key a setting's value stands for, or why it can't be one. */
export function keyFromSetting(raw: string): Buffer | { problem: string } {
  const value = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, "hex");
  if (value.length >= STORAGE_KEY_MIN_LENGTH) {
    return crypto.createHash("sha256").update(value, "utf8").digest();
  }
  return { problem: `too short: use 64 hex characters or a random value of ${STORAGE_KEY_MIN_LENGTH}+ characters` };
}

interface KeyEnv {
  FIRSTLINE_STORAGE_KEY?: string;
  FIRSTLINE_STORAGE_KEY_FILE?: string;
}

/** Read the key from the environment (or the file it names). Never throws. */
export function readStorageKey(
  env: KeyEnv = {
    FIRSTLINE_STORAGE_KEY: process.env.FIRSTLINE_STORAGE_KEY,
    FIRSTLINE_STORAGE_KEY_FILE: process.env.FIRSTLINE_STORAGE_KEY_FILE,
  },
  readFile: (path: string) => string = (path) => readFileSync(path, "utf8"),
): StorageKeyState {
  const setting = (env.FIRSTLINE_STORAGE_KEY ?? "").trim();
  const file = (env.FIRSTLINE_STORAGE_KEY_FILE ?? "").trim();
  if (setting && file) {
    return { state: "invalid", problem: "both FIRSTLINE_STORAGE_KEY and FIRSTLINE_STORAGE_KEY_FILE are set: keep one" };
  }
  if (!setting && !file) return { state: "missing" };
  let value = setting;
  if (file) {
    try {
      value = readFile(file);
    } catch {
      return { state: "invalid", problem: "the file FIRSTLINE_STORAGE_KEY_FILE names can't be read" };
    }
  }
  const key = keyFromSetting(value);
  if (!Buffer.isBuffer(key)) {
    return { state: "invalid", problem: `${file ? "the key file's value is" : "FIRSTLINE_STORAGE_KEY is"} ${key.problem}` };
  }
  const id = wrappingKeyId(key);
  return { state: "set", source: file ? "file" : "setting", key: { id, key }, fingerprint: storageKeyFingerprint(id) };
}

let cached: { from: string; state: StorageKeyState } | null = null;

/** The key of this process, read once per value of the settings. */
export function storageKeyState(): StorageKeyState {
  const from = `${process.env.FIRSTLINE_STORAGE_KEY ?? ""}\u0000${process.env.FIRSTLINE_STORAGE_KEY_FILE ?? ""}`;
  if (!cached || cached.from !== from) cached = { from, state: readStorageKey() };
  return cached.state;
}

/**
 * The key files were stored with before a rotation (plan D6): FIRSTLINE_STORAGE_KEY_PREVIOUS,
 * read like FIRSTLINE_STORAGE_KEY. Files that name it still open, and the background job
 * (lib/storage/encryption) moves each of them to the current key; once none is left, the
 * setting can go. New files never use it.
 */
export type PreviousStorageKeyState =
  | { state: "set"; key: WrappingKey; fingerprint: string }
  | { state: "missing" }
  /** The same key as FIRSTLINE_STORAGE_KEY: nothing to move. */
  | { state: "same"; fingerprint: string }
  | { state: "invalid"; problem: string };

export function readPreviousStorageKey(
  raw: string | undefined = process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS,
  current: StorageKeyState = storageKeyState(),
): PreviousStorageKeyState {
  const value = (raw ?? "").trim();
  if (!value) return { state: "missing" };
  const key = keyFromSetting(value);
  if (!Buffer.isBuffer(key)) return { state: "invalid", problem: `FIRSTLINE_STORAGE_KEY_PREVIOUS is ${key.problem}` };
  const id = wrappingKeyId(key);
  const fingerprint = storageKeyFingerprint(id);
  if (current.state === "set" && current.key.id.equals(id)) return { state: "same", fingerprint };
  return { state: "set", key: { id, key }, fingerprint };
}

let cachedPrevious: { from: string; state: PreviousStorageKeyState } | null = null;

/** The previous key of this process, read once per value of the settings. */
export function previousStorageKeyState(): PreviousStorageKeyState {
  const current = storageKeyState();
  const from = `${process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS ?? ""}\u0000${current.state === "set" ? current.fingerprint : ""}`;
  if (!cachedPrevious || cachedPrevious.from !== from) {
    cachedPrevious = { from, state: readPreviousStorageKey(process.env.FIRSTLINE_STORAGE_KEY_PREVIOUS, current) };
  }
  return cachedPrevious.state;
}

/**
 * The wrapping key a stored file names by `id`, or null when this server doesn't have it.
 * Readers accept the current key and, during a rotation, the previous one.
 */
export function storageKeyFor(id: Buffer): Buffer | null {
  const state = storageKeyState();
  if (state.state === "set" && state.key.id.equals(id)) return state.key.key;
  const previous = previousStorageKeyState();
  return previous.state === "set" && previous.key.id.equals(id) ? previous.key.key : null;
}

const unknownKeys = new Set<string>();

/**
 * Remember that a stored file named a key this server doesn't have (Server Setup lists
 * their fingerprints: the key they were made with is not the one set now).
 */
export function noteUnknownStorageKey(id: Buffer): void {
  if (unknownKeys.size < 20) unknownKeys.add(storageKeyFingerprint(id));
}

/** Fingerprints of keys stored files named since this process started, that it doesn't have. */
export function unknownStorageKeysSeen(): string[] {
  return [...unknownKeys];
}

/** The sentence a refused upload answers with. Names the setting, never a value. */
export const STORAGE_KEY_REFUSAL_MESSAGE =
  "Files can't be stored yet: this server has no storage key (FIRSTLINE_STORAGE_KEY). " +
  "An admin can add it; Admin → Server setup says how. Files stored before still open.";

/** The sentence when the key set does not open files stored with another key. */
export const STORAGE_KEY_WRONG_MESSAGE =
  "Files can't be stored: the storage key set on this server does not open files stored " +
  "with it before (FIRSTLINE_STORAGE_KEY). An admin can set the key they were made with; " +
  "Admin → Server setup shows both fingerprints.";

/**
 * Thrown by every write to storage while the server has no usable key, or while its key
 * does not open files already stored (D11: no new files that the right key could not
 * open). Routes answer it with `status` and `body` (lib/demo/http.ts, demoBlockedResponse,
 * answers it too, so every route that answers the demo's refusal answers this one). 503:
 * phones keep a queued photo and send it again later.
 */
export class StorageKeyRefusedError extends Error {
  readonly status = 503;
  readonly body: { error: string; storageKeyMissing: true };

  constructor(
    readonly problem: string,
    message: string = STORAGE_KEY_REFUSAL_MESSAGE,
  ) {
    super(message);
    this.name = "StorageKeyRefusedError";
    this.body = { error: message, storageKeyMissing: true };
  }
}

/** By name as well as by class: a bundler can load this module twice. */
export function isStorageKeyRefusedError(error: unknown): error is StorageKeyRefusedError {
  return (
    error instanceof StorageKeyRefusedError ||
    (error instanceof Error && error.name === "StorageKeyRefusedError")
  );
}

/** One line in the server log at start: the key's fingerprint, or why files can't be stored. */
export function logStorageKeyState(): void {
  const state = storageKeyState();
  if (state.state === "set") {
    console.log(`[storage] Files are stored encrypted; storage key fingerprint ${state.fingerprint}.`);
  } else {
    const problem = state.state === "missing" ? "FIRSTLINE_STORAGE_KEY is not set" : state.problem;
    console.error(`[storage] New files can't be stored: ${problem}. Files stored before still open. Admin → Server setup says how to add the key.`);
  }
  const previous = previousStorageKeyState();
  if (previous.state === "set") {
    console.log(`[storage] Files on the previous storage key (fingerprint ${previous.fingerprint}) still open; the background job moves them to the current key.`);
  } else if (previous.state === "invalid") {
    console.error(`[storage] ${previous.problem}: files on the previous key can't be opened.`);
  }
}

/**
 * The key new files are sealed with. Throws StorageKeyRefusedError when there is none, or
 * when this process has met a stored file made with another key (it is not the key the
 * files were made with; plan D11, "key set but wrong").
 */
export function requireStorageKey(): WrappingKey {
  const state = storageKeyState();
  if (state.state === "set") {
    if (unknownKeys.size === 0) return state.key;
    const problem = `stored files were made with another key (${[...unknownKeys].join(", ")})`;
    console.error(`[StorageService] Refusing to store a file: ${problem}`);
    throw new StorageKeyRefusedError(problem, STORAGE_KEY_WRONG_MESSAGE);
  }
  const problem = state.state === "missing" ? "no FIRSTLINE_STORAGE_KEY" : state.problem;
  console.error(`[StorageService] Refusing to store a file: ${problem}`);
  throw new StorageKeyRefusedError(problem);
}

/** Tests only: forget the keys stored files named that this process doesn't have. */
export function forgetUnknownStorageKeysForTests(): void {
  unknownKeys.clear();
}
