// apps/mobile/src/utils/admin/existingUserActions.ts
//
// Admin → Existing Users → a person: the calls the web's Existing users makes for one person
// (sections/existing-users/ExistingDoctorsTriageEvacView*.ts), with the same bodies:
//
//   GET   /api/user/{id}                          the profile the edit form starts from
//   POST  /api/admin/POST/sign-out-phones         { userId, kind: 'phone' | 'web' | 'both' }
//   GET   /api/admin/GET/missions                 { missions: [{ id, name, country, ... }] }
//   POST  /api/admin/POST/assign-mission-members  { missionId, userIds: [id], action: 'add' }
//   GET   /api/admin/get-medical-license?userId=  { licenses: [...] }; 404 = none uploaded
//   GET   /api/calls/user/{id}?limit=&cursor=     { calls, nextCursor } (one person's calls)
//
// Every call needs a connection (none of this is synced). A refusal throws the server's own
// sentence; a demo's refusal throws DemoBlockedError, so failedActionAlert words it; no answer
// at all throws NO_CONNECTION_MESSAGE. A 401 asks AuthContext to check the session, as
// adminApi does.

import type { CallRecent } from '@firstline/shared/calls';
import { getApiUrl } from '../../config';
import { storageUtils } from '../storage';
import { DemoBlockedError, demoBlockedMessage } from '../demoBlocked';
import { NO_CONNECTION_MESSAGE, failureMessage, parseJsonBody } from '../apiFailure';
import { serverAnswerError } from '../logSafe';
import { sessionEvents } from '../../services/sessionEvents';
import { licensesFromAnswer, type AdminLicense } from './medicalLicenseAnswer';

/** Which of a person's sessions an admin ends: phones, browsers, or both (the web's words). */
export type SessionKindChoice = 'phone' | 'web' | 'both';

export const END_SESSIONS_CHOICES: readonly { kind: SessionKindChoice; label: string }[] = [
  { kind: 'phone', label: 'Sign out of all phones' },
  { kind: 'web', label: 'Sign out of all browsers' },
  { kind: 'both', label: 'Sign out everywhere' },
];

export const END_SESSIONS_DONE: Record<SessionKindChoice, { title: string; message: string }> = {
  phone: { title: 'Signed out of all phones', message: 'Their phones will ask them to sign in again.' },
  web: { title: 'Signed out of all browsers', message: 'Their browsers will ask them to sign in again.' },
  both: { title: 'Signed out everywhere', message: 'Their phones and browsers will ask them to sign in again.' },
};

/** The confirm's text, as the web's End sessions dialog says it. */
export function endSessionsMessage(name: string): string {
  const who = name.trim() || 'This user';
  return (
    `${who} will be signed out where you choose and asked to sign in again. A phone that is ` +
    'offline is signed out the next time it connects; what it has saved stays on the phone.'
  );
}

export interface AdminMissionChoice {
  id: string;
  name: string;
  country: string;
}

export interface CallPage {
  calls: CallRecent[];
  nextCursor: string | null;
}

export const CALL_PAGE_SIZE = 20;

interface RawAnswer {
  status: number;
  body: unknown;
}

async function send(endpoint: string, init: RequestInit = {}): Promise<RawAnswer> {
  const token = storageUtils.getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), { ...init, headers });
  } catch {
    throw new Error(NO_CONNECTION_MESSAGE);
  }
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    if (response.status === 401) sessionEvents.emitUnauthorized();
    const demo = demoBlockedMessage(response.status, text);
    if (demo) throw new DemoBlockedError(demo);
    // Other refusals go back to the caller: most say them (refuse), the licences read a 404.
    return { status: response.status, body: parseJsonBody(text) ?? text };
  }
  return { status: response.status, body: parseJsonBody(text) };
}

function refuse(answer: RawAnswer, fallback: string): never {
  throw serverAnswerError(failureMessage(answer.status, answer.body, fallback), answer.status);
}

async function ok(endpoint: string, init: RequestInit, fallback: string): Promise<unknown> {
  const answer = await send(endpoint, init);
  if (answer.status < 200 || answer.status >= 300) refuse(answer, fallback);
  return answer.body;
}

/** GET /api/user/{id}: the person's profile (the fields the edit form changes). */
export function fetchUserProfile(userId: string): Promise<unknown> {
  return ok(`/user/${encodeURIComponent(userId)}`, { method: 'GET' }, "Couldn't load this person");
}

/** POST sign-out-phones: ends the person's phone sessions, browser sessions or both. */
export async function endUserSessions(userId: string, kind: SessionKindChoice): Promise<void> {
  await ok(
    '/admin/POST/sign-out-phones',
    { method: 'POST', body: JSON.stringify({ userId, kind }) },
    'Could not sign this user out',
  );
}

/** The missions an admin can add someone to (GET /api/admin/GET/missions). */
export async function fetchMissionChoices(): Promise<AdminMissionChoice[]> {
  const body = await ok('/admin/GET/missions', { method: 'GET' }, "Couldn't load the missions");
  const list = (body as { missions?: unknown } | null)?.missions;
  if (!Array.isArray(list)) return [];
  return list
    .map((m) => (m ?? {}) as Record<string, unknown>)
    .filter((m) => typeof m.id === 'string' && m.id)
    .map((m) => ({
      id: m.id as string,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : 'Unnamed mission',
      country: typeof m.country === 'string' ? m.country.trim() : '',
    }));
}

/** POST assign-mission-members: adds the person to the mission (and its group chat). */
export async function assignUserToMission(userId: string, missionId: string): Promise<void> {
  await ok(
    '/admin/POST/assign-mission-members',
    { method: 'POST', body: JSON.stringify({ missionId, userIds: [userId], action: 'add' }) },
    'Failed to assign mission',
  );
}

/**
 * The person's licences with signed addresses; an empty list when none is uploaded (404).
 * The phone's one licence reader: Existing Users, New signups (useAdminMedicalLicence) and the
 * profile's own licence sheet (useProfileMedicalLicense) all read through it.
 */
export async function fetchUserLicenses(userId: string): Promise<AdminLicense[]> {
  const fallback = "Couldn't load the license";
  const answer = await send(`/admin/get-medical-license?userId=${encodeURIComponent(userId)}`, { method: 'GET' });
  if (answer.status === 404) return [];
  if (answer.status < 200 || answer.status >= 300) refuse(answer, fallback);
  return licensesFromAnswer(answer.body);
}

/** One page of the person's calls, newest first (GET /api/calls/user/{id}). */
export async function fetchUserCallPage(userId: string, cursor: string | null): Promise<CallPage> {
  const query = [`limit=${CALL_PAGE_SIZE}`];
  if (cursor) query.push(`cursor=${encodeURIComponent(cursor)}`);
  const body = await ok(
    `/calls/user/${encodeURIComponent(userId)}?${query.join('&')}`,
    { method: 'GET' },
    "Couldn't load the calls",
  );
  return parseCallPage(body);
}

export function parseCallPage(body: unknown): CallPage {
  const b = (body ?? {}) as { calls?: unknown; nextCursor?: unknown };
  const calls = Array.isArray(b.calls)
    ? (b.calls as CallRecent[]).filter((c) => !!c && typeof c.callId === 'string').map((c) => ({
        ...c,
        counterparties: Array.isArray(c.counterparties) ? c.counterparties : [],
      }))
    : [];
  return { calls, nextCursor: typeof b.nextCursor === 'string' && b.nextCursor ? b.nextCursor : null };
}
