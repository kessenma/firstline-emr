// apps/mobile/src/hooks/useAnesthesiaLimits.ts
// The setting behind the prototype's local anesthetic limit check: which table the clinician
// picked (none: the check is off) and the rows of "our own table". Kept in MMKV on this phone,
// like the prototype's switch. The reading and the tables live in
// @firstline/shared/anesthesia (localAnestheticLimits.ts).
import { useMemo, useSyncExternalStore } from 'react';
import { storage } from '../utils/mmkv';
import {
  DEFAULT_LIMIT_SETTINGS,
  LIMIT_SETTINGS_KEY,
  activeTable,
  parseLimitSettings,
  serializeLimitSettings,
  type LimitSettings,
  type LimitTable,
} from '@firstline/shared/anesthesia';

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: LimitSettings } | null = null;

function read(): LimitSettings {
  let raw: string | null = null;
  try {
    raw = storage.getString(LIMIT_SETTINGS_KEY) ?? null;
  } catch {
    return DEFAULT_LIMIT_SETTINGS;
  }
  // The same object while the stored text is the same, as useSyncExternalStore needs.
  if (!cache || cache.raw !== raw) cache = { raw, value: parseLimitSettings(raw) };
  return cache.value;
}

export function setLimitSettings(next: LimitSettings): void {
  try {
    storage.set(LIMIT_SETTINGS_KEY, serializeLimitSettings(next));
  } catch {
    // Storage unavailable: the check stays as it was.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLimitSettings(): {
  settings: LimitSettings;
  /** The chosen table, or null while the check is off. */
  table: LimitTable | null;
  setSettings: (next: LimitSettings) => void;
} {
  const settings = useSyncExternalStore(subscribe, read);
  const table = useMemo(() => activeTable(settings), [settings]);
  return { settings, table, setSettings: setLimitSettings };
}
