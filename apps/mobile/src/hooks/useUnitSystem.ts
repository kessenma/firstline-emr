// apps/mobile/src/hooks/useUnitSystem.ts
// The signed-in person's units (Q74): metric (kg, cm, °C) or US (lb, ft/in, °F). Read from the
// synced user_settings row, kept on the phone while a change is on its way, and saved with
// PATCH /api/user-settings/{userId} (utils/unitSystemStore.ts has the rules). Every screen that
// shows a height, weight or temperature reads it here, so a change shows everywhere at once.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { UnitSystem } from '@firstline/shared/visits';
import { usePowerSyncQuery } from './powersync';
import { TABLES } from '../db/powerSyncSchema';
import { getApiUrl } from '../config';
import { getStoredToken } from '../utils/storage';
import { TokenStorage } from '../services/TokenStorage';
import { storage } from '../utils/mmkv';
import { UnitSystemStore } from '../utils/unitSystemStore';

export const unitSystemStore = new UnitSystemStore({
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

export function useUnitSystem(): {
  unitSystem: UnitSystem;
  setUnitSystem: (next: UnitSystem) => Promise<boolean>;
} {
  const unitSystem = useSyncExternalStore(unitSystemStore.subscribe, unitSystemStore.getSnapshot);
  const userId = TokenStorage.getUser()?.id ?? null;

  const settingsQuery = usePowerSyncQuery<{ id: string; unit_system: string | null }>(
    `SELECT id, unit_system FROM ${TABLES.USER_SETTINGS} WHERE user_id = ? LIMIT 1`,
    userId ? [userId] : [],
    { enabled: !!userId },
  );
  const synced = settingsQuery.data?.[0]?.unit_system;
  const hasRow = !!settingsQuery.data?.[0];

  useEffect(() => {
    if (!userId || !hasRow) return;
    unitSystemStore.observeSynced(userId, synced ?? null);
  }, [userId, hasRow, synced]);

  // A change made offline is sent again when the screen opens and when the app comes back.
  useEffect(() => {
    void unitSystemStore.flush();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void unitSystemStore.flush();
    });
    return () => sub.remove();
  }, []);

  const setUnitSystem = useCallback((next: UnitSystem) => unitSystemStore.set(next), []);
  return { unitSystem, setUnitSystem };
}
