// packages/shared/src/anesthesia/rules.ts
// The rules the server applies to every write of the anesthesia record, kept pure so the same
// answers can be tested without a database and predicted by a client before it uploads
// (docs/features/anesthesia/contract.md, Rules).
//
// 1. Doctors write, every other approved account reads.
// 2. Entries are append-only: stored once, then only struck (entries.ts, api.ts).
// 3. A signed case takes addenda only. An entry charted before the signature and uploaded after
//    it is not new: it is accepted.
// 4. One charting user and device per case at a time (plan D2). A handover passes it on; a
//    take-over by someone else is recorded on the timeline, never refused.
import {
  CHARTING_HANDOVER,
  CHARTING_TAKEN_OVER,
  SURGICAL_CASE_STATUSES,
  SURGICAL_STEP_KINDS,
  type EntryTableName,
  type SurgicalCaseStatus,
} from './api';
import { toMs } from './clock';
import { isClinician } from '../user/accountTypes';

/** Doctors write the record; triage and other approved accounts read it. */
export function canWriteAnesthesia(accountType: string | null | undefined): boolean {
  return isClinician(accountType);
}

export const READ_ONLY_MESSAGE = 'Only clinicians can add to an anesthesia record. This account can read it.';
export const SIGNED_ENTRY_MESSAGE =
  'This record is signed. A new entry must be marked as an addendum.';
export const SIGNED_STRIKE_MESSAGE =
  'This record is signed. An entry can no longer be struck; add an addendum that corrects it.';
export const STATUS_ORDER_MESSAGE = 'A case never goes back to an earlier status.';
export const UNSTRIKE_MESSAGE = 'A struck entry stays struck.';

// Times are read the way the rest of the record reads them (clock.ts), so a timestamp in the
// form sync delivers it gives the same answer on a phone as an ISO one does on the server.
const ms = toMs;

export interface CaseSignFacts {
  status: SurgicalCaseStatus;
  signedAt: string | null;
}

export function isSigned(c: CaseSignFacts): boolean {
  return c.status === 'signed';
}

/**
 * Why a signed case refuses an entry, or null when it takes it. It takes an addendum, and an
 * entry typed before the signature that only reached the server afterwards (a phone uploads a
 * case's changes before its entries).
 */
export function signedCaseRefusal(
  c: CaseSignFacts,
  entry: { addendum: boolean; enteredAt: string },
): string | null {
  if (!isSigned(c) || entry.addendum) return null;
  const signed = ms(c.signedAt);
  const entered = ms(entry.enteredAt);
  if (signed !== null && entered !== null && entered <= signed) return null;
  return SIGNED_ENTRY_MESSAGE;
}

/** Why a strike is refused on a signed case, or null. A strike made before the signature stands. */
export function signedStrikeRefusal(c: CaseSignFacts, struckAt: string): string | null {
  if (!isSigned(c)) return null;
  const signed = ms(c.signedAt);
  const struck = ms(struckAt);
  if (signed !== null && struck !== null && struck <= signed) return null;
  return SIGNED_STRIKE_MESSAGE;
}

/** Why a status change is refused, or null. Forward only, and a signed case stays signed. */
export function caseStatusRefusal(from: SurgicalCaseStatus, to: SurgicalCaseStatus): string | null {
  return SURGICAL_CASE_STATUSES.indexOf(to) < SURGICAL_CASE_STATUSES.indexOf(from) ? STATUS_ORDER_MESSAGE : null;
}

// --- Who is charting ---

export interface ChartingHolder {
  /** Null for someone without an account charting on a signed-in device. */
  userId: string | null;
  userName: string | null;
  deviceId: string | null;
  /** ISO. Null while nobody has charted. */
  since: string | null;
}

export interface ChartingRequester {
  userId: string;
  userName: string;
  deviceId: string | null;
}

export const NOBODY_CHARTING: ChartingHolder = { userId: null, userName: null, deviceId: null, since: null };

/** Is this request from the case's charting user, on the charting device? */
export function holdsCharting(holder: ChartingHolder, requester: Pick<ChartingRequester, 'userId' | 'deviceId'>): boolean {
  if (holder.deviceId === null || holder.deviceId !== requester.deviceId) return false;
  return holder.userId === null || holder.userId === requester.userId;
}

export type ChartingEffect =
  | { kind: 'none' }
  /** The first person to chart. No event: the case's own start says it. */
  | { kind: 'start'; holder: ChartingHolder }
  /** The charting user passed it on. The server writes a `charting_handover` event. */
  | { kind: 'handover'; holder: ChartingHolder; eventKind: typeof CHARTING_HANDOVER; detail: string }
  /** Someone else started charting. The server writes a `charting_taken_over` event. */
  | { kind: 'take_over'; holder: ChartingHolder; eventKind: typeof CHARTING_TAKEN_OVER; detail: string };

const named = (name: string | null | undefined) => (name && name.trim() !== '' ? name.trim() : 'someone');

function sameHolder(a: ChartingHolder, b: ChartingHolder): boolean {
  return a.userId === b.userId && a.deviceId === b.deviceId && named(a.userName) === named(b.userName);
}

function change(
  holder: ChartingHolder,
  requester: Pick<ChartingRequester, 'userId' | 'deviceId'>,
  next: ChartingHolder,
): ChartingEffect {
  if (holder.since === null && holder.deviceId === null) return { kind: 'start', holder: next };
  if (sameHolder(holder, next)) return { kind: 'none' };
  if (holdsCharting(holder, requester)) {
    return {
      kind: 'handover',
      holder: next,
      eventKind: CHARTING_HANDOVER,
      detail: `${named(holder.userName)} handed charting to ${named(next.userName)}`,
    };
  }
  return {
    kind: 'take_over',
    holder: next,
    eventKind: CHARTING_TAKEN_OVER,
    detail: `${named(next.userName)} took over charting from ${named(holder.userName)}`,
  };
}

/**
 * Tables whose entries are charting. Naming staff or writing an assessment is not, and neither
 * is the handoff after a case. A step of a drip (round 2) is charting, as a dose is.
 */
const CHARTING_TABLES: readonly string[] = [
  'case_events',
  'case_doses',
  'case_fluids',
  'case_readings',
  'case_checklist',
  'case_controlled_drugs',
  'case_infusion_steps',
];

/**
 * What an uploaded entry means for who is charting. An entry from the charting user and device
 * changes nothing. So does a surgical step from a second phone (plan D2), an entry on a signed
 * case, and an entry typed before the current holder took over (it only arrived late). Any other
 * entry is someone else charting: recorded as a take-over, never refused.
 */
export function chartingEffectOfEntry(input: {
  caseStatus: SurgicalCaseStatus;
  holder: ChartingHolder;
  requester: ChartingRequester;
  /** The entry's table: one of the first contract's, or one of round 2's two. */
  table: EntryTableName | 'case_infusion_steps' | 'case_handoffs';
  /** For case_events. */
  eventKind?: string;
  enteredAt: string;
}): ChartingEffect {
  const { holder, requester } = input;
  if (input.caseStatus === 'signed' || requester.deviceId === null) return { kind: 'none' };
  if (!CHARTING_TABLES.includes(input.table)) return { kind: 'none' };
  if (input.table === 'case_events' && (SURGICAL_STEP_KINDS as readonly string[]).includes(input.eventKind ?? '')) {
    return { kind: 'none' };
  }
  if (holdsCharting(holder, requester)) return { kind: 'none' };
  const entered = ms(input.enteredAt);
  const since = ms(holder.since);
  if (since !== null && entered !== null && entered <= since) return { kind: 'none' };
  return change(holder, requester, {
    userId: requester.userId,
    userName: requester.userName,
    deviceId: requester.deviceId,
    since: input.enteredAt,
  });
}

/**
 * What a change of the case's charting fields means. A change dated at or before the current
 * `since` is stale (a retry, or a phone that synced late) and does nothing.
 */
export function chartingEffectOfPatch(input: {
  caseStatus: SurgicalCaseStatus;
  holder: ChartingHolder;
  requester: Pick<ChartingRequester, 'userId' | 'deviceId'>;
  next: ChartingHolder;
}): ChartingEffect {
  if (input.caseStatus === 'signed') return { kind: 'none' };
  const since = ms(input.holder.since);
  const nextSince = ms(input.next.since);
  if (nextSince === null) return { kind: 'none' };
  if (since !== null && nextSince <= since) return { kind: 'none' };
  return change(input.holder, input.requester, input.next);
}
