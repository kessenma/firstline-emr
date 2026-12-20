// apps/mobile/src/hooks/useAnesthesiaPrototype.ts
// The device setting "Anesthesia record (prototype)": off by default, kept in MMKV on this
// phone only (plan D20). Every prototype entry point reads it; with it off nothing of the
// prototype renders and no prototype query runs.
import { useSyncExternalStore } from 'react';
import { storage } from '../utils/mmkv';
import { createPrototypeSwitch } from '../utils/anesthesia/prototypeSwitch';

export const anesthesiaPrototypeSwitch = createPrototypeSwitch({
  getBoolean: (key) => storage.getBoolean(key),
  set: (key, value) => storage.set(key, value),
});

export function useAnesthesiaPrototype(): { enabled: boolean; setEnabled: (on: boolean) => void } {
  const enabled = useSyncExternalStore(anesthesiaPrototypeSwitch.subscribe, anesthesiaPrototypeSwitch.get);
  return { enabled, setEnabled: anesthesiaPrototypeSwitch.set };
}
