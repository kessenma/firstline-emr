// apps/mobile/src/services/anesthesiaClearance.ts
// The one request behind the two marks before surgery on the phone. The server reads the
// patient's status, the triage mark and the newest assessment and answers both marks; the
// phone holds no copy of that rule.
//
// A read. Nothing here throws: without a connection, with a refusal or with an answer that is
// not the route's shape the caller gets null, and shows no mark.
import type { PatientClearanceResponse } from '@firstline/shared/anesthesia';
import { apiClient } from './api';
import { isClearanceAnswer } from '../utils/anesthesia/assessment';

export async function getClearance(patientId: string): Promise<PatientClearanceResponse | null> {
  try {
    const res = await apiClient.get<PatientClearanceResponse>(`/api/anesthesia/clearance?patientId=${encodeURIComponent(patientId)}`);
    return res.status >= 200 && res.status < 300 && isClearanceAnswer(res.data) ? res.data : null;
  } catch {
    return null;
  }
}
