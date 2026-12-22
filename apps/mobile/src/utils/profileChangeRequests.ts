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
  LAST_SPECIALTY_HINT,
  PROFILE_UPDATE_REQUESTS_PATH,
  canRemoveSpecialty,
  describeGatedValue,
  pendingRequestFor,
  profileRequestPath,
  type AdminGatedProfileField,
  type ProfileRequestSummary,
} from '@firstline/shared/user';

// The request sheet's rules are shared with the web profile.
export {
  choiceState,
  initialChoice,
  pendingLine,
  toggleSpecialty,
  withoutGatedFields,
  type GatedChoice,
} from '@firstline/shared/user';

export type PendingRequests = Partial<Record<AdminGatedProfileField, ProfileRequestSummary>>;

export interface RequestDeps {
  fetchImpl?: typeof fetch;
}

const NO_CONNECTION = 'No connection to the server. Try again when you are online.';
const REQUEST_REFUSED_401 =
  'The server did not take the request. If you are signed in, this server takes change ' +
  'requests on the web only: send it there or ask an admin.';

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
  // Servers from before this change answered the phone's token here with 401 (they read the
  // web cookie only), so a 401 is not proof the session ended.
  if (res.status === 401) return { ok: false, message: REQUEST_REFUSED_401 };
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

/** What to tell the person when the server refuses a profile save. */
export function profileSaveRefusal(status: number, body: any, fallback: string): string {
  if (status === 403 && body?.code === ADMIN_APPROVAL_REQUIRED) {
    return 'Account type and specialties are changed by an admin. Use "Request a change" instead.';
  }
  if (typeof body?.error === 'string' && body.error) return body.error;
  return fallback;
}

export type SimpleResult = { ok: true; message: string } | { ok: false; message: string };

/** Take back an open request (PATCH /api/profile-update-requests/{id} { action: 'withdraw' }). */
export async function withdrawChangeRequest(
  apiBase: string,
  authToken: string,
  requestId: string,
  deps: RequestDeps = {},
): Promise<SimpleResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${apiBase.replace(/\/+$/, '')}${profileRequestPath(requestId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ action: 'withdraw' }),
    });
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
  const body = await readJson(res);
  if (res.ok) return { ok: true, message: 'Request withdrawn.' };
  // Servers from before this change have no such route (an HTML 404 / 405, no JSON error).
  if ((res.status === 404 || res.status === 405) && !body?.error) {
    return { ok: false, message: "This server can't withdraw requests yet. Ask an admin to decline it." };
  }
  return { ok: false, message: body?.error || 'Could not withdraw the request. Try again.' };
}

export type RemoveSpecialtyResult =
  | { ok: true; doctorSpecialty: string[]; message: string }
  | { ok: false; message: string };

/**
 * Remove one of your own specialties (no admin needed: PATCH /api/user/{id} { removeSpecialty }).
 * Adding one back needs a request.
 */
export async function removeOwnSpecialty(
  apiBase: string,
  authToken: string,
  userId: string,
  specialty: string,
  deps: RequestDeps = {},
): Promise<RemoveSpecialtyResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${apiBase.replace(/\/+$/, '')}/user/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ removeSpecialty: specialty }),
    });
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
  const body = await readJson(res);
  if (!res.ok) {
    if (res.status === 403 && body?.code === ADMIN_APPROVAL_REQUIRED) {
      return { ok: false, message: 'This server still asks an admin for every specialty change. Use "Request a change".' };
    }
    return { ok: false, message: body?.error || 'Could not remove the specialty. Try again.' };
  }
  const list = Array.isArray(body?.doctorSpecialty)
    ? body.doctorSpecialty.filter((s: unknown): s is string => typeof s === 'string')
    : [];
  return { ok: true, doctorSpecialty: list, message: `${specialty} removed.` };
}

/** The confirmation before withdrawing an open request. */
export function withdrawPrompt(
  pending: ProfileRequestSummary | null | undefined,
): { title: string; message: string } {
  const asked = pending ? describeGatedValue(pending.requestedValue, pending.fieldName) : null;
  return {
    title: 'Withdraw this request?',
    message: asked
      ? `You asked for: ${asked}. An admin won't see it any more; you can send a new one later.`
      : "An admin won't see it any more; you can send a new one later.",
  };
}

/** The confirmation before removing a specialty. */
export function removeSpecialtyPrompt(specialty: string): { title: string; message: string } {
  return {
    title: `Remove ${specialty}?`,
    message: 'Adding it back later needs an admin to approve it.',
  };
}

/**
 * The specialty list's remove marks: a Doctor's last specialty has none, and the list shows a
 * short hint instead (the server refuses that removal too).
 */
export function specialtyRemoval(
  accountType: unknown,
  specialties: readonly string[] | null | undefined,
): { canRemove: boolean; hint: string | null } {
  const list = specialties ?? [];
  if (list.length === 0 || canRemoveSpecialty(accountType, list)) return { canRemove: true, hint: null };
  return { canRemove: false, hint: LAST_SPECIALTY_HINT };
}
