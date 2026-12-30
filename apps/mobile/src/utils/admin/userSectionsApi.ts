// apps/mobile/src/utils/admin/userSectionsApi.ts
//
// The calls the phone admin's user sections make beyond adminApi (admin parity M1b,
// docs/features/admin-parity/README.md): the staff bot link of waiting accounts, medical
// licences, admin-created accounts still pending and their follow-up email, the people
// search by name or email, clearing a sign-in lock, and the all-users edit and call logs.
//
// Every call answers a result instead of throwing, so a screen can show the server's own
// sentence (or the no-connection line) and still render: `{ ok: true, data }` or
// `{ ok: false, status, message }`. Status 0 = no answer. A 401 also tells AuthContext to
// check the session, as adminApi does.

import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl } from '../../config';
import { failureMessage, NO_CONNECTION_MESSAGE } from '../apiFailure';
import { sessionEvents } from '../../services/sessionEvents';
import type {
  AdminCallLogResponse,
  AllUsersLogResponse,
  CallLogStatusFilter,
  FoundPerson,
  MedicalLicenceResponse,
  PendingAdminCreatedResponse,
  SignupTelegram,
} from '../../types/admin';

export type AdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

/** One request to the web API with the signed-in admin's token. */
export async function adminRequest<T>(
  endpoint: string,
  init: { method?: 'GET' | 'POST'; body?: unknown } = {},
  fallback = 'Request failed',
): Promise<AdminResult<T>> {
  const token = TokenStorage.getAuthToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, message: NO_CONNECTION_MESSAGE };
  }
  if (!response.ok) {
    if (response.status === 401) sessionEvents.emitUnauthorized();
    const text = await response.text().catch(() => '');
    return { ok: false, status: response.status, message: failureMessage(response.status, text, fallback) };
  }
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, status: response.status, message: "The server gave an answer the app doesn't understand." };
  }
}

const q = encodeURIComponent;

// ── New signups ──

interface NewUsersTelegramRow extends Partial<SignupTelegram> {
  id: string;
}

/**
 * The staff bot link of the waiting accounts, by user id. Staff bot links don't sync, so the
 * list (read from the phone's own rows) asks the server for this when online.
 */
export async function fetchSignupTelegram(
  limit = 100,
): Promise<AdminResult<Record<string, SignupTelegram>>> {
  const result = await adminRequest<{ users?: NewUsersTelegramRow[] }>(
    `/admin/GET/new-users?page=1&limit=${limit}`,
    {},
    "Couldn't load the Telegram links",
  );
  if (!result.ok) return result;
  const byId: Record<string, SignupTelegram> = {};
  for (const row of result.data.users ?? []) {
    if (!row || typeof row.id !== 'string') continue;
    byId[row.id] = {
      telegramLinked: row.telegramLinked ?? null,
      telegramUsername: row.telegramUsername ?? null,
      telegramFirstName: row.telegramFirstName ?? null,
    };
  }
  return { ok: true, data: byId };
}

/** A person's medical licences with signed addresses. 404 = none uploaded (or no such person). */
export function fetchMedicalLicences(userId: string): Promise<AdminResult<MedicalLicenceResponse>> {
  return adminRequest(`/admin/get-medical-license?userId=${q(userId)}`, {}, "Couldn't load the licence");
}

// ── Create user ──

/** Admin-created accounts that have not confirmed yet, with the follow-ups already sent. */
export function fetchPendingAdminCreated(): Promise<AdminResult<PendingAdminCreatedResponse>> {
  return adminRequest('/admin-signup/pending-users', {}, "Couldn't load the pending accounts");
}

/** A new setup email (new link and code, 24 hours) to an admin-created account. */
export function sendFollowUpEmail(userId: string): Promise<AdminResult<{ success: boolean; message?: string }>> {
  return adminRequest(
    '/admin-signup/send-follow-up',
    { method: 'POST', body: { userId } },
    "Couldn't send the follow-up email",
  );
}

// ── Admin management ──

/** Approved people whose name or email holds `query` (at most 10). */
export async function searchPeople(query: string): Promise<AdminResult<FoundPerson[]>> {
  const result = await adminRequest<{ users?: FoundPerson[] }>(
    `/admin/GET/search-users?query=${q(query.trim())}`,
    {},
    "Couldn't search",
  );
  if (!result.ok) return result;
  return { ok: true, data: Array.isArray(result.data.users) ? result.data.users : [] };
}

// ── Password & 2FA reset ──

/** Clear a person's wrong sign-in tries (a wait or a lock). */
export function clearSignInLimit(userId: string): Promise<AdminResult<{ success?: boolean }>> {
  return adminRequest(
    '/admin/POST/clear-sign-in-limit',
    { method: 'POST', body: { userId } },
    "Couldn't clear the sign-in lock",
  );
}

// ── User logs ──

export const LOG_PAGE_SIZE = 25;

/** One page of every person's profile log, newest first. */
export function fetchAllUsersLog(
  page: number,
  limit = LOG_PAGE_SIZE,
): Promise<AdminResult<AllUsersLogResponse>> {
  return adminRequest(`/user-profile-logs?page=${page}&limit=${limit}`, {}, "Couldn't load the edit log");
}

/** One page of every staff call, newest first. */
export function fetchCallLog(
  page: number,
  status: CallLogStatusFilter = 'all',
  limit = LOG_PAGE_SIZE,
): Promise<AdminResult<AdminCallLogResponse>> {
  const statusPart = status === 'all' ? '' : `&status=${q(status)}`;
  return adminRequest(
    `/admin/GET/call-logs?page=${page}&limit=${limit}${statusPart}`,
    {},
    "Couldn't load the call log",
  );
}
