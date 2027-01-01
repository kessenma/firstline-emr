// apps/mobile/src/utils/notifications/callScreen.ts
//
// Whether a call screen is up: an answered or outgoing staff call (AudioCallModal) or a
// patient video call (VideoCallSheet). A tapped notification waits while one is: the call
// wins, and the notice opens once the call screen closes (services/noticeTaps.ts).
//
// Pure: no React Native imports. useCallScreenOpen (hooks) marks a screen open while mounted.

type Listener = (open: boolean) => void;

const openScreens = new Set<string>();
const listeners = new Set<Listener>();

export function isCallScreenOpen(): boolean {
  return openScreens.size > 0;
}

/** Marks one call screen (by a key of its own) open or closed. */
export function setCallScreenOpen(key: string, open: boolean): void {
  const before = isCallScreenOpen();
  if (open) openScreens.add(key);
  else openScreens.delete(key);
  const after = isCallScreenOpen();
  if (before === after) return;
  listeners.forEach((listener) => {
    try {
      listener(after);
    } catch {
      // A listener's failure is its own.
    }
  });
}

/** Hears when the first call screen opens and the last one closes. */
export function onCallScreenChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tests. */
export function resetCallScreens(): void {
  openScreens.clear();
  listeners.clear();
}
