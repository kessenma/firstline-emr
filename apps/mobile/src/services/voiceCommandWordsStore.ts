// apps/mobile/src/services/voiceCommandWordsStore.ts
// Where a person's voice command words are kept: on this phone, per signed-in person, in the
// key-value store (not patient data). The one place that reads and writes them, so a later sync
// with the server replaces only this file (voice-notes board Q1: "on the phone now, synced
// later"). The words themselves: utils/voiceCommandWords.ts.
import { storage } from '../utils/mmkv';
import { cleanStoredWords, type StoredCommandWords } from '../utils/voiceCommandWords';

/** Key prefix (beside voice-dictation/constants.ts MMKV_KEYS); the person's id follows. */
export const VOICE_COMMAND_WORDS_KEY = 'voice_dictation_command_words';

const EMPTY: StoredCommandWords = Object.freeze({}) as StoredCommandWords;
const listeners = new Set<() => void>();
// The last value read per key, so useSyncExternalStore gets the same object until it changes.
const cache = new Map<string, StoredCommandWords>();

function keyOf(userId: string): string {
  return `${VOICE_COMMAND_WORDS_KEY}:${userId}`;
}

/** The person's words as kept (cleaned); empty when they changed nothing or nobody is signed in. */
export function readCommandWords(userId: string | null | undefined): StoredCommandWords {
  if (!userId) return EMPTY;
  const key = keyOf(userId);
  const cached = cache.get(key);
  if (cached) return cached;
  let value: StoredCommandWords = EMPTY;
  try {
    const raw = storage.getString(key);
    if (raw) value = cleanStoredWords(JSON.parse(raw));
  } catch {
    value = EMPTY;
  }
  cache.set(key, value);
  return value;
}

/** Keeps the person's words; an empty choice removes the entry (the suggested words apply). */
export function writeCommandWords(userId: string | null | undefined, words: StoredCommandWords): void {
  if (!userId) return;
  const key = keyOf(userId);
  const clean = cleanStoredWords(words);
  if (Object.keys(clean).length === 0) {
    storage.remove(key);
    cache.set(key, EMPTY);
  } else {
    storage.set(key, JSON.stringify(clean));
    cache.set(key, clean);
  }
  listeners.forEach((listener) => listener());
}

export function subscribeCommandWords(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For tests: forget the values read. */
export function resetCommandWordsCacheForTests(): void {
  cache.clear();
}
