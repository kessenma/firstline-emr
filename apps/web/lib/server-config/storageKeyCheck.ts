// apps/web/lib/server-config/storageKeyCheck.ts
// Server Setup's view of the storage key (lib/storage/storageKey.ts): its fingerprint
// only, never the key or a hint of it, and whether the notifications server holds the
// same one. Pure, so it is tested without a database (storageKeyCheck.test.ts).
import { storageKeyState, unknownStorageKeysSeen, type StorageKeyState } from "@/lib/storage/storageKey";
import type { ServerCheck } from "./checks";

export interface NotificationsHealth {
  components?: Record<string, string>;
  storage_key_fingerprint?: string;
}

/**
 * What is wrong with the notifications server's storage key, or null when nothing is
 * (or it is a build from before stored files were encrypted, which says nothing).
 */
export function notificationsKeyNote(health: NotificationsHealth | null, web: StorageKeyState): string | null {
  const state = health?.components?.storage_key;
  if (!state) return null;
  if (state === "not_configured") {
    return "it has no FIRSTLINE_STORAGE_KEY: photos, videos and voice messages patients send on Telegram are not stored.";
  }
  if (state !== "ok") {
    return "its FIRSTLINE_STORAGE_KEY can't be used: photos, videos and voice messages patients send on Telegram are not stored.";
  }
  const theirs = health?.storage_key_fingerprint;
  if (web.state === "set" && theirs && theirs !== web.fingerprint) {
    return `its storage key (fingerprint ${theirs}) is not the web app's (${web.fingerprint}). Give both the same FIRSTLINE_STORAGE_KEY.`;
  }
  return null;
}

/** Without a key the server refuses uploads and still opens files stored before. */
export function checkStorageKey(
  state: StorageKeyState = storageKeyState(),
  unknownKeys: string[] = unknownStorageKeysSeen(),
): ServerCheck {
  const label = "File encryption key";
  const others =
    unknownKeys.length > 0
      ? ` Some stored files were made with another key (fingerprint ${unknownKeys.join(", ")}) and can't be opened: set the key they were made with.`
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
    ok: unknownKeys.length === 0,
    detail:
      `Set${state.source === "file" ? " (from FIRSTLINE_STORAGE_KEY_FILE)" : ""}. Fingerprint ${state.fingerprint}. ` +
      "New files are stored encrypted. Keep a copy of the key offline: stored files can't be opened without it." +
      others,
  };
}
