// apps/mobile/src/hooks/usePatientChartViewPreference.ts
// React hook for reading/writing the patient_chart_view user setting.
// Uses MMKV for immediate cross-component persistence and API for server sync. The MMKV copy
// is kept per person (utils/personPreferences.ts): on a shared phone the next person gets
// their own view, not the last person's.

import { useState, useCallback, useEffect } from 'react';
import { usePowerSyncQuery } from './powersync';
import { TABLES } from '../db/powerSyncSchema';
import { alertIfSettingNotSaved, patchUserSettings } from './patchUserSettings';
import { TokenStorage } from '../services/TokenStorage';
import { storage } from '../utils/mmkv';
import {
  readPersonBoolean,
  readPersonString,
  removePersonValue,
  writePersonValue,
} from '../utils/personPreferences';
import type { PatientChartViewMode } from '@firstline/shared/user';

export type { PatientChartViewMode };

const MMKV_KEY = 'patient_chart_view_preference';
// Tracks whether the user has explicitly set a value this session.
// Prevents stale PowerSync data from overwriting the user's choice
// before the API round-trip completes.
const MMKV_DIRTY_KEY = 'patient_chart_view_dirty';

function readFromMMKV(userId: string | null): PatientChartViewMode {
  const stored = readPersonString(storage, MMKV_KEY, userId);
  return stored === 'dashboard' ? 'dashboard' : 'tabs';
}

interface UsePatientChartViewPreferenceReturn {
  /** Current view mode: 'tabs' (classic tab bar) or 'dashboard' (summary cards + sheets) */
  chartView: PatientChartViewMode;
  isLoading: boolean;
  /** Switch to a different chart view mode */
  setChartView: (mode: PatientChartViewMode) => Promise<void>;
}

export function usePatientChartViewPreference(): UsePatientChartViewPreferenceReturn {
  const userId = TokenStorage.getUser()?.id ?? null;

  // Read initial value from MMKV synchronously — shared across all hook instances
  const [chartView, setChartViewState] = useState<PatientChartViewMode>(() => readFromMMKV(userId));

  const settingsQuery = usePowerSyncQuery<{
    id: string;
    patient_chart_view: string | null;
  }>(
    `SELECT id, patient_chart_view FROM ${TABLES.USER_SETTINGS} WHERE user_id = ? LIMIT 1`,
    userId ? [userId] : [],
    { enabled: !!userId },
  );

  const settingsRow = settingsQuery.data?.[0];

  // Seed MMKV from PowerSync on first load (fresh install / new login).
  // Skip if the user has a pending local write that hasn't synced yet,
  // otherwise the stale PowerSync value would overwrite their choice.
  useEffect(() => {
    if (!settingsRow) return;
    const isDirty = readPersonBoolean(storage, MMKV_DIRTY_KEY, userId) === true;
    if (isDirty) {
      // Local write is pending — check if PowerSync now matches it
      const serverValue: PatientChartViewMode =
        settingsRow.patient_chart_view === 'dashboard' ? 'dashboard' : 'tabs';
      if (serverValue === readFromMMKV(userId)) {
        // Server caught up, clear dirty flag
        removePersonValue(storage, MMKV_DIRTY_KEY, userId);
      }
      return;
    }
    // No pending local write — PowerSync is authoritative (handles
    // settings changed on web or another device)
    const serverValue: PatientChartViewMode =
      settingsRow.patient_chart_view === 'dashboard' ? 'dashboard' : 'tabs';
    const localValue = readFromMMKV(userId);
    if (serverValue !== localValue) {
      writePersonValue(storage, MMKV_KEY, userId, serverValue);
      setChartViewState(serverValue);
    }
  }, [settingsRow?.patient_chart_view, userId]);

  const setChartView = useCallback(
    async (mode: PatientChartViewMode) => {
      // 1. Write to MMKV for immediate cross-component persistence
      writePersonValue(storage, MMKV_KEY, userId, mode);
      writePersonValue(storage, MMKV_DIRTY_KEY, userId, true);
      setChartViewState(mode);

      // 2. Persist to server via API. Not saved: this phone keeps the choice (the dirty flag
      // keeps the synced row from overriding it) and says the account didn't get it.
      const outcome = await patchUserSettings(userId, { patientChartView: mode });
      alertIfSettingNotSaved(outcome, true);
    },
    [userId],
  );

  return {
    chartView,
    isLoading: settingsQuery.isLoading,
    setChartView,
  };
}
