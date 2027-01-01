// apps/mobile/src/hooks/useAnesthesiaAssessments.ts
// The reads behind the phone's assessment screen: the patient's assessments from the phone's
// own tables (they work without a connection and follow what sync delivers), and the two marks
// before surgery, which are the server's answer and need a connection.
//
// Callers mount these only while the anesthesia record is on; each also takes `enabled`, so
// nothing here runs a query or a request with it off.
import { useEffect, useMemo, useState } from 'react';
import type { PatientClearanceResponse } from '@firstline/shared/anesthesia';
import { usePowerSyncQuery, useSyncConnection } from './powersync';
import { getClearance } from '../services/anesthesiaClearance';
import {
  PATIENT_UNSENT_ASSESSMENTS_SQL,
  assessmentsSignature,
  marksToShow,
  patientAssessments,
  type MarksToShow,
  type PhoneAssessmentRow,
} from '../utils/anesthesia/assessment';
import { PATIENT_ASSESSMENTS_SQL } from '../utils/anesthesia/readOnly';
import type { Row } from '../utils/anesthesia/rows';
import { unsentFromRows, unsentRowIds, type UnsentChange } from '../utils/anesthesia/unsent';

export interface PatientAssessmentsRead {
  /** True until the table has been read once: nobody can tell a first assessment from a correction yet. */
  loading: boolean;
  /** Oldest first, struck ones included, with the ones the server refused. */
  rows: PhoneAssessmentRow[];
  /** Assessment id → the refusal the phone keeps for it. */
  held: Map<string, UnsentChange>;
}

export function usePatientAssessments(patientId: string | null | undefined, enabled = true): PatientAssessmentsRead {
  const on = enabled && !!patientId;
  const params = patientId ? [patientId] : [];
  const synced = usePowerSyncQuery<Row>(PATIENT_ASSESSMENTS_SQL, params, { enabled: on });
  const refused = usePowerSyncQuery<Row>(PATIENT_UNSENT_ASSESSMENTS_SQL, params, { enabled: on });
  return useMemo(() => {
    if (!on) return { loading: false, rows: [], held: new Map() };
    const unsent = unsentFromRows(refused.data);
    return {
      loading: synced.data === undefined && !synced.error,
      rows: patientAssessments(synced.data, unsent),
      held: unsentRowIds(unsent),
    };
  }, [on, synced.data, synced.error, refused.data]);
}

/**
 * The two marks of one patient, read from the server each time the screen is opened
 * (`visit`), an assessment of the patient changes, or the connection comes back. The answer is
 * dropped before each read, so an old one is never shown as the current one.
 */
export function useClearanceMarks(
  patientId: string | null | undefined,
  assessments: PatientAssessmentsRead,
  options: { enabled?: boolean; visit?: number } = {},
): MarksToShow {
  const { enabled = true, visit = 0 } = options;
  const { isConnected } = useSyncConnection();
  const signature = assessmentsSignature(assessments.rows);
  // One the server refused is not on its way: it does not hold the marks back. Its card says so.
  const unsentAssessment = assessments.rows.some((r) => !r.onServer && !assessments.held.has(r.id));
  const ready = enabled && !!patientId && !assessments.loading;
  // What an answer was read for. An answer read for anything else is not shown, not even for
  // the one frame before the next read starts.
  const key = `${patientId ?? ''}|${signature}|${visit}|${isConnected ? 1 : 0}`;
  const [read, setRead] = useState<{ key: string; answer: PatientClearanceResponse | null }>({ key: '', answer: null });

  useEffect(() => {
    if (!ready || !patientId || !isConnected || unsentAssessment) {
      // Nothing is asked now, so an answer in hand can only grow old: it goes.
      setRead((r) => (r.key === '' ? r : { key: '', answer: null }));
      return undefined;
    }
    let cancelled = false;
    void getClearance(patientId).then((answer) => {
      if (!cancelled) setRead({ key, answer });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, patientId, isConnected, unsentAssessment, key]);

  return useMemo(() => {
    const current = ready && read.key === key;
    return marksToShow({
      answer: current ? read.answer : null,
      failed: current && read.answer === null,
      connected: isConnected,
      unsentAssessment,
    });
  }, [ready, read, key, isConnected, unsentAssessment]);
}
