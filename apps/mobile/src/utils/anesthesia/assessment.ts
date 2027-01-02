// apps/mobile/src/utils/anesthesia/assessment.ts
// The assessment before anesthesia on the phone: the rows as the phone's table holds them, the
// statements that save one, and the small helpers of the form. Pure: the statements are run by
// services/anesthesiaCases.ts, the reads by hooks/useAnesthesiaAssessments.ts.
//
// The form is the web's form drawn for a phone. Its items, their order, their choices, its two
// checks and every word come from @firstline/shared/anesthesia (webAssessment.ts). Nothing here
// adds an item, a rule or a default.
//
// It records what a person picked or typed. It scores nothing, judges nothing and proposes
// nothing: no class is worked out, no airway mark follows from a finding, and a fasting time is
// a time, never "long enough". Nothing is read from the patient's chart into the assessment.
//
// The constants here stay English (tests compare them, and a typed value is never changed). A
// screen draws a sentence through `said()` in the language the app is set to;
// ASSESSMENT_SENTENCES marks each one for the list of texts.
//
// A correction is a new assessment that carries `replaces`. The one before it stays in the
// table, marked struck with the correction's time and author: the marks the server gives it
// when the correction arrives. Nothing is deleted or overwritten.
import {
  ANESTHESIA_TABLES,
  NOT_READY_LABEL,
  byHappened,
  canGiveTriageMark,
  dayAndClock,
  isoToLocalInput,
  localInputToIso,
  newestAssessment,
  readAssessmentDraft,
  type AnesthesiaAssessmentRow,
  type AssessmentDraft,
  type AssessmentFormBody,
  type Author,
  type PatientClearanceResponse,
} from '@firstline/shared/anesthesia';
import { msg, t, type I18n, type MessageDescriptor } from '@firstline/shared/i18n';
import { digitsOnly } from '../numberTyping';
import { recordWord, said } from './reader';
import { WAITING_TO_SYNC } from './recordView';
import { UNSENT_TABLE, flag, insert, json, num, text, type Row, type Statement } from './rows';
import { patchHeldStatement, unsentMark, withUnsentRows, type UnsentChange } from './unsent';

const TABLE = ANESTHESIA_TABLES.ASSESSMENTS;

// --- Reads ---

/** Assessments of this patient the server refused, kept on the phone (see unsent.ts). */
export const PATIENT_UNSENT_ASSESSMENTS_SQL = `SELECT * FROM ${UNSENT_TABLE} WHERE patient_id = ? AND table_name = '${TABLE}'`;

/** A stored assessment as the shared readers take it, and whether the server has it. */
export interface PhoneAssessmentRow extends AnesthesiaAssessmentRow {
  /** False until the server has stored the row. */
  onServer: boolean;
}

const answers = (v: unknown): Record<string, unknown> => {
  const read = json<Record<string, unknown>>(v, {});
  return read && typeof read === 'object' && !Array.isArray(read) ? read : {};
};

/** Never throws: a row that cannot be read is dropped. Oldest first. */
export function assessmentRowsFrom(rows: readonly Row[] | undefined): PhoneAssessmentRow[] {
  const out: PhoneAssessmentRow[] = [];
  for (const row of rows ?? []) {
    const id = text(row.id);
    const happenedAt = text(row.happened_at);
    if (!id || !happenedAt) continue;
    const receivedAt = text(row.received_at);
    out.push({
      id,
      patientId: text(row.patient_id) ?? '',
      caseId: text(row.case_id),
      happenedAt,
      enteredAt: text(row.entered_at) ?? happenedAt,
      receivedAt: receivedAt ?? '',
      updatedAt: text(row.updated_at) ?? '',
      authorId: text(row.author_id),
      authorName: text(row.author_name) ?? '',
      deviceId: text(row.device_id) ?? '',
      uploadedById: text(row.uploaded_by_id),
      status: row.status === 'entered_in_error' ? 'entered_in_error' : 'final',
      struckAt: text(row.struck_at),
      struckById: text(row.struck_by_id),
      struckByName: text(row.struck_by_name),
      replaces: text(row.replaces),
      asaClass: num(row.asa_class),
      asaEmergency: flag(row.asa_emergency),
      airway: answers(row.airway),
      lastSolidsAt: text(row.last_solids_at),
      lastClearFluidsAt: text(row.last_clear_fluids_at),
      history: answers(row.history),
      plan: text(row.plan),
      consentNoted: flag(row.consent_noted),
      ready: flag(row.ready),
      note: text(row.note),
      onServer: receivedAt !== null,
    });
  }
  return byHappened(out);
}

/**
 * The patient's assessments as the screen lists them: the synced rows, with the ones the server
 * refused added back (they are kept apart, so a refused one is still read here).
 */
export function patientAssessments(rows: readonly Row[] | undefined, unsent: readonly UnsentChange[]): PhoneAssessmentRow[] {
  return assessmentRowsFrom(withUnsentRows(rows, unsent, TABLE));
}

export interface AssessmentsView {
  /** The newest one that is not struck: what the chart reads. */
  newest: PhoneAssessmentRow | null;
  /** Every other one, newest first: the struck ones a correction replaced. */
  earlier: PhoneAssessmentRow[];
}

/** The web section's choice (AnesthesiaSectionView): the shared rule picks the newest. */
export function assessmentsView(rows: readonly PhoneAssessmentRow[]): AssessmentsView {
  const newest = newestAssessment(rows);
  return { newest, earlier: byHappened(rows.filter((a) => a.id !== newest?.id)).reverse() };
}

/**
 * The mark beside an assessment the server does not have: "Waiting to sync" until it is sent,
 * or the refusal's mark. Null once the server has it. The words the rest of the record uses.
 */
export function assessmentSyncMark(row: Pick<PhoneAssessmentRow, 'id' | 'onServer'>, held: ReadonlyMap<string, UnsentChange>): string | null {
  const refused = held.get(row.id);
  if (refused) return unsentMark(refused.code);
  return row.onServer ? null : said(WAITING_TO_SYNC);
}

// --- The form ---

/**
 * The words only the phone's form has: a fasting time is picked on the phone's own date and
 * time wheels (a dialog on Android), where the web has a date-and-time field.
 */
export const FASTING_PICK = 'Pick a date and time';
export const FASTING_CHANGE = 'Change the date and time';
export const FASTING_CLEAR = 'Clear';
export const FASTING_CANCEL = 'Cancel';
export const FASTING_DONE = 'Done';
/** Said over the wheels: where they stand when opened is a place to start from, not an answer. */
export const FASTING_WHEELS_NOTE = 'Nothing is kept until you turn the wheels and tap Done.';
/** The Ready choice starts with neither picked; the record needs one of the two. */
export const READY_UNPICKED_NOTE = `Nothing picked is kept as "${NOT_READY_LABEL}".`;
/** The same sentence for the screen: the choice's word is the reader's. */
export const readyUnpickedNote = (): string => t('Nothing picked is kept as "{choice}".', { choice: recordWord(NOT_READY_LABEL) });
export const ASSESSMENT_BACK = 'Back';
export const ASSESSMENT_LOADING = 'Loading…';
export const ASSESSMENT_SEND_AGAIN = 'Send again';
export const ASSESSMENT_SENDING = 'Sending…';

/** Digits typed into the date field with the dashes put in: "20261219" reads "2026-12-19". */
export function typedDay(typed: string): string {
  const d = digitsOnly(typed).slice(0, 8);
  if (d.length > 6) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  if (d.length > 4) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return d;
}

/** Digits typed into the time field with the colon put in: "2200" reads "22:00". */
export function typedClock(typed: string): string {
  const d = digitsOnly(typed).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

/** The two typed fields as the draft keeps a fasting time. Both empty: nothing recorded. */
export function fastingInput(day: string, clock: string): string {
  return day === '' && clock === '' ? '' : `${day}T${clock}`;
}

/** A draft's fasting time back as the two fields (a correction starts from what was written). */
export function fastingParts(value: string): { day: string; clock: string } {
  const at = value.indexOf('T');
  return at === -1 ? { day: value, clock: '' } : { day: value.slice(0, at), clock: value.slice(at + 1, at + 6) };
}

/**
 * What will be kept, read back under the fields: a day and a time, or '' while unreadable.
 * `reader`: who reads it on this screen; left out, the record's own English.
 */
export function fastingReadBack(day: string, clock: string, reader?: I18n): string {
  const iso = localInputToIso(fastingInput(day, clock));
  return iso ? dayAndClock(iso, reader) : '';
}

/**
 * Where the wheels stand when they are opened: at the time the field holds, or, while it is
 * empty, at this phone's time to the minute. That is only a place to turn from: it is not
 * put in the field and nothing is kept from it (see FastingTimeField).
 */
export function wheelStart(value: string, nowMs: number): Date {
  const kept = localInputToIso(value);
  const start = new Date(kept ?? nowMs);
  start.setSeconds(0, 0);
  return start;
}

/** What a person picked on the wheels, as the draft keeps a fasting time: this phone's day and clock, to the minute. */
export function pickedInput(picked: Date): string {
  return isoToLocalInput(picked.toISOString());
}

/** Android asks in two dialogs: the day picked in the first with the clock picked in the second. */
export function dayWithClock(day: Date, clock: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.getHours(), clock.getMinutes(), 0, 0);
}

/** This device's day, `daysBack` days ago, as the date field takes it. Only for a button a person taps. */
export function dayInput(nowMs: number, daysBack = 0): string {
  const d = new Date(nowMs);
  d.setDate(d.getDate() - daysBack);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/**
 * Reads the form with the shared reader (the web's two checks, nothing more) and stamps this
 * phone as the device. An assessment may be saved half done.
 */
export function readPhoneAssessment(
  draft: AssessmentDraft,
  context: { id: string; patientId: string; caseId?: string | null; replaces?: string | null; nowMs: number; deviceId: string },
): { ok: true; value: AssessmentFormBody } | { ok: false; errors: string[] } {
  const read = readAssessmentDraft(draft, context);
  return read.ok ? { ok: true, value: { ...read.value, deviceId: context.deviceId } } : read;
}

// --- Writes ---

/**
 * The new row: the columns the upload sends to POST /api/anesthesia/assessments as they are
 * (services/powersync/anesthesiaUpload.ts). The server fills in what is its own to fill in.
 */
export function assessmentInsertStatement(body: AssessmentFormBody, author: Author): Statement {
  return insert(TABLE, body.id, {
    patient_id: body.patientId,
    case_id: body.caseId,
    happened_at: body.happenedAt,
    entered_at: body.enteredAt,
    author_id: author.id,
    author_name: author.name,
    device_id: body.deviceId,
    status: 'final',
    replaces: body.replaces,
    asa_class: body.asaClass,
    asa_emergency: body.asaEmergency ? 1 : 0,
    airway: JSON.stringify(body.airway),
    last_solids_at: body.lastSolidsAt,
    last_clear_fluids_at: body.lastClearFluidsAt,
    history: JSON.stringify(body.history),
    plan: body.plan,
    consent_noted: body.consentNoted ? 1 : 0,
    ready: body.ready ? 1 : 0,
    note: body.note,
  });
}

/** The strike of the assessment a correction replaces: it stays, marked. Never a delete. */
export function assessmentStrikeStatement(id: string, struckAt: string, struckByName: string): Statement {
  return {
    sql: `UPDATE ${TABLE} SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ? AND status != 'entered_in_error'`,
    params: ['entered_in_error', struckAt, struckByName, id],
  };
}

/** The assessment a new one replaces. `held`: the server never stored it, so its kept copy is struck. */
export interface ReplacedAssessment {
  id: string;
  held?: UnsentChange | null;
}

/**
 * Saving one assessment: the new row alone, or, for a correction, the new row and the strike of
 * the one it replaces, to run in one transaction.
 */
export function saveAssessmentStatements(body: AssessmentFormBody, author: Author, replaced?: ReplacedAssessment | null): Statement[] {
  const write = assessmentInsertStatement(body, author);
  if (!replaced) {
    if (body.replaces) throw new Error('A correction must name the assessment it replaces.');
    return [write];
  }
  if (body.replaces !== replaced.id) throw new Error('A correction must replace the assessment it was started from.');
  const strike = replaced.held
    ? patchHeldStatement(replaced.held, { status: 'entered_in_error', struck_at: body.enteredAt, struck_by_name: author.name })
    : assessmentStrikeStatement(replaced.id, body.enteredAt, author.name);
  return [write, strike];
}

// --- The two marks ---

/**
 * The marks are the server's: it reads the patient's status, the triage mark and the newest
 * assessment, and answers GET /api/anesthesia/clearance. The phone holds no copy of that rule.
 * So the marks show only from an answer read just now, and are left out, not guessed, when the
 * phone has no connection or holds an assessment the server has not stored yet.
 */
export const MARKS_NEED_CONNECTION =
  'The two marks before surgery are read from the server. They show here when this phone has a connection.';
export const MARKS_WAIT_FOR_UPLOAD =
  'An assessment on this phone is not on the server yet. The two marks show here once it is sent.';

/**
 * The triage mark's button (the owner's answer Q88), in the web chart's words letter for letter
 * (ClearanceMarks.tsx), so one row of the translators' list serves both apps.
 */
export const TRIAGE_MARK_GIVE = 'Mark triage cleared';
export const TRIAGE_MARK_TAKE_BACK = 'Take back the triage mark';
export const TRIAGE_MARK_WHY_HERE = 'Triage says so here, because the status waits for the anesthesia assessment.';
/** The web's words for a save that failed without a sentence from the server. */
export const TRIAGE_MARK_NOT_SAVED = 'The mark could not be saved.';
/** The server was not reached. The mark is never kept to send later. */
export const TRIAGE_MARK_NO_CONNECTION = 'No connection to the server. Nothing was sent, and nothing is kept to send later.';

/**
 * Whether the button is drawn: where the web draws it. The server's answer says the mark is
 * given by hand here (`triageMarkByHand`), and the shared helper the web uses says this kind of
 * account is offered it. That is a door, not a right: the server decides on every tap, and
 * its refusal is shown as it comes. Without an answer read just now there is no button.
 */
export function triageMarkOffered(marks: MarksToShow, accountType: string | null | undefined, isAdmin: boolean | null | undefined): boolean {
  return marks.kind === 'shown' && marks.clearance.triageMarkByHand === true && canGiveTriageMark(accountType, isAdmin);
}

/**
 * The fixed sentences above, marked for the list of texts. The constants stay English; a screen
 * draws them with `said()`. ("Waiting to sync" and the read-only sentence have their rows already.)
 */
export const ASSESSMENT_SENTENCES: readonly MessageDescriptor[] = [
  msg('Pick a date and time'),
  msg('Change the date and time'),
  msg('Clear'),
  msg('Cancel'),
  msg('Done'),
  msg('Nothing is kept until you turn the wheels and tap Done.'),
  msg('Back'),
  msg('Loading…'),
  msg('Send again'),
  msg('Sending…'),
  msg('The two marks before surgery are read from the server. They show here when this phone has a connection.'),
  msg('An assessment on this phone is not on the server yet. The two marks show here once it is sent.'),
  msg('Mark triage cleared'),
  msg('Take back the triage mark'),
  msg('Triage says so here, because the status waits for the anesthesia assessment.'),
  msg('The mark could not be saved.'),
  msg('No connection to the server. Nothing was sent, and nothing is kept to send later.'),
];

export type MarksToShow =
  | { kind: 'shown'; clearance: PatientClearanceResponse }
  | { kind: 'left_out'; why: string }
  | { kind: 'waiting' };

export function marksToShow(input: {
  /** The server's answer read in this visit of the screen, or null. */
  answer: PatientClearanceResponse | null;
  /** The last read did not get an answer. */
  failed: boolean;
  connected: boolean;
  /** An assessment of this patient is on the phone and not on the server. */
  unsentAssessment: boolean;
}): MarksToShow {
  if (input.unsentAssessment) return { kind: 'left_out', why: MARKS_WAIT_FOR_UPLOAD };
  if (!input.connected || input.failed) return { kind: 'left_out', why: MARKS_NEED_CONNECTION };
  return input.answer ? { kind: 'shown', clearance: input.answer } : { kind: 'waiting' };
}

/** Changes whenever an assessment of the patient is added, struck or stored by the server. */
export function assessmentsSignature(rows: readonly Pick<PhoneAssessmentRow, 'id' | 'status' | 'onServer'>[]): string {
  return rows.map((r) => `${r.id}:${r.status}:${r.onServer ? 1 : 0}`).join('|');
}

/** Is this the route's answer? Anything else is treated as no answer. */
export function isClearanceAnswer(body: unknown): body is PatientClearanceResponse {
  const b = body as Partial<PatientClearanceResponse> | null;
  return (
    !!b &&
    typeof b === 'object' &&
    typeof b.rule === 'string' &&
    Array.isArray(b.needed) &&
    Array.isArray(b.missing) &&
    !!b.triage &&
    typeof b.triage.cleared === 'boolean' &&
    !!b.anesthesia &&
    typeof b.anesthesia.ready === 'boolean'
  );
}
