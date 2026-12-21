// apps/mobile/src/hooks/patchUserSettings.ts
// The app's side of utils/userSettingsSave.ts: the stored token, the active server's URL,
// and the alert when a setting didn't reach the server.
import { Alert } from 'react-native';
import { getApiUrl } from '../config';
import { getStoredToken } from '../utils/storage';
import {
  saveUserSettings,
  settingNotSavedAlert,
  type SettingsSaveOutcome,
} from '../utils/userSettingsSave';

export function patchUserSettings(
  userId: string | null,
  settings: Record<string, unknown>,
): Promise<SettingsSaveOutcome> {
  return getStoredToken()
    .catch(() => null)
    .then(token =>
      saveUserSettings({
        userId,
        token,
        url: id => getApiUrl(`/user-settings/${id}`),
        settings,
        fetchImpl: (url, init) => fetch(url, init),
      }),
    );
}

/** Tells the person a setting didn't reach the server (nothing when it did). */
export function alertIfSettingNotSaved(outcome: SettingsSaveOutcome, keptOnThisPhone: boolean): void {
  if (outcome.saved) return;
  Alert.alert(...settingNotSavedAlert(outcome, keptOnThisPhone));
}
