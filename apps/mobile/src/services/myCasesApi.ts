// apps/mobile/src/services/myCasesApi.ts
// The My cases routes the phone calls directly (contract: Routes). They are live actions that
// need the server's answer at once (start, publish, put me on, plan a case, confirm, calls);
// drafts go through the upload queue instead (powersync/draftUpload.ts). Nothing here throws:
// status 0 means no connection, and the caller tells the person.
import { apiClient } from './api';
import { TokenStorage } from './TokenStorage';
import { sessionEvents } from './sessionEvents';
import { rememberCaseListPhotos } from './facePhotos';
import { missionAnswerText } from '../utils/myCases/notOnMission';
import type {
  AssignmentRole,
  AssignmentWriteResponse,
  CallAnswerResponse,
  CallGap,
  CaseSettingsInput,
  CaseSettingsResponse,
  ClearingPlanInput,
  ClearingPlanResponse,
  DurationsResponse,
  StartTodayResponse,
  WaitingPatient,
  CallWriteResponse,
  CaseWriteResponse,
  DraftData,
  PlanCaseInput,
  PublishConflict,
  PublishResponse,
} from '@firstline/shared/my-cases';

export interface MyCasesAnswer<T> {
  ok: boolean;
  status: number;
  data?: T;
  /** The server's sentence, or a short one of ours. */
  error?: string;
}

export const NO_CONNECTION = 'No connection to the server.';

/** `path` is the whole route, written out at each call so the route scan (apiUrls.test) reads it. */
async function send<T>(path: string, body: unknown): Promise<MyCasesAnswer<T>> {
  const res = await apiClient.post<T>(path, body ?? {});
  if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, data: res.data };
  return {
    ok: false,
    status: res.status,
    // 404 Mission Not Found: the person isn't on this mission (said plainly, no retry).
    error: res.status === 0 ? NO_CONNECTION : missionAnswerText(res.status, res.error) || `The server refused it (${res.status}).`,
  };
}

/** Round 2 (Q26): start the patient's case of today, or make one and start it. */
export const startToday = (patientId: string) => send<StartTodayResponse>(`/api/my-cases/patients/${patientId}/start`, {});
/** Round 2 (Q41): the planned operation and minutes written when a patient is cleared. */
export async function saveClearingPlan(patientId: string, input: ClearingPlanInput): Promise<MyCasesAnswer<ClearingPlanResponse>> {
  const res = await apiClient.patch<ClearingPlanResponse>(`/api/my-cases/patients/${patientId}/clearing-plan`, input);
  if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, data: res.data };
  return { ok: false, status: res.status, error: res.status === 0 ? NO_CONNECTION : missionAnswerText(res.status, res.error) || `The server refused it (${res.status}).` };
}
/** Round 2 (Q35): an admin saves the scheduling assistant settings. */
export async function saveCaseSettings(input: CaseSettingsInput): Promise<MyCasesAnswer<CaseSettingsResponse>> {
  const res = await apiClient.put<CaseSettingsResponse>('/api/my-cases/settings', input);
  if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, data: res.data };
  return { ok: false, status: res.status, error: res.status === 0 ? NO_CONNECTION : res.error || `The server refused it (${res.status}).` };
}
/**
 * Round 2: what only the list route gives a planner (Q41, Q43): the Waiting pool with the
 * clearing plan and priority, dates of birth and weights of the patients on the list, and the
 * durations learned from finished cases. Null without a connection or rights.
 */
export interface PlannerFacts {
  waiting: WaitingPatient[];
  ages: Record<string, { dob: string | null; weightKg: number | null }>;
  durations: DurationsResponse | null;
}

export async function getPlannerFacts(missionId: string | null, from: string, to: string): Promise<PlannerFacts | null> {
  const mission = missionId ?? 'org';
  const list = await apiClient.get<{ waiting?: WaitingPatient[]; cases?: Array<{ patient?: { id?: string; dob?: string | null; weightKg?: number | null } }> }>(
    `/api/my-cases/cases?missionId=${encodeURIComponent(mission)}&from=${from}&to=${to}`,
  );
  if (list.status < 200 || list.status >= 300) return null;
  rememberCaseListPhotos(list.data);
  const ages: PlannerFacts['ages'] = {};
  for (const w of list.data?.waiting ?? []) ages[w.id] = { dob: w.dob ?? null, weightKg: w.weightKg ?? null };
  for (const c of list.data?.cases ?? []) if (c.patient?.id) ages[c.patient.id] = { dob: c.patient.dob ?? null, weightKg: c.patient.weightKg ?? null };
  const d = await apiClient.get<DurationsResponse>(`/api/my-cases/durations?missionId=${encodeURIComponent(mission)}`);
  return { waiting: list.data?.waiting ?? [], ages, durations: d.status >= 200 && d.status < 300 ? d.data ?? null : null };
}

export const startCase = (caseId: string) => send<CaseWriteResponse>(`/api/my-cases/cases/${caseId}/start`, {});
export const confirmCase = (caseId: string) => send<CaseWriteResponse>(`/api/my-cases/cases/${caseId}/confirm`, {});
export const planCase = (input: PlanCaseInput) => send<CaseWriteResponse>('/api/my-cases/cases', input);
export const putMeOn = (caseId: string, role: AssignmentRole) =>
  send<AssignmentWriteResponse>(`/api/my-cases/cases/${caseId}/assignments`, { role });
export const removeAssignment = (assignmentId: string) =>
  send<AssignmentWriteResponse>(`/api/my-cases/assignments/${assignmentId}/remove`, {});
export const sendCall = (caseId: string, gap: CallGap) => send<CallWriteResponse>(`/api/my-cases/cases/${caseId}/calls`, { gap });
export const answerCall = (callId: string) => send<CallAnswerResponse>(`/api/my-cases/calls/${callId}/answer`, {});

export type PublishAnswer =
  | { kind: 'published'; data: PublishResponse }
  | { kind: 'conflict'; conflicts: PublishConflict[]; message: string }
  | { kind: 'failed'; status: number; message: string; code?: string };

/**
 * Publish one or more days. The phone sends its drafts with the publish, so a draft made
 * offline goes up and is published in one step (contract: POST /publish with `drafts`). Uses
 * fetch itself: a refused publish carries the list of conflicts in its body.
 */
export async function publishDays(input: {
  missionId: string | null;
  days: string[];
  drafts: Record<string, DraftData>;
  override?: string[];
  sendToChat?: boolean;
}): Promise<PublishAnswer> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { kind: 'failed', status: 401, message: 'Sign in again to publish.' };
  let res: Response;
  try {
    res = await fetch(`${apiClient.getBaseUrl()}/api/my-cases/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        missionId: input.missionId,
        days: input.days,
        drafts: input.drafts,
        override: input.override ?? [],
        sendToChat: input.sendToChat === true,
      }),
    });
  } catch {
    return { kind: 'failed', status: 0, message: `${NO_CONNECTION} The draft stays on this phone.` };
  }
  const body = (await res.json().catch(() => null)) as
    | (PublishResponse & { error?: string; code?: string; conflicts?: PublishConflict[] })
    | null;
  if (res.ok && body) return { kind: 'published', data: body };
  if (res.status === 401) sessionEvents.emitUnauthorized();
  if (res.status === 409 && body?.code === 'publish_conflict' && Array.isArray(body.conflicts)) {
    return { kind: 'conflict', conflicts: body.conflicts, message: body.error || 'Changes were published meanwhile.' };
  }
  // 409 two_roles (S2d): the drafts name one person in two roles of a room's team; the server's
  // sentence names them. Kept as the message; `code` lets the screen title it.
  return {
    kind: 'failed',
    status: res.status,
    message: missionAnswerText(res.status, body?.error) || `The server refused it (${res.status}).`,
    ...(body?.code ? { code: body.code } : {}),
  };
}
