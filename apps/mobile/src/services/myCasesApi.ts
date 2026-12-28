// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/services/myCasesApi.ts
// The My cases routes the phone calls directly (contract: Routes). They are live actions that
// need the server's answer at once (start, publish, put me on, plan a case, confirm, calls);
// drafts go through the upload queue instead (powersync/draftUpload.ts). Nothing here throws:
// status 0 means no connection, and the caller tells the person.
import { apiClient } from './api';
import { TokenStorage } from './TokenStorage';
import { sessionEvents } from './sessionEvents';
import type {
  AssignmentRole,
  AssignmentWriteResponse,
  CallAnswerResponse,
  CallGap,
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
    error: res.status === 0 ? NO_CONNECTION : res.error || `The server refused it (${res.status}).`,
  };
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
  | { kind: 'failed'; status: number; message: string };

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
  return { kind: 'failed', status: res.status, message: body?.error || `The server refused it (${res.status}).` };
}
