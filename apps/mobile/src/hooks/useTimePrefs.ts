// apps/mobile/src/hooks/useTimePrefs.ts
// How the person wants times shown (Q33): their saved default from user settings (synced
// `user_settings.time_format`, `time_zone_mode`, `home_time_zone`, so it works offline) and a
// choice made in a view, kept on this phone until the app closes. When a view's choice differs
// from the default, the view asks once whether to save it as the default, and says where the
// setting lives. Saving goes through PATCH /api/user-settings/{id} like the other settings.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { usePowerSyncQuery } from './powersync';
import { alertIfSettingNotSaved, patchUserSettings } from './patchUserSettings';
import { prefsFromRow, prefsWords, samePrefs, settingsFromPrefs, TIME_SETTINGS_PLACE, type TimePrefs } from '../utils/myCases/dayTimes';
import { t } from '@firstline/shared/i18n';

// The view's choice per account, for this run of the app (all screens share it).
const viewChoice = new Map<string, TimePrefs>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function useSavedTimePrefs(userId: string | null): { saved: TimePrefs; loaded: boolean } {
  const q = usePowerSyncQuery<{ time_format: string | null; time_zone_mode: string | null; home_time_zone: string | null }>(
    'SELECT time_format, time_zone_mode, home_time_zone FROM user_settings WHERE user_id = ? LIMIT 1',
    userId ? [userId] : [],
    { enabled: !!userId },
  );
  const row = q.data?.[0];
  const saved = useMemo(() => prefsFromRow(row), [row]);
  return { saved, loaded: q.data !== undefined };
}

/** Save the time display as the person's default; says so when it didn't reach the server. */
export async function saveTimeDefault(userId: string | null, prefs: TimePrefs): Promise<boolean> {
  const outcome = await patchUserSettings(userId, settingsFromPrefs(prefs));
  alertIfSettingNotSaved(outcome, false);
  return outcome.saved;
}

export function useTimePrefs(userId: string | null) {
  const { saved } = useSavedTimePrefs(userId);
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  let override = userId ? viewChoice.get(userId) ?? null : null;
  // Once the saved default (synced back after a save) equals the view's choice, the choice goes.
  if (userId && override && samePrefs(override, saved)) {
    viewChoice.delete(userId);
    override = null;
  }
  const prefs = override ?? saved;

  /** A choice made in a view: shown at once, then the save-as-default question when it differs. */
  const change = useCallback(
    (next: TimePrefs) => {
      if (!userId) return;
      viewChoice.set(userId, next);
      changed();
      if (samePrefs(next, saved)) return;
      Alert.alert('Save as your default?', t('On this screen times now show with the {words}. Save that as your default, or keep it only here? You can change it any time in {place}.', { words: prefsWords(next), place: TIME_SETTINGS_PLACE }), [
        { text: 'Only here', style: 'cancel' },
        {
          text: 'Save as default',
          // The choice stays shown until the saved default syncs back with the same value.
          onPress: () => void saveTimeDefault(userId, next),
        },
      ]);
    },
    [saved, userId],
  );

  return { prefs, saved, change, fromView: !!override };
}

/** For tests: forget the views' choices. */
export function resetTimeChoicesForTests(): void {
  viewChoice.clear();
}
