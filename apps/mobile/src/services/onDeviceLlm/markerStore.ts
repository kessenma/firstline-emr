// apps/mobile/src/services/onDeviceLlm/markerStore.ts
// The crash-while-loading marker's storage (MMKV: written synchronously, so it is on disk before a
// load starts) and the once-per-start check (board voice-tinyasr Q20). The rules themselves are
// pure: utils/onDeviceLlm/noteModelAdvice.ts.

import { storage } from '../../utils/mmkv';
import {
  takeInterruptedLoad,
  type Interruption,
  type MarkerStore,
} from '../../utils/onDeviceLlm/noteModelAdvice';

export const markerStore: MarkerStore = {
  get: (key) => storage.getString(key) ?? null,
  set: (key, value) => storage.set(key, value),
  remove: (key) => {
    storage.remove(key);
  },
};

let checked = false;
let lastStart: (Interruption & { phase: 'load' | 'run' }) | null = null;

/**
 * Once per app start, before anything loads a model: a marker still set means the system ended the
 * app while a model loaded or wrote. Counts the stop; the advice then stops loading on its own.
 */
export function checkInterruptedLoadAtStart(): (Interruption & { phase: 'load' | 'run' }) | null {
  if (checked) return lastStart;
  checked = true;
  try {
    lastStart = takeInterruptedLoad(markerStore);
    if (lastStart) {
      console.warn(
        `[OnDeviceLlm] the app closed while ${lastStart.modelId} was ${lastStart.phase === 'load' ? 'loading' : 'writing'} (${lastStart.count} in a row)`,
      );
    }
  } catch {
    lastStart = null;
  }
  return lastStart;
}
