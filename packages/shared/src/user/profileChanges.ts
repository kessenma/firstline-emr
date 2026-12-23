// @firstline/shared/user — account type and specialty changes (edge audit Phase 6)
//
// Kyle's rule: an admin changes a person's account type and specialties directly; everyone else
// sends a request (POST /api/profile-update-requests) that an admin approves or declines. Every
// change, direct or approved, and every decline is written to that person's profile log
// (user_profile_logs). The server enforces it; the web and the phone use the same checks so a
// form never offers a value the server refuses.

import { DoctorSpecialties } from '../constants/doctor-specialties';
import { STORED_ACCOUNT_TYPES, type StoredAccountType } from './accountTypes';
import { accountTypeWord } from '../patient/enums';
import { MAX_SPECIALTIES } from '../signup/validation';
import { isClinician } from './accountTypes';
import { PROVIDER_KIND_FIELD_LABELS, describeProviderKindValue, isProviderKindProfileField } from './providerKinds';

/**
 * Account types the database stores: the Postgres `account_type` enum. Narrower than
 * `ACCOUNT_TYPE_VALUES` in ../patient (that list also names roles no account can have), so
 * anything that writes an account type checks against this list. A web test compares it with
 * the drizzle enum.
 */
export { STORED_ACCOUNT_TYPES, type StoredAccountType };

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
  // A kind of care provider or a stage of training (./providerKinds).
  const kindWords = describeProviderKindValue(field, value);
  if (kindWords !== null) return kindWords;
  if (value === null || value === undefined || value === '') return 'None';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';
  if (field === 'accountType') return accountTypeWord(String(value));
  return String(value);
}

// ─── Requests ───────────────────────────────────────────────────────────────

/**
 * Statuses of a profile update request (Postgres `profile_request_status`). A request closes in
 * four ways: an admin approves or declines it (approved / denied), its sender withdraws it
 * (withdrawn), or an admin's direct change of the field closes it (closed). A web test compares
 * this list with the drizzle enum.
 */
export const PROFILE_REQUEST_STATUSES = ['pending', 'approved', 'denied', 'withdrawn', 'closed'] as const;
export type ProfileRequestStatus = (typeof PROFILE_REQUEST_STATUSES)[number];

export function isProfileRequestStatus(value: unknown): value is ProfileRequestStatus {
  return (PROFILE_REQUEST_STATUSES as readonly unknown[]).includes(value);
}

/** The part of a request row the profile screens read. */
export interface ProfileRequestSummary {
  id: string;
  fieldName: string;
  requestedValue: unknown;
  status: string;
  requestedAt?: string;
}

// Before the withdrawn and closed statuses existed, those requests were stored as denied (or
// approved) with one of these fixed notes. The migration that added the statuses moved such
// rows over; requestOutcome still reads the notes so a row written by an older server during
// an update counts right.

/** Review note older servers wrote on a request its sender withdrew. */
export const REQUEST_WITHDRAWN_NOTE = 'Withdrawn by the person who asked.';
/** Review note older servers wrote on a request an admin's direct change closed. */
export const REQUEST_SUPERSEDED_NOTE = 'Closed: an admin changed this directly.';

export type ProfileRequestOutcome = 'pending' | 'approved' | 'declined' | 'withdrawn' | 'closed';

/** How a request ended, as people read it. */
export function requestOutcome(request: { status: string; reviewNotes?: string | null }): ProfileRequestOutcome {
  switch (request.status) {
    case 'pending':
    case 'withdrawn':
    case 'closed':
      return request.status;
  }
  if (request.reviewNotes === REQUEST_WITHDRAWN_NOTE) return 'withdrawn';
  if (request.reviewNotes === REQUEST_SUPERSEDED_NOTE) return 'closed';
  return request.status === 'approved' ? 'approved' : 'declined';
}

export const REQUEST_OUTCOME_LABELS: Record<ProfileRequestOutcome, string> = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  closed: 'Closed by a direct change',
};

/**
 * Whether an admin's direct change that closes a request set the value that was asked for.
 * Stored on the request as `closed_match` (true: as asked, false: differently); null when not
 * known (closed before it was recorded and no profile log entry tells).
 */
export function closedAsAsked(field: AdminGatedProfileField, requestedValue: unknown, newValue: unknown): boolean {
  return sameGatedValue(field, requestedValue, newValue);
}

/**
 * A stored `closed_match` read back: Postgres gives a boolean, PowerSync hands it to phones as
 * 1/0. Anything else (null, missing) is "not known".
 */
export function closedMatchFrom(value: unknown): boolean | null {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return null;
}

/** The label of a closed request: whether the direct change matched the request, if known. */
export function closedRequestLabel(closedMatch: boolean | null | undefined): string {
  if (closedMatch === true) return 'Closed: changed as asked';
  if (closedMatch === false) return 'Closed: changed differently';
  return 'Closed';
}

/** A request's status as the admin request lists show it (web and phone). */
export function requestStatusLabel(request: {
  status: string;
  reviewNotes?: string | null;
  closedMatch?: boolean | null;
}): string {
  const outcome = requestOutcome(request);
  return outcome === 'closed' ? closedRequestLabel(request.closedMatch) : REQUEST_OUTCOME_LABELS[outcome];
}

/** Outcomes in the order the admin totals show them. */
export const REQUEST_OUTCOMES: readonly ProfileRequestOutcome[] = [
  'pending',
  'approved',
  'declined',
  'withdrawn',
  'closed',
];

/** Requests per outcome, for the admin totals (web and phone). */
export function requestsByOutcome<R extends { status: string; reviewNotes?: string | null }>(
  requests: readonly R[],
): Record<ProfileRequestOutcome, R[]> {
  const out: Record<ProfileRequestOutcome, R[]> = {
    pending: [],
    approved: [],
    declined: [],
    withdrawn: [],
    closed: [],
  };
  for (const r of requests) out[requestOutcome(r)].push(r);
  return out;
}

// ─── A doctor keeps a specialty ─────────────────────────────────────────────

/** Message (and 400 `code`) when a save would leave a Doctor account with no specialty. */
export const DOCTOR_NEEDS_A_SPECIALTY = 'DOCTOR_NEEDS_A_SPECIALTY';
export const LAST_SPECIALTY_MESSAGE = 'A clinician keeps at least one specialty.';
/** Short hint next to a specialty that can't be removed (web and phone). */
export const LAST_SPECIALTY_HINT = 'A clinician keeps at least one specialty, so this one stays.';

/**
 * Would this save leave a Doctor account with no specialty? `accountType` is the type the
 * account has after the save (a change away from Doctor in the same save lifts the rule);
 * `before` the stored list, `after` the list after the save. Only a save that empties a list
 * counts: a Doctor stored without a specialty (older data) can still save other fields.
 */
export function removesLastSpecialty(accountType: unknown, before: unknown, after: unknown): boolean {
  if (!isClinician(accountType)) return false;
  return specialtyList(before).length > 0 && specialtyList(after).length === 0;
}

/** May this specialty be removed from a Doctor's list? Not when it is the only one. */
export function canRemoveSpecialty(accountType: unknown, specialties: unknown): boolean {
  return !isClinician(accountType) || specialtyList(specialties).length > 1;
}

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
  if (isProviderKindProfileField(field)) return PROVIDER_KIND_FIELD_LABELS[field];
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
  // A request asks for specialties; taking them away needs no request (the remove control).
  if (field === 'doctorSpecialty' && Array.isArray(choice) && choice.length === 0) {
    return { canSend: false, hint: 'Choose at least one specialty.' };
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
