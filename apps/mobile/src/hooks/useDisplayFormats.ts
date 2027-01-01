// apps/mobile/src/hooks/useDisplayFormats.ts
// The signed-in person's display formats on the phone (docs/features/languages README D21):
// how clinical numbers, dates and times are shown to them, like the units. Read from the synced
// user_settings row, kept on the phone while a change is on its way, saved with
// PATCH /api/user-settings/{userId} (utils/displayFormatsStore.ts has the rules). The Arabic
// month names come from the organization (README D22), read from its cached profile.
//
// The facade's formats change at once; a screen already open shows them when it draws again.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { isArabicMonthNames, setActiveFormats, type ArabicMonthNames } from '@firstline/shared/i18n';
import { usePowerSyncQuery } from './powersync';
import { TABLES } from '../db/powerSyncSchema';
import { getApiUrl } from '../config';
import { getStoredToken } from '../utils/storage';
import { TokenStorage } from '../services/TokenStorage';
import { orgProfileStore } from '../services/OrgProfileService';
import { storage } from '../utils/mmkv';
import { DisplayFormatsStore, type PhoneFormats } from '../utils/displayFormatsStore';

export const displayFormatsStore = new DisplayFormatsStore({
  storage: {
    getString: (key) => storage.getString(key),
    set: (key, value) => storage.set(key, value),
    remove: (key) => {
      storage.remove(key);
    },
  },
  getUserId: () => TokenStorage.getUser()?.id ?? null,
  getToken: async () => (await getStoredToken()) ?? null,
  settingsUrl: (userId) => getApiUrl(`/user-settings/${userId}`),
  fetchImpl: (url, init) => fetch(url, init),
});

/** The organization's Arabic month set from its cached profile (README D22). */
export function orgArabicMonths(profile: unknown): ArabicMonthNames {
  const v = (profile as { arabicMonthNames?: unknown } | null | undefined)?.arabicMonthNames;
  return isArabicMonthNames(v) ? v : 'gulf';
}

function applyNow(): void {
  let arabicMonths: ArabicMonthNames = 'gulf';
  try {
    arabicMonths = orgArabicMonths(orgProfileStore.getSnapshot().profile);
  } catch {
    // no cached profile yet: the default set
  }
  setActiveFormats({ ...displayFormatsStore.getSnapshot(), arabicMonths });
}

let started = false;

/**
 * Called once while App.tsx loads, after startLanguage(): the formats kept on this phone apply
 * before the first screen, and later changes (this phone, the synced row, the organization's
 * month set) apply as they come. Nothing is fetched or awaited.
 */
export function startDisplayFormats(): void {
  if (started) return;
  started = true;
  applyNow();
  displayFormatsStore.subscribe(applyNow);
  orgProfileStore.subscribe(applyNow);
}

export function useDisplayFormats(): {
  formats: PhoneFormats;
  setFormats: (change: Partial<PhoneFormats>) => Promise<boolean>;
} {
  const formats = useSyncExternalStore(displayFormatsStore.subscribe, displayFormatsStore.getSnapshot);
  const userId = TokenStorage.getUser()?.id ?? null;

  const settingsQuery = usePowerSyncQuery<{
    id: string;
    number_format: string | null;
    date_format: string | null;
    time_format: string | null;
  }>(
    `SELECT id, number_format, date_format, time_format FROM ${TABLES.USER_SETTINGS} WHERE user_id = ? LIMIT 1`,
    userId ? [userId] : [],
    { enabled: !!userId },
  );
  const row = settingsQuery.data?.[0];
  const key = row ? `${row.number_format}.${row.date_format}.${row.time_format}` : '';

  useEffect(() => {
    if (!userId || !row) return;
    displayFormatsStore.observeSynced(userId, row);
    // `key` stands for the three columns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key]);

  // A change made offline is sent again when the screen opens and when the app comes back.
  useEffect(() => {
    void displayFormatsStore.flush();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void displayFormatsStore.flush();
    });
    return () => sub.remove();
  }, []);

  const setFormats = useCallback((change: Partial<PhoneFormats>) => displayFormatsStore.set(change), []);
  return { formats, setFormats };
}
