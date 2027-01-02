// src/whatsNew/seenStore.ts
//
// The phone's seen set for What's new: MMKV key `whatsNew.seenLines`, a JSON array of line keys
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W11, F6). It belongs to the
// phone, not to a person or a server, and holds no patient data: sign-out, "remove this phone's
// data", a switch of account or server and leaving the demo keep it
// (src/whatsNew/__tests__/seenSurvives.test.ts fails when something starts removing it).
//
// Kept in its own file because importing utils/mmkv breaks suites that load it without a mock.

import { storage } from '../utils/mmkv';

export const SEEN_KEY = 'whatsNew.seenLines';

/** The stored seen set as text, or null when nothing was ever stored. */
export function readStoredSeen(): string | null {
  try {
    return storage.getString(SEEN_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Stores the seen set (serializeSeen's text). Skips the write when nothing changed. */
export function writeStoredSeen(text: string): void {
  try {
    if (storage.getString(SEEN_KEY) === text) return;
    storage.set(SEEN_KEY, text);
  } catch {
    // A phone that can't store it asks again next time; nothing else depends on it.
  }
}
