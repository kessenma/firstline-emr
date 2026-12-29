// apps/mobile/src/hooks/useAnesthesiaReadOnly.ts
// The reads behind the phone's read-only pieces of the anesthesia record (the key facts on an
// open case, "Given in theatre" in the chart's Medications). Each watches the phone's own
// tables, so it works without a connection and follows what sync delivers. The SQL, the mappers
// and the words are in utils/anesthesia/readOnly.ts.
//
// Callers mount these only while the beta feature is on; each also takes `enabled`, so nothing
// here runs a query with the feature off.
import { useMemo } from 'react';
import type { TheatreCaseDoses } from '@firstline/shared/anesthesia';
import { usePowerSyncQuery } from './powersync';
import {
  PATIENT_ASSESSMENTS_SQL,
  PATIENT_DOSES_SQL,
  assessmentsFromRows,
  givenInTheatreOnPhone,
  keyFactsOfCase,
} from '../utils/anesthesia/readOnly';
import { PATIENT_CASES_SQL, casesFromRows, dosesFromRows, type Row } from '../utils/anesthesia/rows';

/**
 * The key facts line of an open case; null until the assessments have been read once (the line
 * is then not drawn, rather than "No assessment" flashing before the answer).
 */
export function useKeyFactsLine(caseId: string | null | undefined, patientId: string | null | undefined, enabled = true): string | null {
  const on = enabled && !!caseId && !!patientId;
  const query = usePowerSyncQuery<Row>(PATIENT_ASSESSMENTS_SQL, patientId ? [patientId] : [], { enabled: on });
  return useMemo(() => {
    if (!on || !caseId || query.data === undefined) return null;
    return keyFactsOfCase(caseId, assessmentsFromRows(query.data)).line;
  }, [on, caseId, query.data]);
}

export interface GivenInTheatreRead {
  /** True until both tables have been read once. */
  loading: boolean;
  groups: TheatreCaseDoses[];
}

/** What was given in theatre, from this patient's cases and doses on this phone. */
export function useGivenInTheatre(patientId: string | null | undefined, enabled = true): GivenInTheatreRead {
  const on = enabled && !!patientId;
  const params = patientId ? [patientId] : [];
  const cases = usePowerSyncQuery<Row>(PATIENT_CASES_SQL, params, { enabled: on });
  const doses = usePowerSyncQuery<Row>(PATIENT_DOSES_SQL, params, { enabled: on });
  const groups = useMemo(
    () => (on ? givenInTheatreOnPhone(casesFromRows(cases.data), dosesFromRows(doses.data)) : []),
    [on, cases.data, doses.data],
  );
  return {
    loading: on && (cases.data === undefined || doses.data === undefined) && !cases.error && !doses.error,
    groups,
  };
}
