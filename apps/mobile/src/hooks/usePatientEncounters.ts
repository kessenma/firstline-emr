// apps/mobile/src/hooks/usePatientEncounters.ts
// One patient's visits (patient_encounters) read from the local PowerSync table, plus the ids
// of the notes tied to each visit, so the chart shows them offline. The queries watch their
// tables: local writes and synced changes both re-render the chart.
import { useCallback, useMemo } from 'react';
import type { EncounterRow } from '@firstline/shared/visits';
import { usePowerSyncQuery } from './powersync';
import {
  ENCOUNTERS_TABLE,
  encountersFromSyncRows,
  noteIdsByEncounter,
} from '../components/patient-chart/visits/visitsLogic';

// Removed visits normally leave the phone through the sync rule; one removed here stays in the
// local table until the upload is confirmed, so it is filtered out here as well.
export const PATIENT_ENCOUNTERS_SQL = `SELECT * FROM ${ENCOUNTERS_TABLE}
  WHERE patient_id = ? AND (status IS NULL OR status != 'entered_in_error')
  ORDER BY start_at DESC`;

export const PATIENT_VISIT_NOTES_SQL = `SELECT id, encounter_id FROM notes
  WHERE patient_id = ? AND encounter_id IS NOT NULL`;

export interface PatientEncountersResult {
  encounters: EncounterRow[];
  /** Note ids per visit id. */
  noteIdsByEncounter: Record<string, string[]>;
  /** True until the first result arrives. */
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePatientEncounters(patientId: string | null | undefined): PatientEncountersResult {
  const params = patientId ? [patientId] : [];
  const visits = usePowerSyncQuery<Record<string, unknown>>(PATIENT_ENCOUNTERS_SQL, params, {
    enabled: !!patientId,
  });
  const notes = usePowerSyncQuery<Record<string, unknown>>(PATIENT_VISIT_NOTES_SQL, params, {
    enabled: !!patientId,
  });

  const encounters = useMemo(() => encountersFromSyncRows(visits.data), [visits.data]);
  const noteIds = useMemo(() => noteIdsByEncounter(notes.data), [notes.data]);
  const refetchVisits = visits.refetch;
  const refetchNotes = notes.refetch;
  const refresh = useCallback(async () => {
    await Promise.all([refetchVisits(), refetchNotes()]);
  }, [refetchVisits, refetchNotes]);

  return {
    encounters,
    noteIdsByEncounter: noteIds,
    loading: !!patientId && visits.data === undefined && !visits.error,
    // A failed notes query only hides the visit-note links; the visits still show.
    error: visits.error ? visits.error.message || "Couldn't read the visits on this phone." : null,
    refresh,
  };
}
