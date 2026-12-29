// packages/shared/src/anesthesia/handoffs.ts
// After the case (docs/features/anesthesia/round-2/contract.md, "case_handoffs"): where the
// patient went and who took over, as an entry of the record. A wrong one is struck and replaced
// like any entry; after signing it is an addendum.
//
// The place comes from the mission's list (missionSettings.ts): the built-in draft list below,
// which a mission's anesthesia lead can shorten or add to. The entry keeps the key and the label
// as it was shown, so it reads the same after the list changes. Pure.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN: HANDOFF_DESTINATIONS and their labels.
import { camelKeys, isUuid, type ServerEntryFields, type ValidationResult } from './api';
import { blank, text } from './bodyRead';
import { active, byHappened } from './entries';
import { DRAFT_LABEL } from './catalog';
import type { EntryBase } from './types';

export const HANDOFFS_TABLE = 'case_handoffs';
/** The route segment Phase 5B gives the table: /api/anesthesia/handoffs. */
export const HANDOFFS_SEGMENT = 'handoffs';

/**
 * The two entry tables round 2 adds. They go to phones exactly where `case_doses` goes. They
 * join `ANESTHESIA_TABLE_ORDER` and `ENTRY_ROUTE_SEGMENTS` (api.ts) with their routes, in Phase 5B.
 */
export const ROUND2_ENTRY_TABLES = ['case_infusion_steps', HANDOFFS_TABLE] as const;

/**
 * The `source` of a chart photo that is a page of a paper anesthesia record (plan D12). Such a
 * row of `patient_media` also names its case in `case_id`.
 */
export const PAPER_PAGE_SOURCE = 'anesthesia_paper';

/** Draft, not yet checked by a clinician. Where a patient goes after a case. */
export const HANDOFF_DESTINATIONS = [
  'recovery_area',
  'ward',
  'intensive_care',
  'home',
  'another_hospital',
  'other',
] as const;
export type HandoffDestination = (typeof HANDOFF_DESTINATIONS)[number];

/** Draft, not yet checked by a clinician. */
export const HANDOFF_DESTINATION_LABELS: Readonly<Record<HandoffDestination, string>> = {
  recovery_area: 'Recovery area',
  ward: 'Ward',
  intensive_care: 'Intensive care',
  home: 'Home',
  another_hospital: 'Another hospital',
  other: 'Other',
};

export const HANDOFF_DESTINATIONS_NOTE = DRAFT_LABEL;

export const HANDOFF_LIMITS = { keyMax: 64, labelMax: 80, noteMax: 500, nameMax: 255, roleMax: 64 } as const;

/** One handoff, as the screens hold it. */
export interface CaseHandoff extends EntryBase {
  /** The destination's key: a built-in one, or one the mission's list added. */
  wentTo: string;
  /** The destination as it was shown when this was charted. */
  wentToLabel: string;
  wentToNote: string | null;
  /** The account that took over, or null for a typed name or nobody. */
  receiverUserId: string | null;
  /** Their name as it was then, or the typed name. */
  receiverName: string | null;
  /** Their role as typed. A label, never a right. */
  receiverRole: string | null;
}

export type CaseHandoffRow = CaseHandoff & ServerEntryFields;

export type HandoffFields = Pick<
  CaseHandoff,
  'wentTo' | 'wentToLabel' | 'wentToNote' | 'receiverUserId' | 'receiverName' | 'receiverRole'
>;

const KEY = /^[a-z0-9][a-z0-9_]*$/;

/**
 * Reads the handoff fields of an entry body (camelCase or column names). `wentTo` is a key;
 * whether it is on the mission's list is the route's to check, since the list is the mission's.
 * `wentToLabel` left out is the built-in label of a built-in key. A receiver is optional (a
 * patient who went home); a receiver account needs a name beside it.
 */
export function validateHandoffFields(body: unknown): ValidationResult<HandoffFields> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];
  const read = (key: string, max: number): string | null => {
    const t = text(b[key], max);
    if (t === undefined) errors.push(`${key} must be text of at most ${max} characters.`);
    return t ?? null;
  };

  const wentTo = typeof b.wentTo === 'string' ? b.wentTo.trim() : '';
  if (wentTo === '' || wentTo.length > HANDOFF_LIMITS.keyMax || !KEY.test(wentTo)) {
    errors.push('wentTo must be a destination key.');
  }
  let wentToLabel = read('wentToLabel', HANDOFF_LIMITS.labelMax);
  if (wentToLabel === null && (HANDOFF_DESTINATIONS as readonly string[]).includes(wentTo)) {
    wentToLabel = HANDOFF_DESTINATION_LABELS[wentTo as HandoffDestination];
  }
  if (wentToLabel === null && !errors.some((e) => e.startsWith('wentTo'))) errors.push('wentToLabel is needed.');
  const wentToNote = read('wentToNote', HANDOFF_LIMITS.noteMax);

  let receiverUserId: string | null = null;
  if (!blank(b, 'receiverUserId')) {
    if (isUuid(b.receiverUserId)) receiverUserId = b.receiverUserId.toLowerCase();
    else errors.push('receiverUserId must be a uuid.');
  }
  const receiverName = read('receiverName', HANDOFF_LIMITS.nameMax);
  const receiverRole = read('receiverRole', HANDOFF_LIMITS.roleMax);
  if (receiverUserId !== null && receiverName === null) errors.push('receiverName is needed with receiverUserId.');
  if (receiverRole !== null && receiverName === null) errors.push('receiverRole is only for a named receiver.');

  if (errors.length > 0 || wentToLabel === null) return { ok: false, errors };
  return { ok: true, value: { wentTo, wentToLabel, wentToNote, receiverUserId, receiverName, receiverRole } };
}

/** The handoff in force: the newest one that is not struck, or null. */
export function currentHandoff<T extends CaseHandoff>(handoffs: readonly T[]): T | null {
  const sorted = byHappened(active(handoffs));
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}
