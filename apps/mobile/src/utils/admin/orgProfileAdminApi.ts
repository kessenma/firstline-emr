// apps/mobile/src/utils/admin/orgProfileAdminApi.ts
//
// The calls behind the phone's Organization Profile admin section (admin parity M6c), the same
// routes and bodies as the web's section:
//
//   GET  /api/admin/GET/org-profile                       → { profile, documentsWithOldDetails, ... }
//   POST /api/admin/POST/org-profile   { fields sent }    → { ok, documentsWithOldDetails }
//                                                           400 { message, errors: { field: … } }
//   POST /api/admin/POST/legal-documents { action: 'republish' } → { count }
//   GET  /api/admin/GET/month-names                       → { settings }
//   POST /api/admin/POST/month-names   { form: { part } } → { settings }
//
// Every call answers a result instead of throwing: the server's sentence (a demo's "not
// allowed" included), or the no-connection line when there was no answer (plan D6). A refused
// save also carries the route's field errors, shown under each field as on the web.

import {
  monthNameSettingsOr,
  type MonthNameSettings,
  type MonthNamesPatch,
} from '@firstline/shared/patient-utils';
import { getApiUrl } from '../../config';
import { TokenStorage } from '../../services/TokenStorage';
import { sessionEvents } from '../../services/sessionEvents';
import { failureMessage, NO_CONNECTION_MESSAGE, parseJsonBody } from '../apiFailure';
import { fieldErrorsOf, readOrgProfileAnswer, type OrgProfileAnswer } from './orgProfileAdmin';

export type OrgAdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; fieldErrors: Record<string, string> };

async function call<T>(
  endpoint: string,
  init: { method?: 'GET' | 'POST'; body?: unknown },
  fallback: string,
  read: (body: unknown) => T,
): Promise<OrgAdminResult<T>> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = TokenStorage.getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, message: NO_CONNECTION_MESSAGE, fieldErrors: {} };
  }
  const text = await response.text().catch(() => '');
  const body = parseJsonBody(text);
  if (!response.ok) {
    // 401: AuthContext asks the server whether the session is over (as adminApi does).
    if (response.status === 401) sessionEvents.emitUnauthorized();
    return {
      ok: false,
      status: response.status,
      message: failureMessage(response.status, body ?? text, fallback),
      fieldErrors: fieldErrorsOf(body),
    };
  }
  if (body === null) {
    return { ok: false, status: response.status, message: `${fallback} (unexpected answer)`, fieldErrors: {} };
  }
  return { ok: true, data: read(body) };
}

export function loadOrgProfile(): Promise<OrgAdminResult<OrgProfileAnswer>> {
  return call('/admin/GET/org-profile', {}, "Couldn't load the organization profile", readOrgProfileAnswer);
}

/**
 * Saves the fields sent, nothing else (the route changes only those). Answers how many
 * published documents now carry old details.
 */
export function saveOrgProfile(
  patch: Record<string, unknown>,
): Promise<OrgAdminResult<{ documentsWithOldDetails: number }>> {
  return call('/admin/POST/org-profile', { method: 'POST', body: patch }, 'Not saved', body => {
    const n = (body as { documentsWithOldDetails?: unknown }).documentsWithOldDetails;
    return { documentsWithOldDetails: typeof n === 'number' && n > 0 ? Math.floor(n) : 0 };
  });
}

/** Publishes again every legal document whose organization details changed. */
export function republishLegalDocuments(): Promise<OrgAdminResult<{ count: number }>> {
  return call(
    '/admin/POST/legal-documents',
    { method: 'POST', body: { action: 'republish' } },
    'Not published',
    body => {
      const n = (body as { count?: unknown }).count;
      return { count: typeof n === 'number' && n > 0 ? Math.floor(n) : 0 };
    },
  );
}

const readMonthNames = (body: unknown): MonthNameSettings =>
  monthNameSettingsOr((body as { settings?: unknown }).settings);

export function loadMonthNames(): Promise<OrgAdminResult<MonthNameSettings>> {
  return call('/admin/GET/month-names', {}, "Couldn't load the month names", readMonthNames);
}

export function saveMonthNames(patch: MonthNamesPatch): Promise<OrgAdminResult<MonthNameSettings>> {
  return call('/admin/POST/month-names', { method: 'POST', body: patch }, 'Not changed', readMonthNames);
}
