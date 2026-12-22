// apps/mobile/src/services/secureScreen.ts
//
// Screens showing a chart, messages, media or a list of patient names
// (utils/patientNameScreens.ts) hold screen protection while they are the screen in view
// (hooks/useSecureScreen.ts follows the navigator's focus, so a chart left open under
// another tab lets go). Several can hold at once (a chart under a media viewer), so each holds
// it and it is cleared when the last one lets go. The organisation decides whether it applies at all
// (admin Privacy Settings, `blockScreenshots` in /api/org/profile, default on):
// setScreenshotBlocking() is fed from the profile (hooks/useScreenshotBlockingSetting.ts).
//
// The native half is a SecureScreen module in each app:
// - Android (SecureScreenModule.kt): FLAG_SECURE, so no screenshots or screen recording and
//   a blank card in recents.
// - iOS (SecureScreen.swift): iOS can't refuse a screenshot; a cover goes over the app while
//   the screen is recorded, mirrored or shared, and after a screenshot of a protected screen a
//   short reminder shows (startScreenshotReminders below).

import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

interface SecureScreenNative {
  setSecure(enabled: boolean): void;
  /** iOS only: a small banner over the app for a few seconds. */
  showReminder?(text: string): void;
}

/** Event the iOS module sends when the person takes a screenshot. */
export const SCREENSHOT_EVENT = 'SecureScreenScreenshot';

/** The reminder after a screenshot of a patient screen (iOS can't refuse one). */
export const SCREENSHOT_REMINDER =
  "Screenshots of patient information stay on this phone. Please delete this one when you're done.";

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

/**
 * The reminder for a screenshot taken now, or null: only on iOS (Android refuses the
 * screenshot instead), only while a protected screen is in view and the organisation blocks
 * screenshots.
 */
export function screenshotReminderFor(
  os: string,
  holdCount: number,
  organisationBlocks: boolean,
): string | null {
  return os === 'ios' && secureScreenWanted(holdCount, organisationBlocks) ? SCREENSHOT_REMINDER : null;
}

let reminders: { remove(): void } | null = null;

/**
 * iOS: listen for screenshots and show the reminder when one is taken of a protected screen.
 * Started once at launch (hooks/useScreenshotBlockingSetting.ts); returns the stop function.
 */
export function startScreenshotReminders(): () => void {
  const module = native();
  if (Platform.OS !== 'ios' || !module || typeof module.showReminder !== 'function' || reminders) {
    return () => {};
  }
  const emitter = new NativeEventEmitter(module as never);
  const subscription = emitter.addListener(SCREENSHOT_EVENT, () => {
    const text = screenshotReminderFor(Platform.OS, holds, blocking);
    if (!text) return;
    try {
      module.showReminder?.(text);
    } catch (error) {
      console.warn('[secureScreen] Could not show the screenshot reminder:', error);
    }
  });
  reminders = subscription;
  return () => {
    subscription.remove();
    if (reminders === subscription) reminders = null;
  };
}
