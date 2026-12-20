// apps/mobile/src/utils/anesthesia/prototypeSwitch.ts
// The switch that shows the anesthesia record prototype (plan D20): off unless someone turns it
// on in Settings, kept per device. With it off, nothing of the prototype is drawn.
//
// No React and no native module here: the storage comes in, so this is tested without MMKV.
// The app's instance lives in hooks/useAnesthesiaPrototype.ts.

export const ANESTHESIA_PROTOTYPE_KEY = 'anesthesia_prototype_enabled';

export interface FlagStorage {
  getBoolean: (key: string) => boolean | undefined;
  set: (key: string, value: boolean) => void;
}

export interface PrototypeSwitch {
  /** False until someone turned it on on this device. */
  get: () => boolean;
  set: (on: boolean) => void;
  /** Calls `listener` after each change; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
}

export function createPrototypeSwitch(storage: FlagStorage): PrototypeSwitch {
  const listeners = new Set<() => void>();
  const get = () => {
    try {
      return storage.getBoolean(ANESTHESIA_PROTOTYPE_KEY) === true;
    } catch {
      return false;
    }
  };
  return {
    get,
    set: (on) => {
      if (get() === on) return;
      storage.set(ANESTHESIA_PROTOTYPE_KEY, on);
      listeners.forEach((l) => l());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
