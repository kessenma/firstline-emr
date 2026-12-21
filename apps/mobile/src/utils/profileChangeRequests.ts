// apps/mobile/src/utils/profileChangeRequests.ts
// Account type and specialty changes from the Profile screen (edge audit Phase 6).
//
// Only an admin changes these directly (PATCH /api/user/{id}); everyone else sends a request
// (POST /api/profile-update-requests) that an admin approves or declines on the web or in the
// phone's admin area. One open request per field: a new one replaces the open one's value.
// The server's rules and lists are in @firstline/shared/user.

import {
  ADMIN_APPROVAL_REQUIRED,
  ADMIN_GATED_PROFILE_FIELDS,
  MAX_DOCTOR_SPECIALTIES,
  PROFILE_UPDATE_REQUESTS_PATH,
  describeGatedValue,
  pendingRequestFor,
  sameGatedValue,
  type AdminGatedProfileField,
  type ProfileRequestSummary,
} from '@firstline/shared/user';

export type PendingRequests = Partial<Record<AdminGatedProfileField, ProfileRequestSummary>>;

export interface RequestDeps {
  fetchImpl?: typeof fetch;
}

const NO_CONNECTION = 'No connection to the server. Try again when you are online.';
const SESSION_ENDED = 'Your session has ended. Sign in again, then try once more.';

function url(apiBase: string, query = ''): string {
  return `${apiBase.replace(/\/+$/, '')}${PROFILE_UPDATE_REQUESTS_PATH}${query}`;
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The signed-in person's open requests, one per field. `null` when they can't be read (no
 * connection, or a server without Bearer support on this route): the screen then shows no
 * pending state rather than a wrong one.
 */
export async function fetchPendingRequests(
  apiBase: string,
  authToken: string,
  deps: RequestDeps = {},
): Promise<PendingRequests | null> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url(apiBase, '?status=pending'), {
      headers: { Authorization: `Bearer ${authToken}` },
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const body = await readJson(res);
  const rows: ProfileRequestSummary[] = Array.isArray(body?.requests) ? body.requests : [];
  const pending: PendingRequests = {};
  for (const field of ADMIN_GATED_PROFILE_FIELDS) {
    const open = pendingRequestFor(rows, field);
    if (open) pending[field] = open;
  }
  return pending;
}

export type SendRequestResult =
  | { ok: true; message: string; request: ProfileRequestSummary | null; replaced: boolean }
  | { ok: false; message: string };

/** Ask an admin to change `field` to `value`. */
export async function sendChangeRequest(
  apiBase: string,
  authToken: string,
  field: AdminGatedProfileField,
  value: string | string[],
  deps: RequestDeps = {},
): Promise<SendRequestResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url(apiBase), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ fieldName: field, requestedValue: value }),
    });
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
  const body = await readJson(res);
  if (res.status === 401) return { ok: false, message: SESSION_ENDED };
  if (res.status === 403) {
    return { ok: false, message: body?.error || 'This server does not take change requests here.' };
  }
  if (!res.ok) {
    return { ok: false, message: body?.error || 'Could not send the request. Try again.' };
  }
  const replaced = body?.replaced === true;
  return {
    ok: true,
    replaced,
    request: body?.request ?? null,
    message: replaced
      ? 'Your open request was updated. An admin will review it.'
      : 'Request sent. An admin will review it.',
  };
}

/** The profile PATCH body without the fields only an admin changes. */
export function withoutGatedFields<T extends Record<string, unknown>>(body: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!(ADMIN_GATED_PROFILE_FIELDS as readonly string[]).includes(key)) out[key] = value;
  }
  return out as Partial<T>;
}

/** What to tell the person when the server refuses a profile save. */
export function profileSaveRefusal(status: number, body: any, fallback: string): string {
  if (status === 403 && body?.code === ADMIN_APPROVAL_REQUIRED) {
    return 'Account type and specialties are changed by an admin. Use "Request a change" instead.';
  }
  if (typeof body?.error === 'string' && body.error) return body.error;
  return fallback;
}

// ─── The request sheet ──────────────────────────────────────────────────────

export type GatedChoice = string | string[];

/** What the sheet starts with: the value already asked for, else the current one. */
export function initialChoice(
  field: AdminGatedProfileField,
  current: unknown,
  pending: ProfileRequestSummary | null | undefined,
): GatedChoice {
  const from = pending ? pending.requestedValue : current;
  if (field === 'doctorSpecialty') {
    if (Array.isArray(from)) return from.filter((s): s is string => typeof s === 'string');
    return typeof from === 'string' && from ? [from] : [];
  }
  return typeof from === 'string' ? from : '';
}

/** Tick or untick a specialty; at most MAX_DOCTOR_SPECIALTIES stay ticked. */
export function toggleSpecialty(list: string[], specialty: string): string[] {
  if (list.includes(specialty)) return list.filter(s => s !== specialty);
  if (list.length >= MAX_DOCTOR_SPECIALTIES) return list;
  return [...list, specialty];
}

/**
 * May the sheet send this choice? Not when it is what the profile already has, nor when it is
 * exactly what is already waiting for an admin. `hint` says why not.
 */
export function choiceState(
  field: AdminGatedProfileField,
  current: unknown,
  pending: ProfileRequestSummary | null | undefined,
  choice: GatedChoice,
): { canSend: boolean; hint: string | null } {
  if (field === 'accountType' && !choice) {
    return { canSend: false, hint: 'Choose an account type.' };
  }
  if (sameGatedValue(field, current, choice)) {
    return { canSend: false, hint: 'That is what your profile has now.' };
  }
  if (pending && sameGatedValue(field, pending.requestedValue, choice)) {
    return { canSend: false, hint: 'This is already waiting for an admin.' };
  }
  return { canSend: true, hint: null };
}

/** The line under a field while a request waits: "Requested: Triage. Waiting for an admin." */
export function pendingLine(pending: ProfileRequestSummary | null | undefined): string | null {
  if (!pending) return null;
  return `Requested: ${describeGatedValue(pending.requestedValue)}. Waiting for an admin.`;
}
