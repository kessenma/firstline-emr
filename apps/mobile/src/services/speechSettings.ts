// apps/mobile/src/services/speechSettings.ts
// The per-user beta switch "Use TinyASR for dictation (beta)" (iPhone only; plan D6). Kept on the
// phone in MMKV, off by default; Phase 2 moves dictation settings into synced user settings.
// MMKV is required lazily so suites that load the dictation hooks don't need its native module.

import { useSyncExternalStore } from 'react';

const KEY = 'dictation_use_tinyasr';
const listeners = new Set<() => void>();

type Storage = { getBoolean(key: string): boolean | undefined; set(key: string, value: boolean): void };

function store(): Storage | null {
  try {
    return require('../utils/mmkv').storage as Storage;
  } catch {
    return null;
  }
}

export function getUseTinyAsr(): boolean {
  return store()?.getBoolean(KEY) === true;
}

export function setUseTinyAsr(value: boolean): void {
  store()?.set(KEY, value);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The switch, kept in step across screens. */
export function useTinyAsrPreference(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, getUseTinyAsr, getUseTinyAsr);
  return [value, setUseTinyAsr];
}
