// apps/mobile/src/services/secureScreen.ts
//
// Android: screens showing a chart, messages or media ask for FLAG_SECURE (no screenshots or
// screen recording, a blank card in recents) while they are open. Several can be open at
// once (a chart under a media viewer), so each holds the flag and it is cleared when the
// last one lets go. The native half is SecureScreenModule in the Android app; iOS has no such
// flag (it gets the app-switcher cover instead), so this does nothing there.

import { NativeModules, Platform } from 'react-native';

interface SecureScreenNative {
  setSecure(enabled: boolean): void;
}

let holds = 0;

function native(): SecureScreenNative | null {
  if (Platform.OS !== 'android') return null;
  const module = (NativeModules as Record<string, unknown>).SecureScreen as SecureScreenNative | undefined;
  return module && typeof module.setSecure === 'function' ? module : null;
}

function apply(enabled: boolean): void {
  try {
    native()?.setSecure(enabled);
  } catch (error) {
    console.warn('[secureScreen] Could not change the screen protection:', error);
  }
}

/** Hold the protection; call the returned function once to let go. */
export function holdSecureScreen(): () => void {
  holds += 1;
  if (holds === 1) apply(true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
    if (holds === 0) apply(false);
  };
}

/** Holds right now (tests, diagnostics). */
export function secureScreenHolds(): number {
  return holds;
}
