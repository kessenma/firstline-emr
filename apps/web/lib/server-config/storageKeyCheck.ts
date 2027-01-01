// apps/web/lib/server-config/storageKeyCheck.ts
// Server Setup's view of the storage key (lib/storage/storageKey.ts): its fingerprint
// only, never the key or a hint of it, the previous key's during a rotation, and whether
// the telegram-bots container holds the same one. Pure, so it is tested without a database
// (storageKeyCheck.test.ts).
import {
  previousStorageKeyState,
  storageKeyState,
  unknownStorageKeysSeen,
  type PreviousStorageKeyState,
  type StorageKeyState,
} from "@/lib/storage/storageKey";
import type { ServerCheck } from "./checks";

export interface NotificationsHealth {
  components?: Record<string, string>;
  storage_key_fingerprint?: string;
}

/**
 * What is wrong with the telegram-bots container's storage key, or null when nothing is
 * (or it is a build from before stored files were encrypted, which says nothing).
 */
export function notificationsKeyNote(
  health: NotificationsHealth | null,
  web: StorageKeyState,
  previous: PreviousStorageKeyState = { state: "missing" },
): string | null {
  const state = health?.components?.storage_key;
  if (!state) return null;
  if (state === "not_configured") {
    return "it has no FIRSTLINE_STORAGE_KEY: photos, videos and voice messages patients send on Telegram are not stored.";
  }
  if (state !== "ok") {
    return "its FIRSTLINE_STORAGE_KEY can't be used: photos, videos and voice messages patients send on Telegram are not stored.";
  }
  const theirs = health?.storage_key_fingerprint;
  if (web.state === "set" && theirs && previous.state === "set" && theirs === previous.fingerprint) {
    return (
      `it still uses the previous storage key (fingerprint ${theirs}). Give it the web app's FIRSTLINE_STORAGE_KEY ` +
      `(${web.fingerprint}) before FIRSTLINE_STORAGE_KEY_PREVIOUS is removed: files it stores until then are on the previous key.`
    );
  }
  if (web.state === "set" && theirs && theirs !== web.fingerprint) {
    return `its storage key (fingerprint ${theirs}) is not the web app's (${web.fingerprint}). Give both the same FIRSTLINE_STORAGE_KEY.`;
  }
  return null;
}

/** Without a key the server refuses uploads and still opens files stored before. */
export function checkStorageKey(
  state: StorageKeyState = storageKeyState(),
  unknownKeys: string[] = unknownStorageKeysSeen(),
  previous: PreviousStorageKeyState = previousStorageKeyState(),
): ServerCheck {
  const label = "File encryption key";
  const others =
    unknownKeys.length > 0
      ? ` Some stored files were made with another key (fingerprint ${unknownKeys.join(", ")}) and can't be opened: set the key they were made with.`
      : "";
  const rotation =
    previous.state === "set"
      ? ` Previous key (FIRSTLINE_STORAGE_KEY_PREVIOUS) fingerprint ${previous.fingerprint}: files on it still open while the background job moves them to the current key (Stored file encryption, below).`
      : previous.state === "same"
        ? " FIRSTLINE_STORAGE_KEY_PREVIOUS holds the same key as FIRSTLINE_STORAGE_KEY: remove it."
        : previous.state === "invalid"
          ? ` ${previous.problem}: files on the previous key can't be opened.`
          : "";
  if (state.state === "missing") {
    return {
      id: "storage-key",
      label,
      ok: false,
      detail:
        "Not set: new files can't be stored until FIRSTLINE_STORAGE_KEY is added (docs: Running your server → File encryption key). Files stored before still open." +
        others,
    };
  }
  if (state.state === "invalid") {
    return { id: "storage-key", label, ok: false, detail: `Can't be used: ${state.problem}. New files can't be stored.${others}` };
  }
  return {
    id: "storage-key",
    label,
    ok: unknownKeys.length === 0 && previous.state !== "invalid",
    detail:
      `Set${state.source === "file" ? " (from FIRSTLINE_STORAGE_KEY_FILE)" : ""}. Fingerprint ${state.fingerprint}. ` +
      "New files are stored encrypted. Keep a copy of the key offline: stored files can't be opened without it." +
      rotation +
      others,
  };
}
