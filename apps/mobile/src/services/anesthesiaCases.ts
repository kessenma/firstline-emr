// Docs: https://docs.firstline.care/clinicians/anesthesia/during/
// apps/mobile/src/services/anesthesiaCases.ts
// The one place that writes the anesthesia record's tables on the phone. Screens call these
// typed functions and never write SQL; the statements themselves come from the pure
// utils/anesthesia/rows.ts. Every write lands in the phone's local database first; PowerSync
// queues it and services/powersync/anesthesiaUpload.ts sends it to the server
// (docs/features/anesthesia/contract.md).
//
// Each function charts exactly what its caller passes in, stamped with who is charting, this
// device, the patient and both times. Nothing here creates an entry by itself, and nothing here
// deletes one: a wrong entry is struck and stays.
import { PowerSyncService } from './powersync/PowerSyncService';
import { TokenStorage } from './TokenStorage';
import { getDeviceId } from './deviceId';
import { newRecordId } from '../utils/anesthesia/ids';
import { isoAt, strikePatch } from '@firstline/shared/anesthesia';
import {
  chartingStatement,
  checklistStatement,
  controlledDrugStatement,
  correctionStatements,
  doseStatement,
  eventStatement,
  fluidStatement,
  handoffStatement,
  infusionStepStatement,
  readingStatement,
  recoveryStatement,
  signStatement,
  skippedStepsStatement,
  staffEndStatement,
  staffStatement,
  startCaseStatements,
  strikeStatement,
  type ControlledDrugValue,
  type DoseValue,
  type EntryStamp,
  type FluidValue,
  type HandoffValue,
  type InfusionStepValue,
  type PhoneCase,
  type PhoneEntryTable,
  type PhoneStaff,
  type Statement,
} from '../utils/anesthesia/rows';
import { RECOVERY_NOTE_KIND } from '../utils/anesthesia/after';
import { shortCaseStatements, type ShortStartValue } from '../utils/anesthesia/shortCase';
import { readPhoneAssessment, saveAssessmentStatements, type ReplacedAssessment } from '../utils/anesthesia/assessment';
import { NOTE_CASE_READS, PATIENT_ASSESSMENTS_SQL, type NoteCaseRows } from '../utils/anesthesia/readOnly';
import { authorOnCase, handoverHolder, staffChangeForHandover, takeOverHolder } from '../utils/anesthesia/charting';
import { patchHeldStatement, sendAgainStep, sendOrder, type UnsentChange } from '../utils/anesthesia/unsent';
import type {
  AssessmentDraft,
  Author,
  EntryBase,
  PauseKey,
  RoundValues,
  StaffPick,
  StartCaseValue,
  StepKind,
} from '@firstline/shared/anesthesia';

function database() {
  const db = PowerSyncService.getInstance().getDatabase();
  if (!db) throw new Error('The local database is not open yet.');
  return db;
}

async function run(statements: Statement[]): Promise<void> {
  await database().writeTransaction(async (tx) => {
    for (const s of statements) await tx.execute(s.sql, s.params as any[]);
  });
}

/**
 * The one read here, for "Fill from the case" in a procedure note: the rows of one case and
 * the patient's assessments, as this phone holds them at this moment. It writes nothing.
 */
export async function readCaseForNote(caseId: string, patientId: string): Promise<NoteCaseRows> {
  const db = database();
  const of = (sql: string, id: string) => db.getAll<Record<string, unknown>>(sql, [id]);
  const [caseRows, staff, events, doses, fluids, readings, checklists, assessments] = await Promise.all([
    of(NOTE_CASE_READS.case, caseId),
    of(NOTE_CASE_READS.staff, caseId),
    of(NOTE_CASE_READS.events, caseId),
    of(NOTE_CASE_READS.doses, caseId),
    of(NOTE_CASE_READS.fluids, caseId),
    of(NOTE_CASE_READS.readings, caseId),
    of(NOTE_CASE_READS.checklists, caseId),
    of(PATIENT_ASSESSMENTS_SQL, patientId),
  ]);
  return { case: caseRows, staff, events, doses, fluids, readings, checklists, assessments };
}

/** Who is signed in on this phone. */
export async function currentAuthor(): Promise<Author> {
  const user = TokenStorage.getUser() as { id?: string; firstName?: string; lastName?: string; email?: string } | null;
  const name = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.email || 'Unknown';
  return { id: user?.id ?? null, name, deviceId: await getDeviceId() };
}

/** The account signed in on this phone, or null. Read at once, for a hook that cannot wait. */
export function currentUserId(): string | null {
  const user = TokenStorage.getUser() as { id?: string } | null;
  return typeof user?.id === 'string' && user.id ? user.id : null;
}

const nowIso = () => new Date().toISOString();

/** What an entry needs to know about its case. */
export type CaseRef = Pick<
  PhoneCase,
  'id' | 'patientId' | 'status' | 'chartingUserId' | 'chartingUserName' | 'chartingDeviceId'
>;

/** A correction: the entry the new one replaces. */
export interface Replaces {
  table: PhoneEntryTable;
  id: string;
  /** Set when the entry being replaced is itself held (the server never stored it). */
  held?: UnsentChange | null;
}

async function stampFor(c: CaseRef, happenedAtMs: number, replaces?: Replaces | null): Promise<EntryStamp> {
  return {
    id: newRecordId(),
    caseId: c.id,
    patientId: c.patientId,
    happenedAt: isoAt(happenedAtMs),
    author: authorOnCase(await currentAuthor(), c),
    nowIso: nowIso(),
    replaces: replaces?.id ?? null,
    // After Sign record every new entry is an addendum (contract, "A signed case").
    addendum: c.status === 'signed',
  };
}

/** Runs one entry's insert: on its own, or with the strike of the entry it corrects. */
async function chart(table: PhoneEntryTable, stamp: EntryStamp, write: Statement, replaces?: Replaces | null, more: Statement[] = []): Promise<void> {
  if (replaces && replaces.table !== table) throw new Error('A correction must be the same kind of entry.');
  if (!replaces) return run([write, ...more]);
  const [insertNew, strikeOld] = correctionStatements(table, replaces.id, write, stamp);
  // An entry the server never stored is struck on its held copy.
  const strike = replaces.held
    ? patchHeldStatement(replaces.held, { status: 'entered_in_error', struck_at: stamp.nowIso, struck_by_name: stamp.author.name })
    : strikeOld;
  await run([insertNew, strike, ...more]);
}

/**
 * Saves the assessment before anesthesia as the form holds it: one new row in the phone's own
 * table, which PowerSync queues for upload, so it works without a connection. Read with the
 * shared reader first; what it refuses is answered, and nothing is written.
 *
 * `replaced`: the assessment this one corrects. It stays, struck with this one's time and
 * author, in the same transaction. Nothing is deleted or overwritten.
 */
export async function saveAssessment(
  patientId: string,
  draft: AssessmentDraft,
  replaced?: (ReplacedAssessment & { caseId: string | null }) | null,
): Promise<{ ok: true; id: string } | { ok: false; errors: string[] }> {
  const author = await currentAuthor();
  const read = readPhoneAssessment(draft, {
    id: newRecordId(),
    patientId,
    caseId: replaced?.caseId ?? null,
    replaces: replaced?.id ?? null,
    nowMs: Date.now(),
    deviceId: author.deviceId,
  });
  if (!read.ok) return read;
  await run(saveAssessmentStatements(read.value, author, replaced));
  return { ok: true, id: read.value.id };
}

/**
 * Starts a case on a patient. Returns the new case's id. This phone charts it from now on.
 * `missionId`: the mission the start form settled on (the one the patient is planned on, or the
 * person's pick); null or left out, the case has no mission. It is set here once and never changed.
 */
export async function startCase(patientId: string, value: StartCaseValue, missionId?: string | null): Promise<string> {
  const caseId = newRecordId();
  await run(
    startCaseStatements({
      caseId,
      patientId,
      value,
      author: await currentAuthor(),
      nowIso: nowIso(),
      newId: newRecordId,
      missionId,
    }),
  );
  return caseId;
}

/**
 * Starts a short case on a patient (round 2): the case and the start time the person confirmed,
 * and nothing else. `missionId` is the mission the start form settled on, as for a case started
 * from a chart (`startCase`); null or left out, the row names none. Returns the new case's id.
 * Works without a connection like every write here.
 */
export async function startShortCase(patientId: string, value: ShortStartValue, startAtMs: number, missionId?: string | null): Promise<string> {
  const caseId = newRecordId();
  await run(
    shortCaseStatements({
      caseId,
      patientId,
      value,
      startAtIso: isoAt(startAtMs),
      missionId,
      author: await currentAuthor(),
      nowIso: nowIso(),
      newId: newRecordId,
    }),
  );
  return caseId;
}

/**
 * A step, a note or "Call for help", at `happenedAtMs` (now, or back-timed with Earlier…).
 * "Anesthesia end" also moves the case to recovery.
 */
export async function addEvent(
  c: CaseRef,
  kind: StepKind | 'note' | 'help_called',
  happenedAtMs: number,
  detail?: string | null,
  replaces?: Replaces | null,
): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('events', stamp, eventStatement(stamp, { kind, detail }), replaces, kind === 'anesthesia_end' ? [recoveryStatement(c.id)] : []);
}

/** The short note after the case: "Complication: no", or "Complication: yes. …". */
export async function addRecoveryNote(c: CaseRef, detail: string, happenedAtMs: number): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs);
  await chart('events', stamp, eventStatement(stamp, { kind: RECOVERY_NOTE_KIND, detail }));
}

export async function addDose(c: CaseRef, value: DoseValue, happenedAtMs: number, replaces?: Replaces | null): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('doses', stamp, doseStatement(stamp, value), replaces);
}

export async function addFluid(c: CaseRef, value: FluidValue, happenedAtMs: number, replaces?: Replaces | null): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('fluids', stamp, fluidStatement(stamp, value), replaces);
}

/**
 * One step of a drip: its start, a change of rate, or its stop. Saved on the phone like a
 * dose and uploaded after its case. The value is written as the person entered it.
 */
export async function addInfusionStep(c: CaseRef, value: InfusionStepValue, happenedAtMs: number, replaces?: Replaces | null): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('infusionSteps', stamp, infusionStepStatement(stamp, value), replaces);
}

/**
 * Where the patient went after the case and who took over. A wrong one is struck and replaced
 * (`replaces`); on a signed record nothing is struck and the new entry is a late entry.
 */
export async function addHandoff(c: CaseRef, value: HandoffValue, happenedAtMs: number, replaces?: Replaces | null): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('handoffs', stamp, handoffStatement(stamp, value), replaces);
}

export async function addRound(c: CaseRef, values: RoundValues, happenedAtMs: number, replaces?: Replaces | null): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs, replaces);
  await chart('readings', stamp, readingStatement(stamp, values), replaces);
}

export async function saveChecklistPause(
  c: CaseRef,
  pause: PauseKey,
  answers: Record<string, string>,
  happenedAtMs: number,
): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs);
  await chart('checklists', stamp, checklistStatement(stamp, { pause, answers }));
}

/** One line of the controlled-drug log: what was drawn up, what was wasted, who witnessed it. */
export async function addControlledDrug(c: CaseRef, value: ControlledDrugValue, happenedAtMs: number): Promise<void> {
  const stamp = await stampFor(c, happenedAtMs);
  await chart('controlledDrugs', stamp, controlledDrugStatement(stamp, value));
}

/**
 * A strike: the entry is struck through and kept. Throws with the reason when it can't be.
 * `held`: the entry is one the server never stored, so its held copy is struck.
 */
export async function strikeEntry(
  table: PhoneEntryTable,
  entry: Pick<EntryBase, 'id' | 'status'>,
  caseSigned: boolean,
  held?: UnsentChange | null,
): Promise<void> {
  const author = await currentAuthor();
  const plan = strikePatch(entry, author.name, nowIso(), caseSigned);
  if (!plan.ok) throw new Error(plan.error);
  await run([
    held
      ? patchHeldStatement(held, { status: plan.patch.status, struck_at: plan.patch.struckAt, struck_by_name: plan.patch.struckByName })
      : strikeStatement(table, entry.id, plan.patch),
  ]);
}

/**
 * The steps the person chose to skip. For a case the server refused (it is only on this phone)
 * the list is kept with the held case, so it goes along when the case is sent again.
 */
export async function setSkippedSteps(caseId: string, steps: readonly StepKind[], heldCase?: UnsentChange | null): Promise<void> {
  await run([
    heldCase
      ? patchHeldStatement(heldCase, { skipped_steps: JSON.stringify(steps) })
      : skippedStepsStatement(caseId, steps),
  ]);
}

/** Sign record. The signature uploads as a change of the case, before that batch's entries. */
export async function signCase(caseId: string): Promise<void> {
  await run([signStatement(caseId, await currentAuthor(), nowIso())]);
}

/**
 * This account takes charting on this phone: opening a case nobody charts yet, or "Take over
 * charting" from someone else. The server records a take-over as an event; it never refuses.
 */
export async function takeCharting(caseId: string): Promise<void> {
  await run([chartingStatement(caseId, takeOverHolder(await currentAuthor()), nowIso())]);
}

/**
 * A handover: `incoming` charts from now on. One change of the case (the server writes the one
 * event that records it), and, when the person handing over is the case's anesthesia provider
 * or watcher, their staff row ends and the incoming person's begins.
 */
export async function handOverCharting(c: PhoneCase, staff: readonly PhoneStaff[], incoming: StaffPick): Promise<void> {
  const me = await currentAuthor();
  const at = nowIso();
  const statements: Statement[] = [chartingStatement(c.id, handoverHolder(incoming, me), at)];
  const change = staffChangeForHandover(c, staff);
  if (change.closeId && change.role) {
    statements.push(staffEndStatement(change.closeId, at));
    statements.push(
      staffStatement({
        id: newRecordId(),
        caseId: c.id,
        patientId: c.patientId,
        userId: incoming.userId,
        name: incoming.name.trim(),
        role: change.role,
        author: me,
        nowIso: at,
      }),
    );
  }
  await run(statements);
}

/**
 * Sends held changes again: each goes back into its synced table, which queues it for upload,
 * and leaves the held table. A new row the synced table already has is only released; a change
 * whose row is not on this phone stays held. Returns how many were sent.
 */
export async function sendUnsentAgain(unsent: readonly UnsentChange[], options: { asLateEntry?: boolean } = {}): Promise<number> {
  let sent = 0;
  await database().writeTransaction(async (tx) => {
    for (const u of sendOrder(unsent)) {
      const step = sendAgainStep(u, options);
      if (!step) continue;
      const found = await tx.getAll<{ id: string }>(step.exists.sql, step.exists.params as any[]);
      const there = found.length > 0;
      if (u.op === 'PUT') {
        if (!there) await tx.execute(step.write.sql, step.write.params as any[]);
      } else {
        if (!there) continue;
        await tx.execute(step.write.sql, step.write.params as any[]);
      }
      await tx.execute(step.release.sql, step.release.params as any[]);
      sent += 1;
    }
  });
  return sent;
}
