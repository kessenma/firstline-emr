// lib/anesthesia/service.ts
// The one place that reads and writes the anesthesia record's tables
// (docs/features/anesthesia/contract.md). Routes, the phone's uploads and the end-to-end script
// all go through it. The rules it applies are pure functions in @firstline/shared/anesthesia
// (rules.ts): append-only entries, a signed case takes addenda only, one charting user and
// device at a time with a take-over recorded rather than refused.
//
// Every function takes the app's `db` or an open transaction; given `db`, a write opens its own
// transaction and locks the case row, so two uploads to one case never interleave.
//
// Nothing here deletes a row, and nothing works out a dose: doses are stored as typed.

import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import {
  anesthesiaAssessments,
  anesthesiaListChanges,
  caseChecklist,
  caseControlledDrugs,
  caseDoses,
  caseEvents,
  caseFluids,
  caseHandoffs,
  caseInfusionSteps,
  caseReadings,
  caseStaff,
  caseTemplates,
  drugList,
  laLimitTables,
  missions,
  patientEncounters,
  patients,
  surgicalCases,
  users,
  type SurgicalCase,
} from "@/db/schema";
import {
  NOBODY_CHARTING,
  UNSTRIKE_MESSAGE,
  caseStatusRefusal,
  chartingEffectOfEntry,
  chartingEffectOfPatch,
  patchChangesCharting,
  signedCaseRefusal,
  drugButtonProblem,
  listChangeKind,
  signedStrikeRefusal,
  unknownDrugButtons,
  type AnesthesiaErrorBody,
  type AnesthesiaErrorCode,
  type LeadEditableList,
  type ListChangeByAs,
  type AssessmentInput,
  type CaseCreateInput,
  type CaseHandoffInput,
  type CaseInfusionStepInput,
  type CaseRecordResponse,
  type CaseStaffInput,
  type CaseTemplateInput,
  type CaseTemplateRow,
  type ChartingEffect,
  type ChartingHolder,
  type DrugListInput,
  type DrugListRow,
  type EntryInputBase,
  type EntryPatch,
  type LimitTableChoiceInput,
  type LimitTableChoiceRow,
  type ServerEntryInputByTable as EntryInputByTable,
  type ServerEntryRowByTable as EntryRowByTable,
  type ServerEntryTableName as EntryTableName,
  type SurgicalCaseInput,
  type SurgicalCasePatch,
  type SurgicalCaseRow,
} from "@firstline/shared/anesthesia";
import { derivedUuid } from "@/lib/fhir/ids";
import {
  toAssessmentRow,
  toCaseRow,
  toChecklistRow,
  toControlledDrugRow,
  toDoseRow,
  toDrugRow,
  toEventRow,
  toFluidRow,
  toLimitChoiceRow,
  toReadingRow,
  toStaffRow,
  toTemplateRow,
} from "./rows";
import { toHandoffRow, toInfusionStepRow } from "./round2Rows";

type AppDb = typeof appDb;
export type AnesthesiaTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
export type AnesthesiaDbOrTx = AppDb | AnesthesiaTx;

/** The signed-in account a write is made for. `name` is looked up when left out. */
export interface AnesthesiaActor {
  id: string;
  name?: string | null;
}

export class AnesthesiaError extends Error {
  constructor(
    public readonly code: AnesthesiaErrorCode,
    message: string,
    public readonly details?: string[],
    /** What the refusal carries beside its sentence (the open request, who changed a row). */
    public readonly more?: Omit<AnesthesiaErrorBody, "error" | "code" | "details">,
  ) {
    super(message);
    this.name = "AnesthesiaError";
  }
}

const invalid = (message: string) => new AnesthesiaError("invalid", "Invalid request", [message]);
const CASE_NOT_FOUND = "No such case.";

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function isTx(handle: AnesthesiaDbOrTx): handle is AnesthesiaTx {
  return typeof (handle as { rollback?: unknown }).rollback === "function";
}

async function inTx<T>(handle: AnesthesiaDbOrTx, fn: (tx: AnesthesiaTx) => Promise<T>): Promise<T> {
  if (isTx(handle)) return fn(handle);
  return (handle as AppDb).transaction(fn);
}

const personName = (u: { firstName: string | null; lastName: string | null; email: string | null }) =>
  `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email || null;

async function userName(tx: AnesthesiaDbOrTx, userId: string): Promise<string | null> {
  const [u] = await tx
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u ? personName(u) : null;
}

async function actorName(tx: AnesthesiaDbOrTx, actor: AnesthesiaActor): Promise<string> {
  const given = actor.name?.trim();
  return given || (await userName(tx, actor.id)) || "Unknown";
}

async function userExists(tx: AnesthesiaDbOrTx, userId: string): Promise<boolean> {
  const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  return !!u;
}

/** The case, locked until the transaction ends. */
async function lockCase(tx: AnesthesiaTx, caseId: string): Promise<SurgicalCase | null> {
  const [row] = await tx.select().from(surgicalCases).where(eq(surgicalCases.id, caseId)).for("update").limit(1);
  return row ?? null;
}

function holderOf(c: SurgicalCase): ChartingHolder {
  if (!c.chartingDeviceId && !c.chartingSince) return NOBODY_CHARTING;
  return {
    userId: c.chartingUserId,
    userName: c.chartingUserName,
    deviceId: c.chartingDeviceId,
    since: c.chartingSince ? c.chartingSince.toISOString() : null,
  };
}

const signFacts = (c: SurgicalCase) => ({ status: c.status, signedAt: c.signedAt ? c.signedAt.toISOString() : null });

/**
 * Applies what a write means for who is charting: moves the case's charting fields and, for a
 * handover or a take-over, writes the event that records it. `eventKey` makes the event's id,
 * so the same write sent twice records it once.
 */
async function applyChartingEffect(
  tx: AnesthesiaTx,
  c: SurgicalCase,
  effect: ChartingEffect,
  by: { id: string; name: string; deviceId: string },
  eventKey: string,
): Promise<void> {
  if (effect.kind === "none") return;
  const since = effect.holder.since ? new Date(effect.holder.since) : new Date();
  await tx
    .update(surgicalCases)
    .set({
      chartingUserId: effect.holder.userId,
      chartingUserName: effect.holder.userName,
      chartingDeviceId: effect.holder.deviceId,
      chartingSince: since,
      updatedAt: new Date(),
    })
    .where(eq(surgicalCases.id, c.id));
  if (effect.kind === "start") return;
  await tx
    .insert(caseEvents)
    .values({
      id: derivedUuid(`anesthesia-charting:${eventKey}`),
      caseId: c.id,
      patientId: c.patientId,
      happenedAt: since,
      enteredAt: since,
      authorId: by.id,
      authorName: by.name,
      deviceId: by.deviceId,
      kind: effect.eventKind,
      detail: effect.detail,
    })
    .onConflictDoNothing();
}

// ---------------------------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------------------------

export async function getCase(handle: AnesthesiaDbOrTx, caseId: string): Promise<SurgicalCase | null> {
  const [row] = await handle.select().from(surgicalCases).where(eq(surgicalCases.id, caseId)).limit(1);
  return row ?? null;
}

/** A patient's cases, newest first. */
export async function listCases(handle: AnesthesiaDbOrTx, patientId: string): Promise<SurgicalCaseRow[]> {
  const rows = await handle
    .select()
    .from(surgicalCases)
    .where(eq(surgicalCases.patientId, patientId))
    .orderBy(desc(surgicalCases.createdAt), desc(surgicalCases.id));
  return rows.map(toCaseRow);
}

/** Is this account named on the case: its maker, its charting user, or on its staff? */
export async function isOnCase(handle: AnesthesiaDbOrTx, c: SurgicalCase, userId: string): Promise<boolean> {
  if (c.createdById === userId || c.chartingUserId === userId) return true;
  const [row] = await handle
    .select({ id: caseStaff.id })
    .from(caseStaff)
    .where(and(eq(caseStaff.caseId, c.id), eq(caseStaff.userId, userId), eq(caseStaff.status, "final")))
    .limit(1);
  return !!row;
}

/**
 * Starts a case. Retry-safe: an id the server already has for this patient answers that case
 * unchanged. The person who starts a running case is its first charting user.
 */
export async function createCase(
  handle: AnesthesiaDbOrTx,
  input: SurgicalCaseInput | CaseCreateInput,
  actor: AnesthesiaActor,
  /** Round 2: the day a short case is listed under (the route works it out; see round2Cases.ts). */
  shortCaseDay?: { plannedOn: string; missionId: string | null },
): Promise<{ case: SurgicalCaseRow; created: boolean }> {
  return inTx(handle, async (tx) => {
    const existing = await lockCase(tx, input.id);
    if (existing) {
      if (existing.patientId !== input.patientId) {
        throw new AnesthesiaError("id_conflict", "This case id belongs to another patient.");
      }
      return { case: toCaseRow(existing), created: false };
    }
    const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, input.patientId)).limit(1);
    if (!patient) throw new AnesthesiaError("not_found", "Patient Not Found");

    // A visit or mission the server doesn't have is left out rather than failing the case.
    let encounterId: string | null = null;
    if (input.encounterId) {
      const [enc] = await tx
        .select({ patientId: patientEncounters.patientId })
        .from(patientEncounters)
        .where(eq(patientEncounters.id, input.encounterId))
        .limit(1);
      if (enc && enc.patientId !== input.patientId) throw invalid("encounterId belongs to another patient.");
      if (enc) encounterId = input.encounterId;
    }
    let missionId: string | null = null;
    if (input.missionId) {
      const [m] = await tx.select({ id: missions.id }).from(missions).where(eq(missions.id, input.missionId)).limit(1);
      if (m) missionId = input.missionId;
    }
    // Round 2 (plan D9): a short case is anesthesia work outside an operation. Its kind is set
    // here and never changes; it is listed under the day it was made, on its patient's mission.
    const short = "kind" in input && input.kind === "short";
    if (short && !missionId && shortCaseDay) missionId = shortCaseDay.missionId;

    const name = input.createdByName ?? (await actorName(tx, actor));
    const createdAt = new Date(input.createdAt);
    const charting =
      input.status === "running"
        ? { chartingUserId: actor.id, chartingUserName: name, chartingDeviceId: input.deviceId, chartingSince: createdAt }
        : {};
    const [row] = await tx
      .insert(surgicalCases)
      .values({
        id: input.id,
        patientId: input.patientId,
        encounterId,
        missionId,
        hospital: input.hospital,
        operation: input.operation,
        staffingMode: input.staffingMode,
        technique: input.technique,
        templateKey: input.templateKey,
        monitors: input.monitors,
        skippedSteps: input.skippedSteps,
        noSeparateWatcher: input.noSeparateWatcher,
        status: input.status,
        // My cases round 2 (Q38): a case made running started then.
        ...(input.status === "running" ? { startedAt: createdAt } : {}),
        ...(short
          ? { kind: "short" as const, shortKind: (input as CaseCreateInput).shortKind, plannedOn: shortCaseDay?.plannedOn ?? null }
          : {}),
        createdAt,
        createdById: actor.id,
        createdByName: name,
        deviceId: input.deviceId,
        ...charting,
      })
      .returning();
    return { case: toCaseRow(row), created: true };
  });
}

/**
 * Changes what may change on a case: skipped steps, a forward status (with the signature), the
 * visit link, and who is charting. A signed case stays as it is: a change sent again, or one that
 * arrives late, answers the case unchanged.
 */
export async function updateCase(
  handle: AnesthesiaDbOrTx,
  caseId: string,
  patch: SurgicalCasePatch,
  actor: AnesthesiaActor,
): Promise<{ case: SurgicalCaseRow }> {
  return inTx(handle, async (tx) => {
    const c = await lockCase(tx, caseId);
    if (!c) throw new AnesthesiaError("not_found", CASE_NOT_FOUND);
    if (c.status === "signed") return { case: toCaseRow(c) };

    const set: Partial<typeof surgicalCases.$inferInsert> = {};
    if (patch.status && patch.status !== c.status) {
      const refusal = caseStatusRefusal(c.status, patch.status);
      if (refusal) throw new AnesthesiaError("status_order", refusal);
    }
    if (patch.skippedSteps) set.skippedSteps = patch.skippedSteps;
    if (patch.encounterId !== undefined) {
      if (patch.encounterId === null) set.encounterId = null;
      else {
        const [enc] = await tx
          .select({ patientId: patientEncounters.patientId })
          .from(patientEncounters)
          .where(eq(patientEncounters.id, patch.encounterId))
          .limit(1);
        if (!enc || enc.patientId !== c.patientId) throw invalid("encounterId is not a visit of this patient.");
        set.encounterId = patch.encounterId;
      }
    }

    const name = await actorName(tx, actor);
    if (patchChangesCharting(patch)) {
      const current = holderOf(c);
      const userId = patch.chartingUserId !== undefined ? patch.chartingUserId : current.userId;
      if (userId && userId !== current.userId && !(await userExists(tx, userId))) {
        throw invalid("chartingUserId is not an account on this server.");
      }
      const next: ChartingHolder = {
        userId,
        userName: patch.chartingUserName ?? (userId && userId !== current.userId ? await userName(tx, userId) : current.userName),
        deviceId: patch.chartingDeviceId ?? current.deviceId ?? patch.deviceId ?? null,
        since: patch.chartingSince ?? null,
      };
      if (!next.deviceId) throw invalid("chartingDeviceId is needed: nobody is charting this case yet.");
      const effect = chartingEffectOfPatch({
        caseStatus: c.status,
        holder: current,
        requester: { userId: actor.id, deviceId: patch.deviceId ?? null },
        next,
      });
      await applyChartingEffect(
        tx,
        c,
        effect,
        { id: actor.id, name, deviceId: patch.deviceId ?? next.deviceId },
        `${c.id}:${next.since}`,
      );
    }

    if (patch.status && patch.status !== c.status) {
      set.status = patch.status;
      if (patch.status === "signed") {
        set.signedAt = new Date(patch.signedAt as string);
        set.signedById = actor.id;
        set.signedByName = patch.signedByName ?? name;
      }
      // My cases round 2 (Q38): when the case ran, set once and never moved. A case that skips
      // `running` (planned straight to recovery) gets no start; durations leave it out.
      const now = new Date();
      if (patch.status === "running" && !c.startedAt) set.startedAt = now;
      if ((patch.status === "recovery" || patch.status === "signed") && !c.endedAt && c.startedAt) {
        set.endedAt = patch.status === "signed" && c.status === "running" ? set.signedAt! : now;
      }
    }
    if (Object.keys(set).length > 0) {
      await tx.update(surgicalCases).set({ ...set, updatedAt: new Date() }).where(eq(surgicalCases.id, c.id));
    }
    const [fresh] = await tx.select().from(surgicalCases).where(eq(surgicalCases.id, c.id)).limit(1);
    return { case: toCaseRow(fresh) };
  });
}

// ---------------------------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------------------------

/** The entry tables that share the entry columns (everything but staff and assessments). */
const CHARTED = {
  case_events: { table: caseEvents, toRow: toEventRow },
  case_doses: { table: caseDoses, toRow: toDoseRow },
  case_fluids: { table: caseFluids, toRow: toFluidRow },
  case_readings: { table: caseReadings, toRow: toReadingRow },
  case_checklist: { table: caseChecklist, toRow: toChecklistRow },
  case_controlled_drugs: { table: caseControlledDrugs, toRow: toControlledDrugRow },
  // Round 2: drips and the handoff after a case. The same entry columns, the same rules.
  case_infusion_steps: { table: caseInfusionSteps, toRow: toInfusionStepRow },
  case_handoffs: { table: caseHandoffs, toRow: toHandoffRow },
} as const;

type ChartedTableName = keyof typeof CHARTED;
/** Any entry table, seen through the columns they all have. */
type CommonEntryTable = typeof caseEvents;

const isCharted = (table: EntryTableName): table is ChartedTableName =>
  Object.prototype.hasOwnProperty.call(CHARTED, table);

const common = (table: ChartedTableName) => CHARTED[table].table as unknown as CommonEntryTable;
const rowOf = (table: ChartedTableName, record: unknown) =>
  (CHARTED[table].toRow as (r: unknown) => EntryRowByTable[ChartedTableName])(record);

const ROW_LIMIT = 5000;

/** The entries of one table on a case, oldest first by when they happened. Struck ones included. */
export async function listEntries<T extends EntryTableName>(
  handle: AnesthesiaDbOrTx,
  table: T,
  where: { caseId?: string; patientId?: string },
): Promise<EntryRowByTable[T][]> {
  if (table === "case_staff") {
    if (!where.caseId) return [];
    const rows = await handle
      .select()
      .from(caseStaff)
      .where(eq(caseStaff.caseId, where.caseId))
      .orderBy(asc(caseStaff.fromAt), asc(caseStaff.createdAt), asc(caseStaff.id))
      .limit(ROW_LIMIT);
    return rows.map(toStaffRow) as EntryRowByTable[T][];
  }
  if (table === "anesthesia_assessments") {
    const filter = where.caseId
      ? eq(anesthesiaAssessments.caseId, where.caseId)
      : where.patientId
        ? eq(anesthesiaAssessments.patientId, where.patientId)
        : null;
    if (!filter) return [];
    const rows = await handle
      .select()
      .from(anesthesiaAssessments)
      .where(filter)
      .orderBy(asc(anesthesiaAssessments.happenedAt), asc(anesthesiaAssessments.enteredAt), asc(anesthesiaAssessments.id))
      .limit(ROW_LIMIT);
    return rows.map(toAssessmentRow) as EntryRowByTable[T][];
  }
  if (!where.caseId || !isCharted(table)) return [];
  const t = common(table);
  const rows = await handle
    .select()
    .from(CHARTED[table].table as unknown as CommonEntryTable)
    .where(eq(t.caseId, where.caseId))
    .orderBy(asc(t.happenedAt), asc(t.enteredAt), asc(t.id))
    .limit(ROW_LIMIT);
  return rows.map((r) => rowOf(table, r)) as EntryRowByTable[T][];
}

/** Everything on one case, for the web's timeline, page and summary. */
export async function getCaseRecord(handle: AnesthesiaDbOrTx, caseId: string): Promise<CaseRecordResponse | null> {
  const c = await getCase(handle, caseId);
  if (!c) return null;
  const [staff, events, doses, fluids, readings, checklists, controlledDrugs, assessments] = await Promise.all([
    listEntries(handle, "case_staff", { caseId }),
    listEntries(handle, "case_events", { caseId }),
    listEntries(handle, "case_doses", { caseId }),
    listEntries(handle, "case_fluids", { caseId }),
    listEntries(handle, "case_readings", { caseId }),
    listEntries(handle, "case_checklist", { caseId }),
    listEntries(handle, "case_controlled_drugs", { caseId }),
    listEntries(handle, "anesthesia_assessments", { caseId }),
  ]);
  return { case: toCaseRow(c), staff, events, doses, fluids, readings, checklists, controlledDrugs, assessments };
}

/** Where an entry lives: its patient and (when it has one) its case. For the access check. */
export async function locateEntry(
  handle: AnesthesiaDbOrTx,
  table: EntryTableName,
  id: string,
): Promise<{ patientId: string; caseId: string | null } | null> {
  if (table === "case_staff") {
    const [r] = await handle
      .select({ patientId: caseStaff.patientId, caseId: caseStaff.caseId })
      .from(caseStaff)
      .where(eq(caseStaff.id, id))
      .limit(1);
    return r ?? null;
  }
  if (table === "anesthesia_assessments") {
    const [r] = await handle
      .select({ patientId: anesthesiaAssessments.patientId, caseId: anesthesiaAssessments.caseId })
      .from(anesthesiaAssessments)
      .where(eq(anesthesiaAssessments.id, id))
      .limit(1);
    return r ?? null;
  }
  if (!isCharted(table)) return null;
  const t = common(table);
  const [r] = await handle.select({ patientId: t.patientId, caseId: t.caseId }).from(t).where(eq(t.id, id)).limit(1);
  return r ?? null;
}

/**
 * Who charted an entry. The author is the signed-in account unless the device says another
 * account charted it (rows made before an account switch on the phone); that account must
 * exist, and the row then also keeps who sent it.
 */
async function authorOf(
  tx: AnesthesiaTx,
  input: { authorId: string | null; authorName: string | null },
  actor: AnesthesiaActor,
): Promise<{ authorId: string | null; authorName: string; uploadedById: string | null }> {
  if (!input.authorId || input.authorId === actor.id) {
    return { authorId: actor.id, authorName: input.authorName ?? (await actorName(tx, actor)), uploadedById: null };
  }
  const known = await userExists(tx, input.authorId);
  const name = input.authorName ?? (known ? await userName(tx, input.authorId) : null) ?? "Unknown";
  return { authorId: known ? input.authorId : null, authorName: name, uploadedById: actor.id };
}

/** The columns of an entry that only its own table has. */
function ownValues(table: ChartedTableName, input: EntryInputByTable[ChartedTableName]): Record<string, unknown> {
  switch (table) {
    case "case_events": {
      const v = input as EntryInputByTable["case_events"];
      return { kind: v.kind, detail: v.detail };
    }
    case "case_doses": {
      const v = input as EntryInputByTable["case_doses"];
      return {
        drug: v.drug,
        drugKey: v.drugKey,
        strength: v.strength,
        dose: v.dose,
        unit: v.unit,
        route: v.route,
        calledOutBy: v.calledOutBy,
        readBack: v.readBack,
        withEpinephrine: v.withEpinephrine,
        volumeMl: v.volumeMl,
        mgPerMl: v.mgPerMl,
      };
    }
    case "case_fluids": {
      const v = input as EntryInputByTable["case_fluids"];
      return { kind: v.kind, label: v.label, volumeMl: v.volumeMl };
    }
    case "case_readings": {
      const v = input as EntryInputByTable["case_readings"];
      return {
        pulse: v.pulse,
        systolic: v.systolic,
        diastolic: v.diastolic,
        spo2: v.spo2,
        etco2: v.etco2,
        respiration: v.respiration,
        temperature: v.temperature,
        respondsToVoice: v.respondsToVoice,
      };
    }
    case "case_checklist": {
      const v = input as EntryInputByTable["case_checklist"];
      return { pause: v.pause, answers: v.answers };
    }
    case "case_infusion_steps": {
      // Stored as typed: no rate and no total is worked out or converted here.
      const v = input as CaseInfusionStepInput;
      return {
        infusionId: v.infusionId,
        step: v.step,
        drug: v.drug,
        drugKey: v.drugKey,
        strength: v.strength,
        route: v.route,
        rate: v.rate,
        rateUnit: v.rateUnit,
        total: v.total,
        totalUnit: v.totalUnit,
        totalSource: v.totalSource,
      };
    }
    case "case_handoffs": {
      const v = input as CaseHandoffInput;
      return {
        wentTo: v.wentTo,
        wentToLabel: v.wentToLabel,
        wentToNote: v.wentToNote,
        receiverUserId: v.receiverUserId,
        receiverName: v.receiverName,
        receiverRole: v.receiverRole,
      };
    }
    default: {
      const v = input as EntryInputByTable["case_controlled_drugs"];
      return {
        drug: v.drug,
        drugKey: v.drugKey,
        drawnUp: v.drawnUp,
        wasted: v.wasted,
        unit: v.unit,
        witnessUserId: v.witnessUserId,
        witnessName: v.witnessName,
      };
    }
  }
}

async function createCharted(
  tx: AnesthesiaTx,
  table: ChartedTableName,
  input: EntryInputBase & EntryInputByTable[ChartedTableName],
  actor: AnesthesiaActor,
): Promise<{ entry: EntryRowByTable[ChartedTableName]; created: boolean }> {
  const c = await lockCase(tx, input.caseId);
  if (!c) throw new AnesthesiaError("not_found", CASE_NOT_FOUND);
  const t = common(table);

  const [existing] = await tx.select().from(t).where(eq(t.id, input.id)).limit(1);
  if (existing) {
    if (existing.caseId !== input.caseId) throw new AnesthesiaError("id_conflict", "This entry id belongs to another case.");
    return { entry: rowOf(table, existing), created: false };
  }

  const refusal = signedCaseRefusal(signFacts(c), { addendum: input.addendum, enteredAt: input.enteredAt });
  if (refusal) throw new AnesthesiaError("case_signed", refusal);

  const author = await authorOf(tx, input, actor);
  const enteredAt = new Date(input.enteredAt);

  // A correction: the entry it replaces is marked entered_in_error and kept (plan D8).
  if (input.replaces) {
    const [target] = await tx.select().from(t).where(eq(t.id, input.replaces)).limit(1);
    if (target && target.caseId !== input.caseId) throw invalid("replaces points at an entry of another case.");
    const [other] = await tx
      .select({ id: t.id })
      .from(t)
      .where(and(eq(t.replaces, input.replaces), ne(t.id, input.id)))
      .limit(1);
    if (other) throw new AnesthesiaError("already_replaced", "Another entry already corrects that one.");
    if (target && target.status !== "entered_in_error") {
      await tx
        .update(t)
        .set({
          status: "entered_in_error",
          struckAt: enteredAt,
          struckById: author.authorId,
          struckByName: author.authorName,
          updatedAt: new Date(),
        })
        .where(eq(t.id, target.id));
    }
  }
  if (table === "case_controlled_drugs") {
    const v = input as EntryInputByTable["case_controlled_drugs"];
    if (v.witnessUserId && !(await userExists(tx, v.witnessUserId))) v.witnessUserId = null;
  }
  if (table === "case_handoffs") {
    // A receiver the server has no account for stays on the entry by name.
    const v = input as CaseHandoffInput;
    if (v.receiverUserId && !(await userExists(tx, v.receiverUserId))) v.receiverUserId = null;
  }

  // Its correction may already be here (uploads can arrive out of order): then this entry is
  // stored as corrected, by the correction's author at the correction's time.
  const [correction] = await tx
    .select({ authorId: t.authorId, authorName: t.authorName, enteredAt: t.enteredAt })
    .from(t)
    .where(eq(t.replaces, input.id))
    .limit(1);
  const struck = input.status === "entered_in_error" || !!correction;
  const struckAt = input.status === "entered_in_error" && input.struckAt ? new Date(input.struckAt) : (correction?.enteredAt ?? null);
  const values = {
    id: input.id,
    caseId: c.id,
    patientId: c.patientId,
    happenedAt: new Date(input.happenedAt),
    enteredAt,
    authorId: author.authorId,
    authorName: author.authorName,
    deviceId: input.deviceId,
    uploadedById: author.uploadedById,
    status: struck ? ("entered_in_error" as const) : input.status,
    struckAt: struck ? struckAt : null,
    struckById: !struck ? null : input.status === "entered_in_error" ? author.authorId : (correction?.authorId ?? null),
    struckByName: !struck
      ? null
      : input.status === "entered_in_error"
        ? (input.struckByName ?? author.authorName)
        : (correction?.authorName ?? null),
    replaces: input.replaces,
    addendum: input.addendum,
    ...ownValues(table, input),
  };
  const [row] = await tx
    .insert(CHARTED[table].table as unknown as CommonEntryTable)
    .values(values as typeof caseEvents.$inferInsert)
    .returning();

  // Who is charting (plan D2). An entry from someone else is a take-over: recorded, not refused.
  const name = await actorName(tx, actor);
  const effect = chartingEffectOfEntry({
    caseStatus: c.status,
    holder: holderOf(c),
    requester: { userId: actor.id, userName: name, deviceId: input.deviceId },
    table,
    eventKind: table === "case_events" ? (input as EntryInputByTable["case_events"]).kind : undefined,
    enteredAt: input.enteredAt,
  });
  await applyChartingEffect(tx, c, effect, { id: actor.id, name, deviceId: input.deviceId }, input.id);

  return { entry: rowOf(table, row), created: true };
}

async function createStaff(
  tx: AnesthesiaTx,
  input: CaseStaffInput,
  actor: AnesthesiaActor,
): Promise<{ entry: EntryRowByTable["case_staff"]; created: boolean }> {
  const c = await lockCase(tx, input.caseId);
  if (!c) throw new AnesthesiaError("not_found", CASE_NOT_FOUND);
  const [existing] = await tx.select().from(caseStaff).where(eq(caseStaff.id, input.id)).limit(1);
  if (existing) {
    if (existing.caseId !== input.caseId) throw new AnesthesiaError("id_conflict", "This staff id belongs to another case.");
    return { entry: toStaffRow(existing), created: false };
  }
  const refusal = signedCaseRefusal(signFacts(c), { addendum: false, enteredAt: input.createdAt });
  if (refusal) throw new AnesthesiaError("case_signed", "This record is signed. Its staff can no longer change.");
  // A person the server has no account for stays on the case by name.
  const userId = input.userId && (await userExists(tx, input.userId)) ? input.userId : null;
  const author = await authorOf(tx, input, actor);
  const [row] = await tx
    .insert(caseStaff)
    .values({
      id: input.id,
      caseId: c.id,
      patientId: c.patientId,
      userId,
      name: input.name,
      role: input.role,
      providerType: input.providerType,
      fromAt: new Date(input.fromAt),
      untilAt: input.untilAt ? new Date(input.untilAt) : null,
      createdAt: new Date(input.createdAt),
      authorId: author.authorId,
      authorName: author.authorName,
      deviceId: input.deviceId,
      uploadedById: author.uploadedById,
    })
    .returning();
  return { entry: toStaffRow(row), created: true };
}

async function createAssessment(
  tx: AnesthesiaTx,
  input: AssessmentInput,
  actor: AnesthesiaActor,
): Promise<{ entry: EntryRowByTable["anesthesia_assessments"]; created: boolean }> {
  // The patient row is locked so two assessments of one patient are written one after the other.
  const [patient] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.id, input.patientId))
    .for("update")
    .limit(1);
  if (!patient) throw new AnesthesiaError("not_found", "Patient Not Found");
  const t = anesthesiaAssessments;
  const [existing] = await tx.select().from(t).where(eq(t.id, input.id)).limit(1);
  if (existing) {
    if (existing.patientId !== input.patientId) {
      throw new AnesthesiaError("id_conflict", "This assessment id belongs to another patient.");
    }
    return { entry: toAssessmentRow(existing), created: false };
  }
  let caseId: string | null = null;
  if (input.caseId) {
    const c = await getCase(tx, input.caseId);
    if (c && c.patientId !== input.patientId) throw invalid("caseId is a case of another patient.");
    if (c) caseId = c.id;
  }
  const author = await authorOf(tx, input, actor);
  const enteredAt = new Date(input.enteredAt);
  if (input.replaces) {
    const [target] = await tx.select().from(t).where(eq(t.id, input.replaces)).limit(1);
    if (target && target.patientId !== input.patientId) throw invalid("replaces points at another patient's assessment.");
    const [other] = await tx
      .select({ id: t.id })
      .from(t)
      .where(and(eq(t.replaces, input.replaces), ne(t.id, input.id)))
      .limit(1);
    if (other) throw new AnesthesiaError("already_replaced", "Another assessment already replaces that one.");
    if (target && target.status !== "entered_in_error") {
      await tx
        .update(t)
        .set({
          status: "entered_in_error",
          struckAt: enteredAt,
          struckById: author.authorId,
          struckByName: author.authorName,
          updatedAt: new Date(),
        })
        .where(eq(t.id, target.id));
    }
  }
  // As for charted entries: a replacement that arrived first marks this one as replaced.
  const [correction] = await tx
    .select({ authorId: t.authorId, authorName: t.authorName, enteredAt: t.enteredAt })
    .from(t)
    .where(eq(t.replaces, input.id))
    .limit(1);
  const sentStruck = input.status === "entered_in_error";
  const struck = sentStruck || !!correction;
  const [row] = await tx
    .insert(t)
    .values({
      id: input.id,
      patientId: input.patientId,
      caseId,
      happenedAt: new Date(input.happenedAt),
      enteredAt,
      authorId: author.authorId,
      authorName: author.authorName,
      deviceId: input.deviceId,
      uploadedById: author.uploadedById,
      status: struck ? "entered_in_error" : input.status,
      struckAt: !struck ? null : sentStruck && input.struckAt ? new Date(input.struckAt) : (correction?.enteredAt ?? null),
      struckById: !struck ? null : sentStruck ? author.authorId : (correction?.authorId ?? null),
      struckByName: !struck
        ? null
        : sentStruck
          ? (input.struckByName ?? author.authorName)
          : (correction?.authorName ?? null),
      replaces: input.replaces,
      asaClass: input.asaClass,
      asaEmergency: input.asaEmergency,
      airway: input.airway,
      lastSolidsAt: input.lastSolidsAt ? new Date(input.lastSolidsAt) : null,
      lastClearFluidsAt: input.lastClearFluidsAt ? new Date(input.lastClearFluidsAt) : null,
      history: input.history,
      plan: input.plan,
      consentNoted: input.consentNoted,
      ready: input.ready,
      note: input.note,
    })
    .returning();
  return { entry: toAssessmentRow(row), created: true };
}

/**
 * Stores one uploaded entry. Retry-safe: an id the server already has on this case answers the
 * stored row unchanged, whatever the body says now.
 */
export async function createEntry<T extends EntryTableName>(
  handle: AnesthesiaDbOrTx,
  table: T,
  input: EntryInputByTable[T],
  actor: AnesthesiaActor,
): Promise<{ entry: EntryRowByTable[T]; created: boolean }> {
  return inTx(handle, async (tx) => {
    if (table === "case_staff") {
      return (await createStaff(tx, input as CaseStaffInput, actor)) as { entry: EntryRowByTable[T]; created: boolean };
    }
    if (table === "anesthesia_assessments") {
      return (await createAssessment(tx, input as AssessmentInput, actor)) as {
        entry: EntryRowByTable[T];
        created: boolean;
      };
    }
    return (await createCharted(
      tx,
      table as ChartedTableName,
      input as EntryInputBase & EntryInputByTable[ChartedTableName],
      actor,
    )) as { entry: EntryRowByTable[T]; created: boolean };
  });
}

/**
 * The only change a stored entry takes: a strike (and, for a staff row, its end time, once).
 * Striking a struck entry again answers it unchanged.
 */
export async function updateEntry<T extends EntryTableName>(
  handle: AnesthesiaDbOrTx,
  table: T,
  id: string,
  patch: EntryPatch,
  actor: AnesthesiaActor,
): Promise<{ entry: EntryRowByTable[T] }> {
  return inTx(handle, async (tx) => {
    const where = await locateEntry(tx, table, id);
    if (!where) throw new AnesthesiaError("not_found", "No such entry.");
    const c = where.caseId ? await lockCase(tx, where.caseId) : null;
    const facts = c ? signFacts(c) : { status: "running" as const, signedAt: null };
    const name = patch.struckByName ?? (await actorName(tx, actor));
    const strike = patch.status === "entered_in_error" && patch.struckAt ? new Date(patch.struckAt) : null;
    const strikeSet = strike
      ? { status: "entered_in_error" as const, struckAt: strike, struckById: actor.id, struckByName: name, updatedAt: new Date() }
      : null;
    const strikeRefusal = () => (strike ? signedStrikeRefusal(facts, strike.toISOString()) : null);

    if (table === "case_staff") {
      const [row] = await tx.select().from(caseStaff).where(eq(caseStaff.id, id)).limit(1);
      const set: Partial<typeof caseStaff.$inferInsert> = {};
      if (strikeSet && row.status !== "entered_in_error") {
        const refusal = strikeRefusal();
        if (refusal) throw new AnesthesiaError("case_signed", refusal);
        Object.assign(set, strikeSet);
      }
      if (patch.untilAt) {
        const until = new Date(patch.untilAt);
        if (row.untilAt && row.untilAt.getTime() !== until.getTime()) {
          throw new AnesthesiaError("append_only", "This person's time on the case has already ended.");
        }
        if (!row.untilAt) {
          const refusal = signedStrikeRefusal(facts, until.toISOString());
          if (refusal) throw new AnesthesiaError("case_signed", "This record is signed. Its staff can no longer change.");
          set.untilAt = until;
          set.updatedAt = new Date();
        }
      }
      if (Object.keys(set).length === 0) return { entry: toStaffRow(row) as EntryRowByTable[T] };
      const [fresh] = await tx.update(caseStaff).set(set).where(eq(caseStaff.id, id)).returning();
      return { entry: toStaffRow(fresh) as EntryRowByTable[T] };
    }

    if (!strikeSet) throw new AnesthesiaError("append_only", UNSTRIKE_MESSAGE);

    if (table === "anesthesia_assessments") {
      const [row] = await tx.select().from(anesthesiaAssessments).where(eq(anesthesiaAssessments.id, id)).limit(1);
      if (row.status === "entered_in_error") return { entry: toAssessmentRow(row) as EntryRowByTable[T] };
      const [fresh] = await tx.update(anesthesiaAssessments).set(strikeSet).where(eq(anesthesiaAssessments.id, id)).returning();
      return { entry: toAssessmentRow(fresh) as EntryRowByTable[T] };
    }

    const charted = table as ChartedTableName;
    const t = common(charted);
    const [row] = await tx.select().from(t).where(eq(t.id, id)).limit(1);
    if (row.status === "entered_in_error") return { entry: rowOf(charted, row) as EntryRowByTable[T] };
    const refusal = strikeRefusal();
    if (refusal) throw new AnesthesiaError("case_signed", refusal);
    const [fresh] = await tx.update(t).set(strikeSet).where(eq(t.id, id)).returning();
    return { entry: rowOf(charted, fresh) as EntryRowByTable[T] };
  });
}

// ---------------------------------------------------------------------------------------------
// The organization's lists
// ---------------------------------------------------------------------------------------------

export async function listTemplates(handle: AnesthesiaDbOrTx): Promise<CaseTemplateRow[]> {
  const rows = await handle.select().from(caseTemplates).orderBy(asc(caseTemplates.position), asc(caseTemplates.name));
  return rows.map(toTemplateRow);
}

/** In which capacity a list is changed. Left out: as an admin. */
export interface ListChangeBy {
  as: ListChangeByAs;
  /** The mission a lead leads. */
  missionId: string | null;
}

const AS_ADMIN: ListChangeBy = { as: "admin", missionId: null };

/** What a row of a list says, without who changed it and when: two saves that differ in nothing compare equal. */
function listContent(row: object): Record<string, unknown> {
  const { id: _id, updatedById: _by, updatedByName: _name, updatedAt: _at, createdAt: _made, ...content } = row as Record<string, unknown>;
  return content;
}

/**
 * The time a changed list row gets: now, and always later than the time it had. A stale save is
 * told from a fresh one by this time, so two saves in one millisecond must not share it.
 */
function laterThan(previous: Date | undefined): Date {
  return new Date(Math.max(Date.now(), (previous?.getTime() ?? 0) + 1));
}

/** A save built on a row someone changed since it was read is refused, with who and when. */
function refuseIfChangedMeanwhile(
  before: { updatedAt: Date; updatedByName: string | null } | undefined,
  basedOnUpdatedAt: string | undefined,
): void {
  if (!before || !basedOnUpdatedAt) return;
  if (before.updatedAt.getTime() === new Date(basedOnUpdatedAt).getTime()) return;
  const who = before.updatedByName ?? "Someone";
  throw new AnesthesiaError("changed_meanwhile", `${who} changed this since you opened it. Your change was not saved.`, undefined, {
    changedByName: before.updatedByName,
    changedAt: before.updatedAt.toISOString(),
  });
}

/**
 * One line of the lists' history (plan D23), in the transaction of the save it records: what
 * the row was, what it is, who changed it and in which capacity. A save that changes nothing
 * writes no line. Answers whether a line was written.
 */
async function recordListChange(
  tx: AnesthesiaTx,
  list: LeadEditableList,
  before: (object & { key: string }) | null,
  after: object & { key: string },
  actor: AnesthesiaActor,
  name: string,
  by: ListChangeBy,
): Promise<boolean> {
  const was = before ? listContent(before) : null;
  const is = listContent(after);
  if (was && JSON.stringify(was) === JSON.stringify(is)) return false;
  await tx.insert(anesthesiaListChanges).values({
    list,
    rowKey: after.key,
    change: listChangeKind(was, is),
    before: was,
    after: is,
    byId: actor.id,
    byName: name,
    byAs: by.as,
    missionId: by.as === "anesthesia_lead" ? by.missionId : null,
  });
  return true;
}

/** Adds a template, or changes the one with this key. Templates are retired, never deleted. */
export async function saveTemplate(
  handle: AnesthesiaDbOrTx,
  input: CaseTemplateInput,
  actor: AnesthesiaActor,
  by: ListChangeBy = AS_ADMIN,
): Promise<CaseTemplateRow> {
  return (await saveTemplateChange(handle, input, actor, by)).template;
}

/**
 * `saveTemplate`, saying also whether the save changed anything (a line of history was written).
 *
 * A drug button must be a drug: a row of the organization's drug list or a built-in drug
 * (@firstline/shared/anesthesia, templateButtons.ts). Anything else is refused, whoever saves,
 * so a button can never carry a dose. A stored template that already holds such a button is
 * still read and listed; its next save is refused until the button is taken off.
 */
export async function saveTemplateChange(
  handle: AnesthesiaDbOrTx,
  input: CaseTemplateInput,
  actor: AnesthesiaActor,
  by: ListChangeBy = AS_ADMIN,
): Promise<{ template: CaseTemplateRow; changed: boolean }> {
  return inTx(handle, async (tx) => {
    const name = await actorName(tx, actor);
    const [before] = await tx.select().from(caseTemplates).where(eq(caseTemplates.key, input.key)).for("update").limit(1);
    refuseIfChangedMeanwhile(before, input.basedOnUpdatedAt);
    const listed = await tx.select({ key: drugList.key }).from(drugList);
    const notDrugs = unknownDrugButtons(input.drugButtons, listed.map((d) => d.key));
    if (notDrugs.length > 0) throw new AnesthesiaError("invalid", "Invalid request", notDrugs.map(drugButtonProblem));
    const values = {
      key: input.key,
      name: input.name,
      technique: input.technique,
      steps: input.steps,
      drugButtons: input.drugButtons,
      reminders: input.reminders,
      active: input.active,
      position: input.position,
      updatedById: actor.id,
      updatedByName: name,
    };
    const [row] = await tx
      .insert(caseTemplates)
      .values({ ...(input.id ? { id: input.id } : {}), ...values })
      .onConflictDoUpdate({ target: caseTemplates.key, set: { ...values, updatedAt: laterThan(before?.updatedAt) } })
      .returning();
    const changed = await recordListChange(tx, "case_templates", before ? toTemplateRow(before) : null, toTemplateRow(row), actor, name, by);
    return { template: toTemplateRow(row), changed };
  });
}

export async function listDrugs(handle: AnesthesiaDbOrTx): Promise<DrugListRow[]> {
  const rows = await handle.select().from(drugList).orderBy(asc(drugList.position), asc(drugList.name));
  return rows.map(toDrugRow);
}

/** Adds a drug to the pick list, or changes the one with this key. Never a dose or a limit. */
export async function saveDrug(
  handle: AnesthesiaDbOrTx,
  input: DrugListInput,
  actor: AnesthesiaActor,
  by: ListChangeBy = AS_ADMIN,
): Promise<DrugListRow> {
  return (await saveDrugChange(handle, input, actor, by)).drug;
}

/** `saveDrug`, saying also whether the save changed anything (a line of history was written). */
export async function saveDrugChange(
  handle: AnesthesiaDbOrTx,
  input: DrugListInput,
  actor: AnesthesiaActor,
  by: ListChangeBy = AS_ADMIN,
): Promise<{ drug: DrugListRow; changed: boolean }> {
  return inTx(handle, async (tx) => {
    const name = await actorName(tx, actor);
    const [before] = await tx.select().from(drugList).where(eq(drugList.key, input.key)).for("update").limit(1);
    refuseIfChangedMeanwhile(before, input.basedOnUpdatedAt);
    const values = {
      key: input.key,
      name: input.name,
      strengths: input.strengths,
      unit: input.unit,
      route: input.route,
      drugClass: input.drugClass,
      controlled: input.controlled,
      antibiotic: input.antibiotic,
      active: input.active,
      position: input.position,
      updatedById: actor.id,
      updatedByName: name,
    };
    const [row] = await tx
      .insert(drugList)
      .values({ ...(input.id ? { id: input.id } : {}), ...values })
      .onConflictDoUpdate({ target: drugList.key, set: { ...values, updatedAt: laterThan(before?.updatedAt) } })
      .returning();
    const changed = await recordListChange(tx, "drug_list", before ? toDrugRow(before) : null, toDrugRow(row), actor, name, by);
    return { drug: toDrugRow(row), changed };
  });
}

/** The choice of limit table in use: the newest one. Null when nobody has chosen. */
export async function currentLimitTable(handle: AnesthesiaDbOrTx): Promise<LimitTableChoiceRow | null> {
  const [row] = await handle
    .select()
    .from(laLimitTables)
    .orderBy(desc(laLimitTables.pickedAt), desc(laLimitTables.id))
    .limit(1);
  return row ? toLimitChoiceRow(row) : null;
}

/**
 * Records which table of local anesthetic limits the organization uses, with who picked it and
 * when. Each choice is a new row. Sending the choice already in use again adds nothing. The
 * server stores the choice only: it holds no published number and works out no dose.
 *
 * "No table" while no table is in use (nobody has chosen, or the newest choice already says no
 * table) adds nothing either and answers with what is in use, which is null when nobody has
 * chosen. "No table" after a table was in use is a choice like any other: that is how the check
 * is switched off again.
 */
export async function chooseLimitTable(
  handle: AnesthesiaDbOrTx,
  input: LimitTableChoiceInput,
  actor: AnesthesiaActor,
): Promise<LimitTableChoiceRow | null> {
  return inTx(handle, async (tx) => {
    // One choice at a time: the lock is released when the transaction ends.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('la_limit_tables'))`);
    if (input.id) {
      const [same] = await tx.select().from(laLimitTables).where(eq(laLimitTables.id, input.id)).limit(1);
      if (same) return toLimitChoiceRow(same);
    }
    const current = await currentLimitTable(tx);
    if (input.tableId === null && (current?.tableId ?? null) === null) return current;
    const ownRows = input.tableId === "own" ? input.ownRows : [];
    if (
      current &&
      !input.id &&
      current.tableId === input.tableId &&
      JSON.stringify(current.ownRows) === JSON.stringify(ownRows)
    ) {
      return current;
    }
    const [row] = await tx
      .insert(laLimitTables)
      .values({
        ...(input.id ? { id: input.id } : {}),
        tableId: input.tableId,
        ownRows,
        pickedById: actor.id,
        pickedByName: await actorName(tx, actor),
      })
      .returning();
    return toLimitChoiceRow(row);
  });
}
