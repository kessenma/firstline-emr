// apps/mobile/src/utils/anesthesia/requests.ts
// Requests for anesthesia on the phone (docs/features/anesthesia/round-2/phases/
// 10-phone-short-case.md, the request parts): the synced rows as the shared row, what the
// phone shows of them with and without the server's answer, and the few sentences only a
// phone needs. Pure: the reads are run by hooks/useAnesthesiaRequests.ts, the requests by
// services/anesthesiaRequests.ts.
//
// Three things hold here:
//   - The list is drawn from the rows the phone holds (`anesthesia_requests` syncs to the
//     mission's members, to admins, and for the organization's own list), so it shows without
//     a connection.
//   - The phone decides no right. What a person may do with a request is the list the server
//     sent beside it (`about.moves`), and only while that answer is about the row as the phone
//     shows it. A row that changed since (someone else took it, and sync brought the change
//     first) has no answer until the server is asked again.
//   - Nothing is kept to send later. Asking, taking and every other move need a connection.
//
// The words of a request are the web's, from @firstline/shared/anesthesia (requestViews.ts).
// They are English there and in every constant here. A screen draws them in its own language:
// the shared functions take this phone's reader (`screenReader()`), and a fixed text goes
// through `requestSaid()`. A name, a record number, what was typed under Other and a sentence
// the server sent are drawn as they came and never looked up.
import { syncTimestamp } from '@firstline/shared/clinical';
import { clinicalNumber, msg, t, type MessageDescriptor } from '@firstline/shared/i18n';
import {
  ASK_BUTTON,
  ANESTHESIA_REQUESTS_TABLE,
  OPEN_CHART_LINK,
  REQUESTS_QUEUE_TITLE,
  REQUEST_MOVE_LABELS,
  isOpenRequest,
  requestLineWords,
  requestQueueOrder,
  requestText,
  requestToldWords,
  type AnesthesiaRequestRow,
  type AnesthesiaRequestsResponse,
  type RequestAbout,
  type RequestAction,
  type RequestLineWords,
  type RequestReason,
} from '@firstline/shared/anesthesia';
import { initialsOf, scopeKeyOf } from '@firstline/shared/my-cases';
import { recordValue, said as saidOnScreen, screenReader } from './reader';
import { num, text, type Row } from './rows';

// ── Reads ──────────────────────────────────────────────────────────────────────────────────
// No ORDER BY on a time column: a time delivered by sync and one sent by a route are different
// text forms of the same moment, so the rows are ordered in code.

/** Every request of one list (a mission, or the organization's own), closed ones included. */
export const REQUESTS_OF_SCOPE_SQL = `SELECT * FROM ${ANESTHESIA_REQUESTS_TABLE} WHERE scope_key = ?`;
/** Every request of one patient. */
export const REQUESTS_OF_PATIENT_SQL = `SELECT * FROM ${ANESTHESIA_REQUESTS_TABLE} WHERE patient_id = ?`;
/** The open requests of every list this phone holds, as list key and how many. */
export const OPEN_REQUEST_COUNTS_SQL = `SELECT scope_key, COUNT(*) AS n FROM ${ANESTHESIA_REQUESTS_TABLE} WHERE closed_at IS NULL GROUP BY scope_key`;

const marks = (n: number) => Array.from({ length: Math.max(1, n) }, () => '?').join(', ');
/** The names of these patients as the phone's patient list holds them, for their initials. */
export const patientNamesSql = (n: number) => `SELECT id, first_name, last_name FROM patient_list WHERE id IN (${marks(n)})`;
/** Values for an IN list; one value that matches nothing when the list is empty. */
export const inValues = (ids: readonly string[]): string[] => (ids.length ? [...ids] : ['']);

/** The key of the list a Theatre list screen shows. */
export const requestScopeKey = (missionId: string | null | undefined): string => scopeKeyOf(missionId);

// ── Rows ───────────────────────────────────────────────────────────────────────────────────

const when = (v: unknown): string | null => syncTimestamp(v);

/**
 * A synced row as the shared row. Null for a row without its id, patient or asking time. Times
 * become ISO text every engine reads (sync delivers a space where ISO has a `T`).
 */
export function requestFromSyncRow(row: Row | null | undefined): AnesthesiaRequestRow | null {
  if (!row) return null;
  const id = text(row.id);
  const patientId = text(row.patient_id);
  const askedAt = when(row.asked_at);
  if (!id || !patientId || !askedAt) return null;
  const missionId = text(row.mission_id);
  const count = num(row.recipient_count);
  return {
    id,
    patientId,
    missionId,
    scopeKey: text(row.scope_key) ?? scopeKeyOf(missionId),
    // An unknown reason reads as "Other" where it is shown (requestReasonLabel).
    reason: (text(row.reason) ?? 'other') as RequestReason,
    reasonOther: text(row.reason_other),
    // Only the word "now" is now: anything else claims no notice.
    urgency: row.urgency === 'now' ? 'now' : 'later',
    wantedOn: text(row.wanted_on),
    askedById: text(row.asked_by_id),
    askedByName: text(row.asked_by_name) ?? '',
    askedAt,
    heldById: text(row.held_by_id),
    heldByName: text(row.held_by_name),
    heldSince: when(row.held_since),
    toldAgainAt: when(row.told_again_at),
    closedAt: when(row.closed_at),
    closedById: text(row.closed_by_id),
    closedByName: text(row.closed_by_name),
    closeReason: (text(row.close_reason) as AnesthesiaRequestRow['closeReason']) ?? null,
    caseId: text(row.case_id),
    recipientCount: count !== null && count > 0 ? Math.floor(count) : 0,
    createdAt: when(row.created_at) ?? askedAt,
    updatedAt: when(row.updated_at) ?? askedAt,
  };
}

export function requestsFromSyncRows(rows: readonly Row[] | null | undefined): AnesthesiaRequestRow[] {
  return (rows ?? []).map(requestFromSyncRow).filter((r): r is AnesthesiaRequestRow => !!r);
}

/** A moment as a number, for telling which of two versions of a row is the later one. */
function moment(iso: string | null | undefined): number {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

/** One request as the phone shows it. */
export interface RequestOnPhone {
  row: AnesthesiaRequestRow;
  /**
   * What the server said of THIS version of the row, or null before it has: without a
   * connection, before the first answer, and for a row that changed after the answer.
   */
  about: RequestAbout | null;
}

/**
 * The requests to show: every synced row, each in its later version (the phone's, or the one
 * the server sent), and a row the server sent that sync has not brought yet. `answer` is the
 * server's last answer for this list or patient, or null without a connection: then the rows
 * are the phone's own and none has an `about`.
 */
export function requestsOnPhone(
  synced: readonly AnesthesiaRequestRow[],
  answer: Pick<AnesthesiaRequestsResponse, 'requests' | 'about'> | null | undefined,
): RequestOnPhone[] {
  const out = new Map<string, RequestOnPhone>();
  for (const row of synced) out.set(row.id, { row, about: null });
  for (const sent of answer?.requests ?? []) {
    const held = out.get(sent.id);
    // The answer is about this row when it is at least as new as what the phone holds.
    if (held && moment(sent.updatedAt) < moment(held.row.updatedAt)) continue;
    out.set(sent.id, { row: sent, about: answer?.about?.[sent.id] ?? null });
  }
  return [...out.values()];
}

/**
 * A new answer of the server beside the one the phone already has for the same question. The
 * new one stands, except for a request the phone holds a later word on (the server's own answer
 * to a move, which can come in before an older read of the list does): that request keeps its
 * later row and what was said of it.
 */
export function keepNewer(held: AnesthesiaRequestsResponse | null | undefined, sent: AnesthesiaRequestsResponse): AnesthesiaRequestsResponse {
  if (!held) return sent;
  const before = new Map(held.requests.map((r) => [r.id, r]));
  const about = { ...sent.about };
  const requests = sent.requests.map((row) => {
    const old = before.get(row.id);
    if (!old || moment(old.updatedAt) <= moment(row.updatedAt)) return row;
    const said = held.about?.[old.id];
    if (said) about[old.id] = said;
    else delete about[old.id];
    return old;
  });
  return { ...sent, requests, about };
}

/** The open ones in the queue's order: "now" before "later", then the one asked first. */
export function queueOnPhone(items: readonly RequestOnPhone[]): RequestOnPhone[] {
  const byId = new Map(items.map((item) => [item.row.id, item]));
  return requestQueueOrder(items.map((item) => item.row)).map((row) => byId.get(row.id)!);
}

/** A patient's requests for the chart's sheet: the open one, and the closed ones, newest first. */
export function patientRequestsOnPhone(items: readonly RequestOnPhone[]): { open: RequestOnPhone | null; closed: RequestOnPhone[] } {
  const open = queueOnPhone(items)[0] ?? null;
  const closed = items
    .filter((item) => !isOpenRequest(item.row))
    .sort((a, b) => moment(b.row.askedAt) - moment(a.row.askedAt) || a.row.id.localeCompare(b.row.id));
  return { open, closed };
}

/** What changes when a synced row changes: the server is asked again when this text does. */
export function syncedSignature(rows: readonly AnesthesiaRequestRow[]): string {
  return rows
    .map((r) => `${r.id}@${moment(r.updatedAt)}`)
    .sort()
    .join(',');
}

// ── What a line says ───────────────────────────────────────────────────────────────────────

/** Initials by patient, from the names the phone's patient list holds. */
export function initialsByPatient(rows: readonly Row[] | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows ?? []) {
    const id = text(r.id);
    if (id) out.set(id, initialsOf(text(r.first_name), text(r.last_name)));
  }
  return out;
}

/**
 * The words of one request (the shared ones). With the server's answer they are exactly the
 * web's. Before it, the patient's initials come from the phone's own patient list when it
 * holds the patient; the record number and a lead's label come only with the answer.
 */
export function lineWordsOnPhone(item: RequestOnPhone, now: Date, initials?: ReadonlyMap<string, string> | null): RequestLineWords {
  const words = requestLineWords(item.row, item.about, now, screenReader());
  if (item.about) return words;
  return { ...words, initials: recordValue(initials?.get(item.row.patientId) ?? '') };
}

/**
 * Who was told, in the shared words, or null when the phone cannot say yet: a "now" request
 * that told nobody reads differently on a list whose anesthesia is given by local staff, and
 * only the server's answer says which list this is.
 */
export function toldWordsOnPhone(item: RequestOnPhone): string | null {
  if (!item.about && item.row.urgency === 'now' && item.row.recipientCount === 0) return null;
  return requestToldWords(item.row, item.about, screenReader());
}

// ── The buttons ────────────────────────────────────────────────────────────────────────────

/** Where the phone stands with the server for one list or one patient. */
export type ServerPhase =
  /** Connected, the first answer not in yet. */
  | { phase: 'loading' }
  | { phase: 'ready' }
  /** No connection, or the server could not be reached. */
  | { phase: 'no_connection' }
  /** The server answered with a refusal: its sentence as it came. */
  | { phase: 'refused'; message: string };

/**
 * The buttons of one request:
 *   listed            the moves the server listed for this person, in its order (none is a list too)
 *   needs_connection  one button that says a connection is needed and sends nothing
 *   waiting           nothing yet: the server is being asked
 * A move is never drawn from anything but the server's list.
 */
export type RequestButtons =
  | { kind: 'listed'; moves: readonly RequestAction[] }
  | { kind: 'needs_connection' }
  | { kind: 'waiting' }
  | { kind: 'none' };

export function requestButtons(item: RequestOnPhone, server: ServerPhase): RequestButtons {
  if (server.phase === 'no_connection') return { kind: 'needs_connection' };
  if (server.phase === 'refused') return { kind: 'none' };
  if (item.about) return { kind: 'listed', moves: item.about.moves ?? [] };
  // Connected, and no answer about this version of the row: it is on its way.
  return { kind: 'waiting' };
}

// ── Sentences only the phone needs ─────────────────────────────────────────────────────────

/** On the one button a request shows while the phone cannot reach the server. */
export const REQUEST_NEEDS_CONNECTION = 'Needs a connection';
/** Under it, and where asking is not possible for the same reason. */
export const REQUEST_NEEDS_CONNECTION_LINE =
  'A request is made, taken and changed with a connection only. Nothing is kept to send later.';
/** The asking button while the phone cannot reach the server. */
export const ASK_NEEDS_CONNECTION = `${ASK_BUTTON}: needs a connection`;
/** A move or a request that could not be sent because the server was not reached. */
export const REQUEST_NOT_SENT_NO_CONNECTION = 'No connection to the server. Nothing was sent, and nothing is kept to send later.';
/** What this phone holds is shown, before or without the server's answer. */
export const SHOWN_FROM_THIS_PHONE = 'Shown as this phone last received it.';

/** The button on My cases that leads to a list's queue. */
export const OPEN_THE_THEATRE_LIST = 'Open the Theatre list';

// ── In the screen's language ───────────────────────────────────────────────────────────────

/**
 * The phone's own sentences above, marked for the list of texts. The constants stay English
 * (tests compare them); `requestSaid()` draws them. A test holds this list against them.
 */
export const PHONE_REQUEST_SENTENCES: readonly MessageDescriptor[] = [
  msg('Needs a connection'),
  msg('A request is made, taken and changed with a connection only. Nothing is kept to send later.'),
  msg('No connection to the server. Nothing was sent, and nothing is kept to send later.'),
  msg('Shown as this phone last received it.'),
  msg('Open the Theatre list'),
];
const PHONE_SENTENCE_KEYS: ReadonlySet<string> = new Set(PHONE_REQUEST_SENTENCES.map((m) => m.message));

/**
 * A fixed text of a request in the screen's language: one of the shared words and sentences
 * (requestViews.ts) or one of the phone's own. Any other text comes back as given, so a name,
 * what a person typed and a sentence the server sent are never looked up, even when handed in.
 */
export function requestSaid(words: string): string {
  return PHONE_SENTENCE_KEYS.has(words) ? saidOnScreen(words) : requestText(words, screenReader());
}

/** Whole sentences one after the other, each in the screen's language, as one paragraph. */
export function requestSaidTogether(...sentences: string[]): string {
  return sentences.map(requestSaid).join(' ');
}

/** "Ask for anesthesia: needs a connection": the asking button while the server cannot be reached. */
export function askNeedsConnection(): string {
  return t('{button}: needs a connection', { button: requestSaid(ASK_BUTTON) });
}

/** "Asked for, no case yet (2)": the queue's title with how many are open. */
export function queueTitle(open: number): string {
  return t('{title} ({count})', { title: requestSaid(REQUESTS_QUEUE_TITLE), count: clinicalNumber(open) });
}

/** The title of a list's link on My cases: the queue's title, and the list's name beside another list's. */
export function requestsLinkTitle(open: number, listName: string | null): string {
  return listName ? t('{title} · {list}', { title: queueTitle(open), list: listName }) : queueTitle(open);
}

/** What a screen reader says for it: the queue's title, how many are open, which list, where it leads. */
export function requestsLinkLabel(open: number, listName: string | null): string {
  const button = requestSaid(OPEN_THE_THEATRE_LIST);
  return listName
    ? t('{title}, {list}: {button}', { title: queueTitle(open), list: listName, button })
    : t('{title}: {button}', { title: queueTitle(open), button });
}

/** What a move's button says, and the same with "…" while that move is being sent. */
export function moveLabel(action: RequestAction, sending: boolean): string {
  const move = requestSaid(REQUEST_MOVE_LABELS[action]);
  return sending ? t('{move}…', { move }) : move;
}

/** What a screen reader says for a move's button in the queue: "I'll take it: request for Z.M." */
export function moveSpokenLabel(action: RequestAction, forWhom: string): string {
  return t('{move}: request for {patient}', { move: requestSaid(REQUEST_MOVE_LABELS[action]), patient: forWhom });
}

/** What a screen reader says for "Open the chart" in the queue: "Open the chart: Z.M." */
export function chartLinkSpokenLabel(forWhom: string): string {
  return t('{button}: {patient}', { button: requestSaid(OPEN_CHART_LINK), patient: forWhom });
}

/** A list of choices with each label in the screen's language. The values, which are sent, stay as they are. */
export function shownChoices<T extends string>(options: ReadonlyArray<{ value: T; label: string }>): Array<{ value: T; label: string }> {
  return options.map((option) => ({ value: option.value, label: requestSaid(option.label) }));
}
