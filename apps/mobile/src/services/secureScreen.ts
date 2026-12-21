// apps/mobile/src/services/secureScreen.ts
//
// Screens showing a chart, messages or media hold screen protection while they are open.
// Several can be open at once (a chart under a media viewer), so each holds it and it is
// cleared when the last one lets go. The organisation decides whether it applies at all
// (admin Privacy Settings, `blockScreenshots` in /api/org/profile, default on):
// setScreenshotBlocking() is fed from the profile (hooks/useScreenshotBlockingSetting.ts).
//
// The native half is a SecureScreen module in each app:
// - Android (SecureScreenModule.kt): FLAG_SECURE, so no screenshots or screen recording and
//   a blank card in recents.
// - iOS (SecureScreen.swift): iOS can't refuse a screenshot. The app's window is drawn
//   inside a secure text field's layer, which iOS leaves out of screenshots and recordings,
//   and a cover goes over the app while the screen is recorded or mirrored.

import { NativeModules, Platform } from 'react-native';

interface SecureScreenNative {
  setSecure(enabled: boolean): void;
}

let holds = 0;
let blocking = true;
let applied = false;

function native(): SecureScreenNative | null {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  const module = (NativeModules as Record<string, unknown>).SecureScreen as SecureScreenNative | undefined;
  return module && typeof module.setSecure === 'function' ? module : null;
}

/** Whether the protection should be on: someone holds it and the organisation wants it. */
export function secureScreenWanted(holdCount: number, organisationBlocks: boolean): boolean {
  return holdCount > 0 && organisationBlocks;
}

function sync(): void {
  const want = secureScreenWanted(holds, blocking);
  if (want === applied) return;
  applied = want;
  try {
    native()?.setSecure(want);
  } catch (error) {
    console.warn('[secureScreen] Could not change the screen protection:', error);
  }
}

/** Hold the protection; call the returned function once to let go. */
export function holdSecureScreen(): () => void {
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

/** The organisation's setting (on unless the server says off). Applies at once. */
export function setScreenshotBlocking(on: boolean): void {
  if (blocking === on) return;
  blocking = on;
  sync();
}

/** Holds right now (tests, diagnostics). */
export function secureScreenHolds(): number {
  return holds;
}
