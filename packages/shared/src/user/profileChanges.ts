// @firstline/shared/user — account type and specialty changes (edge audit Phase 6)
//
// Kyle's rule: an admin changes a person's account type and specialties directly; everyone else
// sends a request (POST /api/profile-update-requests) that an admin approves or declines. Every
// change, direct or approved, and every decline is written to that person's profile log
// (user_profile_logs). The server enforces it; the web and the phone use the same checks so a
// form never offers a value the server refuses.

import { DoctorSpecialties } from '../constants/doctor-specialties';
import { accountTypeWord } from '../patient/enums';
import { MAX_SPECIALTIES } from '../signup/validation';

/**
 * Account types the database stores: the Postgres `account_type` enum. Narrower than
 * `ACCOUNT_TYPE_VALUES` in ../patient (that list also names roles no account can have), so
 * anything that writes an account type checks against this list. A web test compares it with
 * the drizzle enum.
 */
export const STORED_ACCOUNT_TYPES = ['Doctor', 'Triage'] as const;
export type StoredAccountType = (typeof STORED_ACCOUNT_TYPES)[number];

/** Profile fields only an admin changes; others request them. */
export const ADMIN_GATED_PROFILE_FIELDS = ['accountType', 'doctorSpecialty'] as const;
export type AdminGatedProfileField = (typeof ADMIN_GATED_PROFILE_FIELDS)[number];

export const ADMIN_GATED_FIELD_LABELS: Record<AdminGatedProfileField, string> = {
  accountType: 'Account type',
  doctorSpecialty: 'Specialties',
};

/** Most specialties one person holds: the sign-up rule. */
export const MAX_DOCTOR_SPECIALTIES = MAX_SPECIALTIES;

/** Request route, under the API base (`getApiUrl()` already ends in /api). */
export const PROFILE_UPDATE_REQUESTS_PATH = '/profile-update-requests';

/** `code` of the 403 PATCH /api/user/{id} answers a non-admin who sends a gated field. */
export const ADMIN_APPROVAL_REQUIRED = 'ADMIN_APPROVAL_REQUIRED';

export function isAdminGatedField(field: unknown): field is AdminGatedProfileField {
  return (ADMIN_GATED_PROFILE_FIELDS as readonly unknown[]).includes(field);
}

export type GatedValueCheck =
  | { ok: true; value: string | string[] }
  | { ok: false; message: string };

/**
 * Is `value` something the database can store for `field`? Returns it normalised: specialties
 * without duplicates, in the order given. `accountTypes` defaults to STORED_ACCOUNT_TYPES; the
 * server passes the drizzle enum's values.
 */
export function checkGatedValue(
  field: AdminGatedProfileField,
  value: unknown,
  accountTypes: readonly string[] = STORED_ACCOUNT_TYPES,
): GatedValueCheck {
  if (field === 'accountType') {
    if (typeof value !== 'string' || !accountTypes.includes(value)) {
      return { ok: false, message: `Account type must be one of: ${accountTypes.join(', ')}` };
    }
    return { ok: true, value };
  }
  // A single specialty sent as a string (older request rows) counts as a list of one.
  const list = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(list)) {
    return { ok: false, message: 'Specialties must be a list' };
  }
  const known = DoctorSpecialties as readonly string[];
  const unknown = list.filter((s) => typeof s !== 'string' || !known.includes(s));
  if (unknown.length > 0) {
    return { ok: false, message: `Unknown specialty: ${unknown.map(String).join(', ')}` };
  }
  const unique = Array.from(new Set(list as string[]));
  if (unique.length > MAX_DOCTOR_SPECIALTIES) {
    return { ok: false, message: `Choose at most ${MAX_DOCTOR_SPECIALTIES} specialties` };
  }
  return { ok: true, value: unique };
}

/** A specialty list as stored: a list of strings (a single string counts as a list of one). */
export function specialtyList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((s): s is string => typeof s === 'string');
  return typeof value === 'string' && value ? [value] : [];
}

/**
 * Does `requested` only take specialties away from `stored`? Kyle's rule: a person may remove
 * their own specialties without an admin; adding one still needs a request. Nothing removed
 * (the same list) is not a removal.
 */
export function isSpecialtyRemovalOnly(stored: unknown, requested: unknown): boolean {
  if (!Array.isArray(requested) && typeof requested !== 'string') return false;
  const before = new Set(specialtyList(stored));
  const after = new Set(specialtyList(requested));
  if (after.size >= before.size) return false;
  for (const s of after) if (!before.has(s)) return false;
  return true;
}

/** Same stored value? Specialties compare as a set (order is not a change). */
export function sameGatedValue(field: AdminGatedProfileField, a: unknown, b: unknown): boolean {
  if (field === 'doctorSpecialty') {
    const left = new Set(Array.isArray(a) ? a : typeof a === 'string' && a ? [a] : []);
    const right = new Set(Array.isArray(b) ? b : typeof b === 'string' && b ? [b] : []);
    if (left.size !== right.size) return false;
    for (const v of left) if (!right.has(v)) return false;
    return true;
  }
  const norm = (v: unknown) => (v === undefined || v === '' ? null : v);
  return norm(a) === norm(b);
}

/**
 * A gated value as people read it ("Spine, Hand & Upper Extremity", "None"). Say which field
 * it is and an account type reads as its word ("Clinician" for the stored `Doctor`).
 */
export function describeGatedValue(value: unknown, field?: string | null): string {
  if (value === null || value === undefined || value === '') return 'None';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';
  if (field === 'accountType') return accountTypeWord(String(value));
  return String(value);
}

// ─── Requests ───────────────────────────────────────────────────────────────

export type ProfileRequestStatus = 'pending' | 'approved' | 'denied';

/** The part of a request row the profile screens read. */
export interface ProfileRequestSummary {
  id: string;
  fieldName: string;
  requestedValue: unknown;
  status: string;
  requestedAt?: string;
}

// A request closes in four ways. The database knows only pending / approved / denied
// (`request_status`), so the two closings no admin decided are stored as one of those with a
// fixed note: withdrawn by the person (status denied) and closed by an admin's direct change of
// the field (approved when the admin set what was asked for, else denied).

/** Review note of a request its sender withdrew. */
export const REQUEST_WITHDRAWN_NOTE = 'Withdrawn by the person who asked.';
/** Review note of a request closed because an admin changed the field directly. */
export const REQUEST_SUPERSEDED_NOTE = 'Closed: an admin changed this directly.';

export type ProfileRequestOutcome = 'pending' | 'approved' | 'declined' | 'withdrawn' | 'superseded';

/** How a request ended, as people read it. */
export function requestOutcome(request: { status: string; reviewNotes?: string | null }): ProfileRequestOutcome {
  if (request.status === 'pending') return 'pending';
  if (request.reviewNotes === REQUEST_WITHDRAWN_NOTE) return 'withdrawn';
  if (request.reviewNotes === REQUEST_SUPERSEDED_NOTE) return 'superseded';
  return request.status === 'approved' ? 'approved' : 'declined';
}

export const REQUEST_OUTCOME_LABELS: Record<ProfileRequestOutcome, string> = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  superseded: 'Closed by a direct change',
};

/** Request routes for one request, under the API base: PATCH `{ action: 'withdraw' }`. */
export function profileRequestPath(requestId: string): string {
  return `${PROFILE_UPDATE_REQUESTS_PATH}/${encodeURIComponent(requestId)}`;
}

/** The open (pending) request for a field, newest first if there are several. */
export function pendingRequestFor<R extends ProfileRequestSummary>(
  requests: readonly R[] | null | undefined,
  field: AdminGatedProfileField,
): R | null {
  const open = (requests ?? []).filter((r) => r.fieldName === field && r.status === 'pending');
  if (open.length === 0) return null;
  return [...open].sort((a, b) => String(b.requestedAt ?? '').localeCompare(String(a.requestedAt ?? '')))[0];
}

// ─── Profile log entries ────────────────────────────────────────────────────

/**
 * One entry of `user_profile_logs.changes`. Entries written for a request also carry the
 * request id and the decision; a decline keeps the value as it was (old = new) and names the
 * value that was asked for.
 */
export interface ProfileLogChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
  requestId?: string;
  /**
   * approved / denied: an admin decided a request. withdrawn: its sender took it back.
   * superseded: an admin changed the field directly while it was open. restored: put back
   * after a re-approval (account memberships). notRestored: re-approved too late for that.
   */
  decision?: 'approved' | 'denied' | 'withdrawn' | 'superseded' | 'restored' | 'notRestored';
  requestedValue?: unknown;
  reviewNotes?: string | null;
  /** Rows an account denial removed, so a re-approval can put them back. */
  removed?: unknown;
}

/** Field name for a log line: the gated labels, otherwise "firstName" → "First name". */
export function profileLogFieldLabel(field: string): string {
  if (isAdminGatedField(field)) return ADMIN_GATED_FIELD_LABELS[field];
  const words = field.replace(/([A-Z])/g, ' $1').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A short note for a log line written for a request, or null for a plain edit. */
export function profileLogChangeNote(change: ProfileLogChange): string | null {
  if (change.decision === 'approved') return 'Request approved';
  if (change.decision === 'denied') {
    const asked = `Request declined (asked for: ${describeGatedValue(change.requestedValue, change.field)})`;
    return change.reviewNotes ? `${asked}. ${change.reviewNotes}` : asked;
  }
  if (change.decision === 'withdrawn') {
    return `Request withdrawn (asked for: ${describeGatedValue(change.requestedValue, change.field)})`;
  }
  if (change.decision === 'superseded') {
    return `Open request closed by this change (asked for: ${describeGatedValue(change.requestedValue, change.field)})`;
  }
  return null;
}

// ─── Forms ──────────────────────────────────────────────────────────────────

/** The profile PATCH body without the fields only an admin changes. */
export function withoutGatedFields<T extends Record<string, unknown>>(body: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!(ADMIN_GATED_PROFILE_FIELDS as readonly string[]).includes(key)) out[key] = value;
  }
  return out as Partial<T>;
}

// The request sheet (phone) and dialog (web).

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
  return `Requested: ${describeGatedValue(pending.requestedValue, pending.fieldName)}. Waiting for an admin.`;
}
