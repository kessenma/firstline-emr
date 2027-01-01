// lib/anesthesia/round2Cases.ts
// What the second round adds to the record's case routes
// (docs/features/anesthesia/round-2/contract.md, Routes): the kind of a case on every case row
// the routes send, the drip entries and handoffs of a case beside its first-round entries, and
// the day a short case is listed under.
//
// The first round's readers in service.ts (listCases, getCaseRecord) answer what they answered
// before; these add to their answers, so nothing that reads an old case reads it differently.
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  caseKindOf,
  isShortCase,
  shortCaseKindOf,
  type CaseCreateInput,
  type CaseRecordResponse,
  type SurgicalCaseInput,
  type SurgicalCaseRow,
} from "@firstline/shared/anesthesia";
import { scopeKeyOf, todayIn } from "@firstline/shared/my-cases";
import { missionCaseSettings, missions, patients, surgicalCases, type SurgicalCase } from "@/db/schema";
import { toCaseRow } from "./rows";
import { getCaseRecord, listEntries, type AnesthesiaDbOrTx } from "./service";

type KindColumns = Pick<SurgicalCase, "kind" | "shortKind">;

/** A case row as the routes send it: the first round's fields and the kind. */
export function withKind(row: SurgicalCaseRow, c: KindColumns): SurgicalCaseRow {
  return { ...row, kind: caseKindOf(c.kind), shortKind: shortCaseKindOf(c) };
}

/** A patient's cases, newest first, each with its kind. */
export async function listCasesWithKind(handle: AnesthesiaDbOrTx, patientId: string): Promise<SurgicalCaseRow[]> {
  const rows = await handle
    .select()
    .from(surgicalCases)
    .where(eq(surgicalCases.patientId, patientId))
    .orderBy(desc(surgicalCases.createdAt), desc(surgicalCases.id));
  return rows.map((r) => withKind(toCaseRow(r), r));
}

/** The kind of the cases with these ids. */
async function kindsOf(handle: AnesthesiaDbOrTx, ids: readonly string[]): Promise<Map<string, KindColumns>> {
  if (ids.length === 0) return new Map();
  const rows = await handle
    .select({ id: surgicalCases.id, kind: surgicalCases.kind, shortKind: surgicalCases.shortKind })
    .from(surgicalCases)
    .where(inArray(surgicalCases.id, [...ids]));
  return new Map(rows.map((r) => [r.id, r]));
}

/** A case row a write answered, with its kind. */
export async function caseRowWithKind(handle: AnesthesiaDbOrTx, row: SurgicalCaseRow): Promise<SurgicalCaseRow> {
  const kind = (await kindsOf(handle, [row.id])).get(row.id);
  return kind ? withKind(row, kind) : row;
}

/** Everything on one case: the first round's record, the case's kind, its drips and handoffs. */
export async function getCaseRecordRound2(handle: AnesthesiaDbOrTx, caseId: string): Promise<CaseRecordResponse | null> {
  const record = await getCaseRecord(handle, caseId);
  if (!record) return null;
  const [infusionSteps, handoffs] = await Promise.all([
    listEntries(handle, "case_infusion_steps", { caseId }),
    listEntries(handle, "case_handoffs", { caseId }),
  ]);
  return { ...record, case: await caseRowWithKind(handle, record.case), infusionSteps, handoffs };
}

/**
 * The day and the mission a short case is listed under (plan D9): the day it was made, on the
 * clock of its mission's case list, and its patient's mission when the body names none. Null for
 * an operation, and for a patient the server does not have (the service answers that).
 */
export async function shortCaseDayFor(
  handle: AnesthesiaDbOrTx,
  input: SurgicalCaseInput | CaseCreateInput,
): Promise<{ plannedOn: string; missionId: string | null } | undefined> {
  if (!isShortCase(input as { kind?: unknown })) return undefined;
  const [patient] = await handle
    .select({ missionId: patients.missionId, demoSpace: patients.demoSpace })
    .from(patients)
    .where(eq(patients.id, input.patientId))
    .limit(1);
  if (!patient) return undefined;
  let missionId: string | null = null;
  for (const candidate of [input.missionId, patient.missionId]) {
    if (!candidate || missionId) continue;
    const [m] = await handle.select({ id: missions.id }).from(missions).where(eq(missions.id, candidate)).limit(1);
    if (m) missionId = m.id;
  }
  // The list's clock is the mission's case settings', in the patient's demo space; none: UTC.
  const settings = await handle
    .select({ timeZone: missionCaseSettings.timeZone, demoSpace: missionCaseSettings.demoSpace })
    .from(missionCaseSettings)
    .where(and(eq(missionCaseSettings.scopeKey, scopeKeyOf(missionId))));
  const mine = settings.find((s) => (s.demoSpace ?? null) === (patient.demoSpace ?? null));
  return { plannedOn: todayIn(mine?.timeZone ?? null, new Date(input.createdAt)), missionId };
}
