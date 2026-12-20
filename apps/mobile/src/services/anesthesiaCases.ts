// apps/mobile/src/services/anesthesiaCases.ts
// The one place that writes the anesthesia prototype's local-only tables. Screens call these
// typed functions and never write SQL; the statements themselves come from the pure
// utils/anesthesia/rows.ts. Every write lands in the phone's local database only: the tables are
// `localOnly`, so PowerSync neither queues nor uploads them.
//
// Each function charts exactly what its caller passes in, stamped with who is signed in, this
// device and both times. Nothing here creates an entry by itself.
import DeviceInfo from 'react-native-device-info';
import { PowerSyncService } from './powersync/PowerSyncService';
import { TokenStorage } from './TokenStorage';
import { generateUUID } from '../utils/uuid';
import { isoAt } from '@firstline/shared/anesthesia';
import { strikePatch } from '@firstline/shared/anesthesia';
import {
  checklistStatement,
  doseStatement,
  eventStatement,
  fluidStatement,
  readingStatement,
  signStatement,
  skippedStepsStatement,
  startCaseStatements,
  strikeStatement,
  type DoseValue,
  type Statement,
} from '../utils/anesthesia/rows';
import type { RoundValues } from '@firstline/shared/anesthesia';
import type { StartCaseValue } from '@firstline/shared/anesthesia';
import type { EntryTable } from '@firstline/shared/anesthesia';
import type { Author, EntryBase, EventKind, FluidKind, PauseKey, StepKind } from '@firstline/shared/anesthesia';

async function run(statements: Statement[]): Promise<void> {
  const db = PowerSyncService.getInstance().getDatabase();
  if (!db) throw new Error('The local database is not open yet.');
  await db.writeTransaction(async (tx) => {
    for (const s of statements) await tx.execute(s.sql, s.params);
  });
}

let cachedDeviceId: string | null = null;

async function deviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    cachedDeviceId = await DeviceInfo.getUniqueId();
  } catch {
    cachedDeviceId = 'unknown-device';
  }
  return cachedDeviceId;
}

/** Who is signed in on this phone, for the stamp on each entry. */
export async function currentAuthor(): Promise<Author> {
  const user = TokenStorage.getUser() as { id?: string; firstName?: string; lastName?: string; email?: string } | null;
  const name = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.email || 'Unknown';
  return { id: user?.id ?? null, name, deviceId: await deviceId() };
}

const nowIso = () => new Date().toISOString();

/** Starts a case on a patient. Returns the new case's id. */
export async function startCase(patientId: string, value: StartCaseValue): Promise<string> {
  const caseId = generateUUID();
  await run(
    startCaseStatements({
      caseId,
      patientId,
      value,
      author: await currentAuthor(),
      nowIso: nowIso(),
      newId: generateUUID,
    }),
  );
  return caseId;
}

/** A step, a note or "Call for help", at `happenedAtMs` (now, or back-timed with Earlier…). */
export async function addEvent(caseId: string, kind: EventKind, happenedAtMs: number, detail?: string | null): Promise<void> {
  await run([
    eventStatement({
      id: generateUUID(), caseId, kind, detail, happenedAt: isoAt(happenedAtMs), author: await currentAuthor(), nowIso: nowIso(),
    }),
  ]);
}

export async function addDose(caseId: string, value: DoseValue, happenedAtMs: number): Promise<void> {
  await run([
    doseStatement({
      id: generateUUID(), caseId, value, happenedAt: isoAt(happenedAtMs), author: await currentAuthor(), nowIso: nowIso(),
    }),
  ]);
}

export async function addFluid(
  caseId: string,
  value: { kind: FluidKind; volumeMl: number; label: string | null },
  happenedAtMs: number,
): Promise<void> {
  await run([
    fluidStatement({
      id: generateUUID(), caseId, ...value, happenedAt: isoAt(happenedAtMs), author: await currentAuthor(), nowIso: nowIso(),
    }),
  ]);
}

export async function addRound(caseId: string, values: RoundValues, happenedAtMs: number): Promise<void> {
  await run([
    readingStatement({
      id: generateUUID(), caseId, values, happenedAt: isoAt(happenedAtMs), author: await currentAuthor(), nowIso: nowIso(),
    }),
  ]);
}

export async function saveChecklistPause(
  caseId: string,
  pause: PauseKey,
  answers: Record<string, string>,
  happenedAtMs: number,
): Promise<void> {
  await run([
    checklistStatement({
      id: generateUUID(), caseId, pause, answers, happenedAt: isoAt(happenedAtMs), author: await currentAuthor(), nowIso: nowIso(),
    }),
  ]);
}

/** A correction: the entry is struck through and kept. Throws with the reason when it can't be. */
export async function strikeEntry(
  table: EntryTable,
  entry: Pick<EntryBase, 'id' | 'status'>,
  caseSigned: boolean,
): Promise<void> {
  const author = await currentAuthor();
  const plan = strikePatch(entry, author.name, nowIso(), caseSigned);
  if (!plan.ok) throw new Error(plan.error);
  await run([strikeStatement(table, entry.id, plan.patch)]);
}

export async function setSkippedSteps(caseId: string, steps: readonly StepKind[]): Promise<void> {
  await run([skippedStepsStatement(caseId, steps, nowIso())]);
}

/** The pretend "Sign record": marks the case signed on this phone. */
export async function signCase(caseId: string): Promise<void> {
  await run([signStatement(caseId, await currentAuthor(), nowIso())]);
}
