// apps/mobile/src/hooks/usePatientListItems.ts
// One patient's clinical list rows (problems, surgeries, family history, allergies, medicines)
// read from the local PowerSync table, so the chart shows them offline. The query watches the
// table: local writes and synced changes both re-render the chart.
import { useMemo } from 'react';
import type { ListItemRow } from '@firstline/shared/clinical';
import { usePowerSyncQuery } from './powersync';
import {
  LIST_ITEMS_TABLE,
  itemsFromSyncRows,
} from '../components/patient-chart/clinical-lists/clinicalListsLogic';

// Removed rows normally leave the phone through the sync rule; a removal made here stays in
// the local table until the upload is confirmed, so it is filtered out here as well.
export const PATIENT_LIST_ITEMS_SQL = `SELECT * FROM ${LIST_ITEMS_TABLE}
  WHERE patient_id = ? AND (status IS NULL OR status != 'entered_in_error')
  ORDER BY created_at ASC`;

export interface PatientListItemsResult {
  items: ListItemRow[];
  /** True until the first result arrives. */
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePatientListItems(patientId: string | null | undefined): PatientListItemsResult {
  const query = usePowerSyncQuery<Record<string, unknown>>(
    PATIENT_LIST_ITEMS_SQL,
    patientId ? [patientId] : [],
    { enabled: !!patientId },
  );

  const items = useMemo(() => itemsFromSyncRows(query.data), [query.data]);

  return {
    items,
    loading: !!patientId && query.data === undefined && !query.error,
    error: query.error ? query.error.message || "Couldn't read the lists on this phone." : null,
    refresh: query.refetch,
  };
}
