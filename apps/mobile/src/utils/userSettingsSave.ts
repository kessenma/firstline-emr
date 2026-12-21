// apps/mobile/src/utils/userSettingsSave.ts
//
// Saving one of the signed-in person's settings with PATCH /api/user-settings/{userId}
// (notification preferences, chart view, Wi-Fi only sync, translation model download, call
// transcription). Before this, the toggles ignored the answer: offline, after a refusal or a
// server error the change stayed on the phone and quietly went back later (edge audit
// API-14). Now every save says whether it reached the server, and the hook either keeps the
// change on this phone or puts the old value back, and tells the person which.
//
// Pure: fetch and the token come in as arguments. Tested in __tests__/userSettingsSave.test.ts.
import { failureMessage } from './apiFailure';

export type SettingsSaveOutcome =
  | { saved: true }
  | { saved: false; reason: 'signed_out' | 'offline' | 'refused'; message: string };

export interface SaveUserSettingsArgs {
  userId: string | null;
  token: string | null;
  /** `<getApiUrl()>/user-settings/<userId>` */
  url: (userId: string) => string;
  settings: Record<string, unknown>;
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
}

export async function saveUserSettings(args: SaveUserSettingsArgs): Promise<SettingsSaveOutcome> {
  if (!args.userId || !args.token) {
    return { saved: false, reason: 'signed_out', message: "You're signed out." };
  }
  let res;
  try {
    res = await args.fetchImpl(args.url(args.userId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${args.token}` },
      body: JSON.stringify({ settings: args.settings }),
    });
  } catch {
    return { saved: false, reason: 'offline', message: "Couldn't reach the server." };
  }
  if (res.ok) return { saved: true };
  const text = await res.text().catch(() => '');
  return {
    saved: false,
    reason: 'refused',
    message: failureMessage(res.status, text, 'The server refused the change'),
  };
}

/**
 * Title and text for the alert after a setting didn't reach the server. `keptOnThisPhone`:
 * the hook keeps the new value on this phone (settings this phone reads locally first);
 * otherwise it has put the old value back.
 */
export function settingNotSavedAlert(
  outcome: Extract<SettingsSaveOutcome, { saved: false }>,
  keptOnThisPhone: boolean,
): [title: string, message: string] {
  const why = /[.!?]$/.test(outcome.message) ? outcome.message : `${outcome.message}.`;
  return keptOnThisPhone
    ? [
        'Changed on this phone only',
        `${why} Your account and other devices keep the old setting. Change it again when you're online to save it.`,
      ]
    : ['Setting not changed', `${why} Try again when you're online.`];
}
