// apps/mobile/src/hooks/useAnesthesiaCase.ts
// Reads for the anesthesia prototype: one case with everything charted on it, the list of this
// phone's cases, and the facts the header takes from the patient's chart. Every query watches
// its local table, so an entry shows the moment it is saved. The SQL lives in
// utils/anesthesia (rows.ts, chartFacts.ts).
import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { usePatientListItems } from './usePatientListItems';
import {
  PATIENT_FACTS_SQL,
  WEIGHT_READINGS_SQL,
  allergyLine,
  chartWeight,
  patientInitials,
  type ChartWeight,
} from '../utils/anesthesia/chartFacts';
import {
  ALL_CASES_SQL,
  CASE_SQL,
  PATIENT_CASE_COUNT_SQL,
  STAFF_SQL,
  caseFromRow,
  casesFromRows,
  checklistsFromRows,
  dosesFromRows,
  entriesSql,
  eventsFromRows,
  fluidsFromRows,
  readingsFromRows,
  staffFromRows,
} from '../utils/anesthesia/rows';
import type { AnesCase, CaseRecord, CaseStaff } from '@firstline/shared/anesthesia';

type Row = Record<string, unknown>;

const EVENTS_SQL = entriesSql('events');
const DOSES_SQL = entriesSql('doses');
const FLUIDS_SQL = entriesSql('fluids');
const READINGS_SQL = entriesSql('readings');
const CHECKLISTS_SQL = entriesSql('checklists');

export interface AnesthesiaCaseData {
  anesCase: AnesCase | null;
  staff: CaseStaff[];
  record: CaseRecord;
  /** True until the case row has been read once. */
  loading: boolean;
}

export function useAnesthesiaCase(caseId: string | null | undefined): AnesthesiaCaseData {
  const params = caseId ? [caseId] : [];
  const enabled = { enabled: !!caseId };
  const caseQuery = usePowerSyncQuery<Row>(CASE_SQL, params, enabled);
  const staffQuery = usePowerSyncQuery<Row>(STAFF_SQL, params, enabled);
  const events = usePowerSyncQuery<Row>(EVENTS_SQL, params, enabled);
  const doses = usePowerSyncQuery<Row>(DOSES_SQL, params, enabled);
  const fluids = usePowerSyncQuery<Row>(FLUIDS_SQL, params, enabled);
  const readings = usePowerSyncQuery<Row>(READINGS_SQL, params, enabled);
  const checklists = usePowerSyncQuery<Row>(CHECKLISTS_SQL, params, enabled);

  const anesCase = useMemo(() => caseFromRow(caseQuery.data?.[0]), [caseQuery.data]);
  const staff = useMemo(() => staffFromRows(staffQuery.data), [staffQuery.data]);
  const record = useMemo<CaseRecord>(
    () => ({
      events: eventsFromRows(events.data),
      doses: dosesFromRows(doses.data),
      fluids: fluidsFromRows(fluids.data),
      readings: readingsFromRows(readings.data),
      checklists: checklistsFromRows(checklists.data),
    }),
    [events.data, doses.data, fluids.data, readings.data, checklists.data],
  );

  return { anesCase, staff, record, loading: !!caseId && caseQuery.data === undefined && !caseQuery.error };
}

/** Every case on this phone, newest first. Runs only while `enabled`. */
export function useAnesthesiaCases(enabled = true): { cases: AnesCase[]; loading: boolean } {
  const query = usePowerSyncQuery<Row>(ALL_CASES_SQL, [], { enabled });
  const cases = useMemo(() => casesFromRows(query.data), [query.data]);
  return { cases, loading: enabled && query.data === undefined && !query.error };
}

/** How many cases this phone holds for one patient. Runs only while `enabled`. */
export function usePatientCaseCount(patientId: string | null | undefined, enabled: boolean): number {
  const query = usePowerSyncQuery<{ n: number }>(PATIENT_CASE_COUNT_SQL, patientId ? [patientId] : [], {
    enabled: enabled && !!patientId,
  });
  return Number(query.data?.[0]?.n ?? 0) || 0;
}

export interface ChartFacts {
  initials: string;
  weight: ChartWeight | null;
  allergies: string;
}

/** Initials, weight and allergies, read from the patient's chart each time (never copied). */
export function useChartFacts(patientId: string | null | undefined): ChartFacts {
  const params = patientId ? [patientId] : [];
  const enabled = { enabled: !!patientId };
  const patient = usePowerSyncQuery<Row>(PATIENT_FACTS_SQL, params, enabled);
  const weights = usePowerSyncQuery<Row>(WEIGHT_READINGS_SQL, params, enabled);
  const lists = usePatientListItems(patientId);

  return useMemo(() => {
    const row = patient.data?.[0] ?? null;
    return {
      initials: patientInitials(row?.first_name, row?.last_name),
      weight: chartWeight(row, weights.data),
      allergies: allergyLine(lists.items),
    };
  }, [patient.data, weights.data, lists.items]);
}

export interface StaffDirectoryEntry {
  userId: string;
  name: string;
  accountType: string;
}

const STAFF_DIRECTORY_SQL =
  "SELECT id, first_name, last_name, account_type FROM users WHERE authorized = 1 ORDER BY last_name, first_name";

/** The staff directory on this phone (the synced users table), for picking who is on a case. */
export function useStaffDirectory(enabled = true): StaffDirectoryEntry[] {
  const query = usePowerSyncQuery<Row>(STAFF_DIRECTORY_SQL, [], { enabled });
  return useMemo(() => {
    const out: StaffDirectoryEntry[] = [];
    for (const row of query.data ?? []) {
      const name = `${typeof row.first_name === 'string' ? row.first_name : ''} ${typeof row.last_name === 'string' ? row.last_name : ''}`.trim();
      if (typeof row.id === 'string' && name) {
        out.push({ userId: row.id, name, accountType: typeof row.account_type === 'string' ? row.account_type : '' });
      }
    }
    return out;
  }, [query.data]);
}
