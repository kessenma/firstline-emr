// apps/mobile/src/hooks/usePatientObservations.ts
// One patient's vitals and lab results (patient_observations) read from the local PowerSync
// table, so the chart shows them offline. `value_num` is a REAL column on the phone (PowerSync
// streams Postgres numeric as text; the mapper accepts both), `components` is JSON text.
import { useMemo } from 'react';
import type { ObservationRow } from '@firstline/shared/visits';
import { usePowerSyncQuery } from './powersync';
import {
  OBSERVATIONS_TABLE,
  observationsFromSyncRows,
} from '../components/patient-chart/visits/visitsLogic';

export const PATIENT_OBSERVATIONS_SQL = `SELECT * FROM ${OBSERVATIONS_TABLE}
  WHERE patient_id = ? AND (status IS NULL OR status != 'entered_in_error')
  ORDER BY effective_at DESC`;

export interface PatientObservationsResult {
  observations: ObservationRow[];
  /** True until the first result arrives. */
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePatientObservations(patientId: string | null | undefined): PatientObservationsResult {
  const query = usePowerSyncQuery<Record<string, unknown>>(
    PATIENT_OBSERVATIONS_SQL,
    patientId ? [patientId] : [],
    { enabled: !!patientId },
  );

  const observations = useMemo(() => observationsFromSyncRows(query.data), [query.data]);

  return {
    observations,
    loading: !!patientId && query.data === undefined && !query.error,
    error: query.error ? query.error.message || "Couldn't read the vitals on this phone." : null,
    refresh: query.refetch,
  };
}
