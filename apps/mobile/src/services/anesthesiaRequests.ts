// apps/mobile/src/services/anesthesiaRequests.ts
// The phone's calls to the request routes (docs/features/anesthesia/round-2/contract.md,
// Routes): GET and POST /api/anesthesia/requests, GET and PATCH /api/anesthesia/requests/{id}.
// The same four calls the web makes (apps/web/components/patient-chart/anesthesia/
// anesthesiaApi.ts), signed with the phone's token.
//
// Every answer says what this person may do with each request (`about.moves`); the screens
// show their buttons from that. A refusal comes back as the server's own sentence, put together
// the way the web puts it together. Nothing here throws, and nothing is kept to send later:
// status 0 means the server was not reached, and the caller says so.
//
// `message` is what a screen draws. The server's sentence is passed on as it came and is never
// looked up. The three sentences this file writes itself, for lack of a server's, are written
// in the screen's language here, so a screen never has to tell the two apart.
import { t } from '@firstline/shared/i18n';
import type {
  AnesthesiaRequestInput,
  AnesthesiaRequestResponse,
  AnesthesiaRequestsResponse,
  RequestAction,
} from '@firstline/shared/anesthesia';
import { apiClient } from './api';
import { phoneAppHeaders } from './phoneApp';
import { sessionEvents } from './sessionEvents';
import { TokenStorage } from './TokenStorage';
import { demoBlockedMessage } from '../utils/demoBlocked';
import { said } from '../utils/anesthesia/reader';
import { REQUEST_NOT_SENT_NO_CONNECTION } from '../utils/anesthesia/requests';

export type RequestsAnswer<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      /** 0: the server was not reached. */
      status: number;
      /** The route's code for the refusal (`request_open`, `already_taken`, …), when it sent one. */
      code: string | null;
      /** The server's sentence as it came; ours only when there was no server to say one. */
      message: string;
    };

type ErrorBody = { error?: unknown; code?: unknown; details?: unknown } | null;

/** The sentence of a refusal, as the web reads it from the same body. */
export function refusalSentence(status: number, body: ErrorBody): string {
  const list = Array.isArray(body?.details) ? body.details.filter((d): d is string => typeof d === 'string') : [];
  const details = list.length > 0 ? ` ${list.join(' ')}` : '';
  const error = typeof body?.error === 'string' ? body.error : '';
  return error && error !== 'Invalid request' ? `${error}${details}` : details.trim() || t('The server answered {status}.', { status });
}

async function call<T>(path: string, write?: { method: 'POST' | 'PATCH'; body: unknown }): Promise<RequestsAnswer<T>> {
  const token = TokenStorage.getAuthToken();
  if (!token) return { ok: false, status: 401, code: null, message: t('Sign in again.') };
  let res: Response;
  try {
    res = await fetch(`${apiClient.getBaseUrl()}${path}`, {
      method: write?.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...phoneAppHeaders(), Authorization: `Bearer ${token}` },
      ...(write ? { body: JSON.stringify(write.body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, code: null, message: said(REQUEST_NOT_SENT_NO_CONNECTION) };
  }
  const body = (await res.json().catch(() => null)) as (T & ErrorBody) | null;
  if (res.ok && body) return { ok: true, data: body };
  // The session is asked about in one place (AuthContext); nothing is cleared here.
  if (res.status === 401) sessionEvents.emitUnauthorized();
  const demo = demoBlockedMessage(res.status, body);
  return {
    ok: false,
    status: res.status,
    code: typeof body?.code === 'string' ? body.code : null,
    message: demo ?? refusalSentence(res.status, body),
  };
}

const q = encodeURIComponent;

/** A patient's requests, and whether this person may ask now. */
export const fetchPatientRequests = (patientId: string) =>
  call<AnesthesiaRequestsResponse>(`/api/anesthesia/requests?patientId=${q(patientId)}`);

/** A mission's queue (`null`: the organization's own list). */
export const fetchMissionRequests = (missionId: string | null) =>
  call<AnesthesiaRequestsResponse>(`/api/anesthesia/requests?missionId=${q(missionId ?? 'org')}`);

/** One request with its history. */
export const fetchRequest = (id: string) => call<AnesthesiaRequestResponse>(`/api/anesthesia/requests/${q(id)}`);

/** One request with the people it can be given to, as the server names them. */
export const fetchRequestWithPeople = (id: string) => call<AnesthesiaRequestResponse>(`/api/anesthesia/requests/${q(id)}?people=1`);

export const askForAnesthesia = (body: AnesthesiaRequestInput) =>
  call<AnesthesiaRequestResponse>('/api/anesthesia/requests', { method: 'POST', body });

export const moveRequest = (id: string, action: RequestAction, toUserId?: string) =>
  call<AnesthesiaRequestResponse>(`/api/anesthesia/requests/${q(id)}`, {
    method: 'PATCH',
    body: toUserId ? { action, toUserId } : { action },
  });
