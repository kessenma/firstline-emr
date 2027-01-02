// apps/mobile/src/services/keepAwake.ts
//
// Keeps the screen on while someone dictates (hooks/useKeepAwake.ts; the speech engine holds it
// while it listens and for a short while after, so Hands-Free's spoken prompts between fields
// don't let the phone lock). Several can hold it at once (the dictation sheet and a form field
// mic, one after the other), so each holds it and it is let go when the last one lets go.
// While the app is in the background it is always off; it comes back when the app is in front
// again and someone still holds it.
//
// The native half is a KeepAwake module in each app:
// - iOS (ios/FajrEMR/KeepAwake.swift): UIApplication.isIdleTimerDisabled.
// - Android (KeepAwakeModule.kt): FLAG_KEEP_SCREEN_ON on the activity's window.
// Without the module (jest, a build from before it) every call is a safe no-op.

import { AppState, NativeModules, Platform } from 'react-native';

interface KeepAwakeNative {
  setActive(on: boolean): void;
}

let holds = 0;
let inFront = true;
let applied = false;
let watching = false;
let logged = false;

function native(): KeepAwakeNative | null {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  const module = (NativeModules as Record<string, unknown>).KeepAwake as KeepAwakeNative | undefined;
  const found = module && typeof module.setActive === 'function' ? module : null;
  if (!logged) {
    logged = true;
    // A missing module is a warning (kept in release builds); found is a progress line.
    if (found) console.log('[keepAwake] native module loaded');
    else if (Platform.OS === 'ios' || Platform.OS === 'android') {
      console.warn('[keepAwake] native module missing: the screen may lock while dictating');
    }
  }
  return found;
}

/** Whether the screen should stay on: someone holds it and the app is in front. */
export function keepAwakeWanted(holdCount: number, appInFront: boolean): boolean {
  return holdCount > 0 && appInFront;
}

function sync(): void {
  const want = keepAwakeWanted(holds, inFront);
  if (want === applied) return;
  applied = want;
  try {
    native()?.setActive(want);
  } catch (error) {
    console.warn('[keepAwake] Could not change the screen timeout:', error);
  }
}

function watchAppState(): void {
  if (watching) return;
  watching = true;
  // 'inactive' (control centre, a system prompt) keeps it; only the background lets go.
  AppState.addEventListener('change', (state) => {
    inFront = state !== 'background';
    sync();
  });
}

/** Keep the screen on; call the returned function once to let go. */
export function holdKeepAwake(): () => void {
  watchAppState();
  holds += 1;
  sync();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
    sync();
  };
}

/** Holds right now (tests, diagnostics). */
export function keepAwakeHolds(): number {
  return holds;
}
