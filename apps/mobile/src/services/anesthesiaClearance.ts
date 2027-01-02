// apps/mobile/src/services/anesthesiaClearance.ts
// The one request behind the two marks before surgery on the phone. The server reads the
// patient's status, the triage mark and the newest assessment and answers both marks; the
// phone holds no copy of that rule.
//
// The read: nothing here throws. Without a connection, with a refusal or with an answer that is
// not the route's shape the caller gets null, and shows no mark.
//
// The write (POST { patientId, cleared }): triage gives its mark by hand or takes it back, the
// same call the web makes. The server decides who may and when; its refusal comes back as its
// own sentence, as it came. Nothing is kept to send later: status 0 means the server was not
// reached, and the caller says so. After a save the caller reads the marks again.
import type { PatientClearanceResponse } from '@firstline/shared/anesthesia';
import { apiClient } from './api';
import { refusalSentence } from './anesthesiaRequests';
import { phoneAppHeaders } from './phoneApp';
import { sessionEvents } from './sessionEvents';
import { TokenStorage } from './TokenStorage';
import { TRIAGE_MARK_NOT_SAVED, TRIAGE_MARK_NO_CONNECTION, isClearanceAnswer } from '../utils/anesthesia/assessment';
import { said } from '../utils/anesthesia/reader';
import { demoBlockedMessage } from '../utils/demoBlocked';

export type TriageMarkAnswer =
  | { ok: true }
  | {
      ok: false;
      /** 0: the server was not reached. */
      status: number;
      /** The server's sentence as it came; the phone's own only when there was no server to say one. */
      message: string;
    };

type ErrorBody = { error?: unknown; code?: unknown; details?: unknown } | null;

export async function saveTriageMark(patientId: string, cleared: boolean): Promise<TriageMarkAnswer> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { ok: false, status: 401, message: said(TRIAGE_MARK_NOT_SAVED) };
  let res: Response;
  try {
    res = await fetch(`${apiClient.getBaseUrl()}/api/anesthesia/clearance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...phoneAppHeaders(), Authorization: `Bearer ${token}` },
      body: JSON.stringify({ patientId, cleared }),
    });
  } catch {
    return { ok: false, status: 0, message: said(TRIAGE_MARK_NO_CONNECTION) };
  }
  const body = (await res.json().catch(() => null)) as ErrorBody;
  if (res.ok && isClearanceAnswer(body)) return { ok: true };
  // The session is asked about in one place (AuthContext); nothing is cleared here.
  if (res.status === 401) sessionEvents.emitUnauthorized();
  const own = typeof body?.error === 'string' || Array.isArray(body?.details) ? null : said(TRIAGE_MARK_NOT_SAVED);
  return { ok: false, status: res.status, message: demoBlockedMessage(res.status, body) ?? own ?? refusalSentence(res.status, body) };
}

export async function getClearance(patientId: string): Promise<PatientClearanceResponse | null> {
  try {
    const res = await apiClient.get<PatientClearanceResponse>(`/api/anesthesia/clearance?patientId=${encodeURIComponent(patientId)}`);
    return res.status >= 200 && res.status < 300 && isClearanceAnswer(res.data) ? res.data : null;
  } catch {
    return null;
  }
}
