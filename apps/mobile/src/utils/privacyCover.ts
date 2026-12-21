// apps/mobile/src/utils/privacyCover.ts
//
// What the phone shows of the app when it leaves the screen (app switcher, a system sheet,
// the lock button). Pure, so it is tested.
//
// iOS: a plain cover (the Firstline mark) goes over the app as soon as it stops being
//   active, so the app switcher's picture of the app is the cover, not a chart.
// Android 13+: MainActivity turns the recents screenshot off, so the system shows its own
//   blank card; chart, message and media screens also set FLAG_SECURE (secureScreen.ts).
// Older Android: the same cover once the app is in the background (best effort: Android
//   may take its picture before the cover is drawn).

export type AppStateName = 'active' | 'inactive' | 'background' | 'unknown' | 'extension' | string;

export interface CoverInputs {
  appState: AppStateName;
  /** Someone is signed in (an API session token is stored). */
  signedIn: boolean;
  platform: string;
  /** Android API level (Platform.Version there); ignored elsewhere. */
  androidApi?: number;
}

/** Android level from which MainActivity turns off the recents screenshot. */
export const ANDROID_RECENTS_SCREENSHOT_API = 33;

export function shouldCover({ appState, signedIn, platform, androidApi }: CoverInputs): boolean {
  if (!signedIn || appState === 'active') return false;
  if (platform === 'ios') return appState === 'inactive' || appState === 'background';
  if (platform === 'android') {
    if ((androidApi ?? 0) >= ANDROID_RECENTS_SCREENSHOT_API) return false;
    return appState === 'background';
  }
  return false;
}

/** The cover leaves with a short fade when the app is back (no motion, only opacity). */
export const COVER_FADE_OUT_MS = 180;
