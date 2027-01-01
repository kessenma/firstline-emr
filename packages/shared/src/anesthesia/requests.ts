// packages/shared/src/anesthesia/requests.ts
// Asking for anesthesia (docs/features/anesthesia/round-2/contract.md, "anesthesia_requests").
// A request is a changeable row of its own, like a call for a case: one open request per
// patient, with a reason, now or later, who asked, who holds it and how it closed. It is not an
// entry of the record. Its history (`anesthesia_request_events`) stays on the server.
//
// A request opens no chart (Kyle, Q71): a person takes it first, which puts them on the
// patient's care team, and reads then. Nothing here decides who may take one: that is the
// route's (Phase 5B). Pure.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN: REQUEST_REASONS and their labels, and the ten minutes
// before a "now" request nobody took is passed up.
import { camelKeys, isUuid, type ValidationResult } from './api';
import { blank, day, listed, oneOf, text } from './bodyRead';
import { DRAFT_LABEL } from './catalog';
import { caseKindOf } from './shortCase';

export const ANESTHESIA_REQUESTS_TABLE = 'anesthesia_requests';
export const ANESTHESIA_REQUEST_EVENTS_TABLE = 'anesthesia_request_events';

/** Draft, not yet checked by a clinician. Why anesthesia is asked for. */
export const REQUEST_REASONS = [
  'operation',
  'assessment',
  'airway_help',
  'nerve_block',
  'line',
  'sedation_elsewhere',
  'epidural_or_pain',
  'other',
] as const;
export type RequestReason = (typeof REQUEST_REASONS)[number];

/** Draft, not yet checked by a clinician. */
export const REQUEST_REASON_LABELS: Readonly<Record<RequestReason, string>> = {
  operation: 'An operation',
  assessment: 'Assessment before anesthesia',
  airway_help: 'Airway help',
  nerve_block: 'Nerve block',
  line: 'Line placement',
  sedation_elsewhere: 'Sedation outside the operating room',
  epidural_or_pain: 'Epidural or pain procedure',
  other: 'Other',
};

export const REQUEST_REASONS_NOTE = DRAFT_LABEL;

export const REQUEST_URGENCIES = ['now', 'later'] as const;
export type RequestUrgency = (typeof REQUEST_URGENCIES)[number];

export const REQUEST_CLOSE_REASONS = ['case_made', 'done', 'withdrawn'] as const;
export type RequestCloseReason = (typeof REQUEST_CLOSE_REASONS)[number];

/** What a line of a request's history says happened. */
export const REQUEST_EVENT_KINDS = [
  'asked',
  'told',
  'told_again',
  'taken',
  'given_back',
  'given_to',
  'withdrawn',
  'closed',
] as const;
export type RequestEventKind = (typeof REQUEST_EVENT_KINDS)[number];

/** Draft, not yet checked by a clinician. Minutes before an untaken "now" request is passed up, once. */
export const REQUEST_TOLD_AGAIN_MINUTES = 10;
export const REQUEST_TOLD_AGAIN_NOTE = DRAFT_LABEL;

export const REQUEST_LIMITS = { reasonMax: 32, reasonOtherMax: 80, nameMax: 255 } as const;

/** The row the server stores and sends, and a phone holds (camelCase, ISO timestamps). */
export interface AnesthesiaRequestRow {
  id: string;
  patientId: string;
  missionId: string | null;
  /** The mission id as text, or `org`. */
  scopeKey: string;
  reason: RequestReason;
  /** Only with the reason `other`. */
  reasonOther: string | null;
  urgency: RequestUrgency;
  /** `YYYY-MM-DD`, only with `later`. */
  wantedOn: string | null;
  askedById: string | null;
  askedByName: string;
  askedAt: string;
  heldById: string | null;
  heldByName: string | null;
  heldSince: string | null;
  /** When an untaken "now" request was passed up. Set once. */
  toldAgainAt: string | null;
  closedAt: string | null;
  closedById: string | null;
  closedByName: string | null;
  closeReason: RequestCloseReason | null;
  /** The case that closed it, when one did. */
  caseId: string | null;
  /** How many people were told when it was asked. */
  recipientCount: number;
  createdAt: string;
  updatedAt: string;
}

/** One line of a request's history. Server only; read through the request's route. */
export interface AnesthesiaRequestEventRow {
  id: string;
  requestId: string;
  what: RequestEventKind;
  byId: string | null;
  byName: string | null;
  toId: string | null;
  toName: string | null;
  at: string;
}

/** What POST /api/anesthesia/requests takes. */
export interface AnesthesiaRequestInput {
  patientId: string;
  reason: RequestReason;
  reasonOther: string | null;
  urgency: RequestUrgency;
  wantedOn: string | null;
}

/**
 * Reads a body that asks for anesthesia (camelCase or column names).
 * `reasonOther` goes only with `other`, and is needed there. `wantedOn` goes only with `later`.
 */
export function validateAnesthesiaRequest(body: unknown): ValidationResult<AnesthesiaRequestInput> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];

  const patientId = isUuid(b.patientId) ? b.patientId.toLowerCase() : '';
  if (patientId === '') errors.push('patientId must be a uuid.');

  const reason = oneOf(b.reason, REQUEST_REASONS);
  if (reason === null) errors.push(`reason must be one of: ${REQUEST_REASONS.join(', ')}.`);

  let reasonOther: string | null = null;
  if (!blank(b, 'reasonOther')) {
    const t = text(b.reasonOther, REQUEST_LIMITS.reasonOtherMax);
    if (t === undefined) errors.push(`reasonOther must be text of at most ${REQUEST_LIMITS.reasonOtherMax} characters.`);
    else if (reason !== null && reason !== 'other') errors.push('reasonOther is only for the reason other.');
    else reasonOther = t;
  }
  if (reason === 'other' && reasonOther === null && blank(b, 'reasonOther')) {
    errors.push('The reason other needs reasonOther.');
  }

  const urgency = oneOf(b.urgency, REQUEST_URGENCIES);
  if (urgency === null) errors.push(`urgency must be ${listed(REQUEST_URGENCIES)}.`);

  let wantedOn: string | null = null;
  if (!blank(b, 'wantedOn')) {
    wantedOn = day(b.wantedOn);
    if (wantedOn === null) errors.push('wantedOn must be a day, YYYY-MM-DD.');
    else if (urgency === 'now') errors.push('wantedOn is only for a later request.');
  }

  if (errors.length > 0 || reason === null || urgency === null) return { ok: false, errors };
  return { ok: true, value: { patientId, reason, reasonOther, urgency, wantedOn } };
}

/** What PATCH /api/anesthesia/requests/{id} can do. Each writes one line of history. */
export const REQUEST_ACTIONS = ['take', 'give_back', 'give_to', 'withdraw', 'close'] as const;
export type RequestAction = (typeof REQUEST_ACTIONS)[number];

export interface AnesthesiaRequestActionInput {
  action: RequestAction;
  /** Only with `give_to`: the account that now holds the request. */
  toUserId: string | null;
}

/** Reads a body that moves a request (camelCase or column names). */
export function validateRequestAction(body: unknown): ValidationResult<AnesthesiaRequestActionInput> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];
  const action = oneOf(b.action, REQUEST_ACTIONS);
  if (action === null) errors.push(`action must be one of: ${REQUEST_ACTIONS.join(', ')}.`);
  let toUserId: string | null = null;
  if (!blank(b, 'toUserId')) {
    if (!isUuid(b.toUserId)) errors.push('toUserId must be a uuid.');
    else if (action !== null && action !== 'give_to') errors.push('toUserId is only for give_to.');
    else toUserId = b.toUserId.toLowerCase();
  } else if (action === 'give_to') {
    errors.push('give_to needs toUserId.');
  }
  if (errors.length > 0 || action === null) return { ok: false, errors };
  return { ok: true, value: { action, toUserId } };
}

/**
 * What a screen needs beside a request's row, worked out by the server for the caller on every
 * answer. A screen decides no right: it offers a move only when `moves` lists it, and a link to
 * the chart only with `canOpenChart`.
 */
export interface RequestAbout {
  /** The moves the caller may make now (leadRights.ts, allowedRequestMoves). */
  moves: RequestAction[];
  /** The patient as a queue line names them: initials and record number, nothing else. */
  patientInitials: string;
  recordNumber: string | null;
  /** The lead markers the asker and the holder carry on the request's mission (LEAD_ROLES). */
  askedByLeads: string[];
  heldByLeads: string[];
  /** The caller can open the patient's chart today, by the chart rule as it is. */
  canOpenChart: boolean;
  /** The day of the patient's next planned operation on the request's list, when one is planned. */
  casePlannedOn: string | null;
  /** The request's list gets its anesthesia from local staff: no notice is sent there. */
  localStaff: boolean;
}

/** A person a request can be given to: someone who could take it. */
export interface RequestCandidate {
  userId: string;
  name: string;
  /** The lead markers the person carries on the request's mission (LEAD_ROLES). */
  leads: string[];
}

/**
 * GET /api/anesthesia/requests: the requests the caller may see, open ones first, and `about`
 * each by its id. With `patientId`, also whether the caller may ask now (nobody may while the
 * patient has an open request) and whether the patient's list gets its anesthesia from local
 * staff.
 */
export interface AnesthesiaRequestsResponse {
  requests: AnesthesiaRequestRow[];
  about: Record<string, RequestAbout>;
  mayAsk?: boolean;
  localStaff?: boolean;
}

/**
 * One request with its history. `told` is how many people a notice went to on this call.
 * `giveTo` comes only when it was asked for (`?people=1`) by someone who may give the request
 * to a person: the people who could take it, without the one who holds it.
 */
export interface AnesthesiaRequestResponse {
  request: AnesthesiaRequestRow;
  events: AnesthesiaRequestEventRow[];
  about: RequestAbout;
  told?: number;
  giveTo?: RequestCandidate[];
}

/** Open: not closed yet. A patient has at most one. */
export function isOpenRequest(row: { closedAt?: unknown } | null | undefined): boolean {
  return !!row && (row.closedAt === null || row.closedAt === undefined || row.closedAt === '');
}

/** Open and held by nobody: what "Asked for, no case yet" offers with "I'll take it". */
export function isUntakenRequest(row: { closedAt?: unknown; heldById?: unknown; heldByName?: unknown } | null | undefined): boolean {
  return isOpenRequest(row) && !row?.heldById && !row?.heldByName;
}

/**
 * Whether a newly made case closes an open request (plan D14): a short case always does; an
 * operation only when the operation was what the request asked for.
 */
export function caseClosesRequest(reason: unknown, caseKind: unknown): boolean {
  return caseKindOf(caseKind) === 'short' || reason === 'operation';
}

/** The label of a reason. `other` shows what was typed; a value not on the list reads as "Other". */
export function requestReasonLabel(row: { reason?: unknown; reasonOther?: unknown } | null | undefined): string {
  const reason = oneOf(row?.reason, REQUEST_REASONS) ?? 'other';
  const typed = typeof row?.reasonOther === 'string' ? row.reasonOther.trim() : '';
  return reason === 'other' && typed !== '' ? typed : REQUEST_REASON_LABELS[reason];
}
