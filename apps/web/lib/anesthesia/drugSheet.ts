// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// lib/anesthesia/drugSheet.ts
// A mission's drugs sheet on the server (docs/features/anesthesia/drugs-on-a-mission, phases
// DR2 and DR2A): the ONE place that says who may read it and who may keep it, and the only
// reader and writer of `mission_drug_sheet_rows` and `mission_drug_sheet_changes`.
//
//   read   the mission's current members and admins. Anyone else, and a mission that does not
//          exist, get null: the routes answer both alike (404).
//   keep   an admin; the mission's head of anesthesia; and, when the mission's setting says
//          so, its current members who hold Anesthesia. The rules are pure
//          (@firstline/shared/anesthesia, drugSheet.ts); `sheetAccess` reads the facts for
//          them on every request and every function here goes through it.
//
// The sheet is what people typed. Nothing here adds, subtracts, compares or sorts by a stored
// number, converts a unit or rounds. Rows are listed by name. Nothing is deleted: a changed
// part leaves a line in the history, and the side of a clash that was not kept leaves one too.
// A number is stored only in the row's own count unit: sent without a unit on the row it is
// refused, sent in a unit the row no longer has it is kept in the history and not stored, and
// a change of the unit clears both numbers of the row (the history keeps them).
// A row names no patient, no case and no author of a record; "by" is the account that typed
// the sheet's value.
import { and, asc, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import {
  DRUG_LIST,
  DRUG_SHEET_LIMITS,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_PART_FIELDS,
  allowedSheetMoves,
  mayReadDrugSheet,
  partValuesOf,
  partsOfSave,
  samePartValues,
  typedLast,
  type DrugSheetChange,
  type DrugSheetHistoryResponse,
  type DrugSheetResponse,
  type DrugSheetRow,
  type DrugSheetRowView,
  type DrugSheetSaveInput,
  type DrugSheetSaveResponse,
  type SheetKeepers,
  type SheetListState,
  type SheetMove,
  type SheetPart,
  type SheetPartInput,
  type SheetPartOutcome,
  type SheetPartStamp,
} from "@firstline/shared/anesthesia";
import { db } from "@/db";
import {
  drugList,
  missionAnesthesiaSettings,
  missionDrugSheetChanges,
  missionDrugSheetRows,
  type MissionDrugSheetChangeDb,
  type MissionDrugSheetRowDb,
} from "@/db/schema";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { ANESTHESIA_RECORD_MODULE, isModuleEnabled } from "@/lib/modules";
import type { DbOrTx, MissionScope, MyCasesTx } from "@/lib/my-cases/scope";
import { requestStandingOf, seenMission, type Caller } from "./leadStanding";
import { AnesthesiaError } from "./service";

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

// ── The one rule ───────────────────────────────────────────────────────────────────────────

export interface SheetAccess {
  scope: MissionScope;
  keepers: SheetKeepers;
  /** What the caller may do beside reading: sent in every answer. */
  may: SheetMove[];
}

/**
 * The sheet as this caller may reach it, or null: for a mission that does not exist and for
 * one the caller may not read. Every route and every function below asks here and nowhere
 * else.
 */
export async function sheetAccess(handle: DbOrTx, missionId: string | null, session: Caller): Promise<SheetAccess | null> {
  // The mission as the round's routes see it (leadStanding.ts): null for one that does not exist,
  // for one the caller is neither a member nor an admin of, and for one My cases' own rule hides.
  const seen = await seenMission(handle, missionId, session);
  if (!seen) return null;
  const { scope, standing } = seen;
  if (!mayReadDrugSheet(standing)) return null;
  const [settings] = await handle
    .select({ sheetKeepers: missionAnesthesiaSettings.sheetKeepers })
    .from(missionAnesthesiaSettings)
    .where(and(eq(missionAnesthesiaSettings.scopeKey, scope.scopeKey), demoSpaceFilter(missionAnesthesiaSettings.demoSpace, session)))
    .limit(1);
  const keepers: SheetKeepers = settings?.sheetKeepers ?? "lead";
  // The caller as an approved account of its own demo space. A session that is none (signed in to
  // a space its account is not of) is answered like a mission that does not exist.
  const person = await requestStandingOf(handle, scope, session.userId, session);
  if (!person) return null;
  return { scope, keepers, may: allowedSheetMoves({ ...standing, holdsAnesthesia: person.holdsAnesthesia }, keepers) };
}

// ── Rows as they are sent ──────────────────────────────────────────────────────────────────

function toRow(r: MissionDrugSheetRowDb): DrugSheetRow {
  return {
    id: r.id,
    missionId: r.missionId,
    scopeKey: r.scopeKey,
    drugKey: r.drugKey,
    name: r.name,
    strength: r.strength,
    amountUnit: r.amountUnit,
    onSite: r.onSite,
    amount: r.amount,
    amountNote: r.amountNote,
    onSiteByName: r.onSiteByName,
    onSiteAt: iso(r.onSiteAt),
    needed: r.needed,
    neededAmount: r.neededAmount,
    neededNote: r.neededNote,
    neededByName: r.neededByName,
    neededAt: iso(r.neededAt),
    note: r.note,
    source: r.source,
    reportedByName: r.reportedByName,
    updatedById: r.updatedById,
    updatedByName: r.updatedByName,
    updatedAt: r.updatedAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  };
}

function toChange(c: MissionDrugSheetChangeDb): DrugSheetChange {
  return {
    id: c.id,
    rowId: c.rowId,
    part: c.part,
    before: c.before ?? null,
    after: c.after ?? null,
    byName: c.byName,
    typedAt: iso(c.typedAt),
    at: c.at.toISOString(),
    via: c.via,
    kept: c.kept,
  };
}

/** The keys of the drug list in use that can still be picked: the organization's active rows, else the built-in list. */
async function listedKeys(handle: DbOrTx): Promise<Set<string>> {
  const rows = await handle.select({ key: drugList.key, active: drugList.active }).from(drugList);
  if (rows.length === 0) return new Set(DRUG_LIST.map((d) => d.key));
  return new Set(rows.filter((r) => r.active).map((r) => r.key));
}

const listStateOf = (row: Pick<DrugSheetRow, "drugKey">, keys: Set<string>): SheetListState =>
  row.drugKey === null ? "typed" : keys.has(row.drugKey) ? "listed" : "not_in_list";

/** The history lines of the last day where two people changed the same part of one of these rows. */
async function dayClashes(handle: DbOrTx, rowIds: string[], now: Date): Promise<Map<string, DrugSheetChange[]>> {
  const out = new Map<string, DrugSheetChange[]>();
  if (rowIds.length === 0) return out;
  const lines = await handle
    .select()
    .from(missionDrugSheetChanges)
    .where(
      and(
        inArray(missionDrugSheetChanges.rowId, rowIds),
        gt(missionDrugSheetChanges.at, new Date(now.getTime() - DAY_MS)),
        or(eq(missionDrugSheetChanges.kept, false), sql`${missionDrugSheetChanges.before} ? 'unseen'`),
      ),
    )
    .orderBy(desc(missionDrugSheetChanges.at));
  for (const line of lines) out.set(line.rowId, [...(out.get(line.rowId) ?? []), toChange(line)]);
  return out;
}

async function viewsOf(handle: DbOrTx, rows: MissionDrugSheetRowDb[], now: Date): Promise<DrugSheetRowView[]> {
  const keys = await listedKeys(handle);
  const clashes = await dayClashes(
    handle,
    rows.map((r) => r.id),
    now,
  );
  return rows.map((r) => {
    const row = toRow(r);
    return { ...row, listState: listStateOf(row, keys), clashes: clashes.get(r.id) ?? [] };
  });
}

const rowsOfScope = (scope: MissionScope, session: Pick<Caller, "demoSpace">) =>
  and(eq(missionDrugSheetRows.scopeKey, scope.scopeKey), demoSpaceFilter(missionDrugSheetRows.demoSpace, session));

// ── Read ───────────────────────────────────────────────────────────────────────────────────

/** The sheet, or null when the caller may not read it. Rows by name, then strength: never by a number. */
export async function readDrugSheet(missionId: string | null, session: Caller, now: Date = new Date()): Promise<DrugSheetResponse | null> {
  const access = await sheetAccess(db, missionId, session);
  if (!access) return null;
  return sheetOf(db, access, session, now);
}

async function sheetOf(handle: DbOrTx, access: SheetAccess, session: Caller, now: Date): Promise<DrugSheetResponse> {
  const rows = await handle
    .select()
    .from(missionDrugSheetRows)
    .where(rowsOfScope(access.scope, session))
    .orderBy(asc(sql`lower(${missionDrugSheetRows.name})`), asc(sql`lower(coalesce(${missionDrugSheetRows.strength}, ''))`), asc(missionDrugSheetRows.createdAt));
  return {
    mission: { id: access.scope.missionId, name: access.scope.missionName, completed: access.scope.mission?.status === "completed" },
    keepers: access.keepers,
    may: access.may,
    rows: await viewsOf(handle, rows, now),
  };
}

/** One row's history, newest first, or null when the caller may not read the sheet or the row is not on it. */
export async function drugSheetHistory(missionId: string | null, rowId: string, session: Caller): Promise<DrugSheetHistoryResponse | null> {
  const access = await sheetAccess(db, missionId, session);
  if (!access) return null;
  const [row] = await db
    .select({ id: missionDrugSheetRows.id })
    .from(missionDrugSheetRows)
    .where(and(eq(missionDrugSheetRows.id, rowId), rowsOfScope(access.scope, session)))
    .limit(1);
  if (!row) return null;
  const lines = await db
    .select()
    .from(missionDrugSheetChanges)
    .where(eq(missionDrugSheetChanges.rowId, row.id))
    .orderBy(desc(missionDrugSheetChanges.at), desc(missionDrugSheetChanges.id))
    .limit(DRUG_SHEET_LIMITS.history + 1);
  return { changes: lines.slice(0, DRUG_SHEET_LIMITS.history).map(toChange), capped: lines.length > DRUG_SHEET_LIMITS.history };
}

// ── Save ───────────────────────────────────────────────────────────────────────────────────

export type SheetSave =
  | { ok: true; response: DrugSheetSaveResponse }
  | { ok: false; why: "not_found" | "not_allowed" | "exists" | "full" };

/** A part's number, when it has one. Read to say whether there is one: never added, compared or sorted. */
const numberOf = (part: SheetPart, values: object): number | null =>
  part === "on_site" ? ((values as { amount?: number | null }).amount ?? null) : part === "needed" ? ((values as { neededAmount?: number | null }).neededAmount ?? null) : null;

/** A part's values as the history keeps them: with the unit beside a number, so a line reads whole. */
const withUnit = (part: SheetPart, values: object, unit: string | null): Record<string, unknown> =>
  numberOf(part, values) === null ? { ...values } : { ...values, unit };

const STAMP: Record<SheetPart, (row: MissionDrugSheetRowDb, standsAt: Date | null) => SheetPartStamp> = {
  on_site: (row) => ({ values: withUnit("on_site", partValuesOf(row, "on_site"), row.amountUnit), byName: row.onSiteByName, at: iso(row.onSiteAt) }),
  needed: (row) => ({ values: withUnit("needed", partValuesOf(row, "needed"), row.amountUnit), byName: row.neededByName, at: iso(row.neededAt) }),
  row: (row, standsAt) => ({ values: partValuesOf(row, "row") as unknown as Record<string, unknown>, byName: row.updatedByName, at: iso(standsAt) }),
};

/** When the stored part was typed: its own column, or for the rest of the row the last kept history line. */
async function standsAt(tx: MyCasesTx, row: MissionDrugSheetRowDb, part: SheetPart): Promise<Date | null> {
  if (part === "on_site") return row.onSiteAt;
  if (part === "needed") return row.neededAt;
  const [last] = await tx
    .select({ typedAt: missionDrugSheetChanges.typedAt, at: missionDrugSheetChanges.at })
    .from(missionDrugSheetChanges)
    .where(and(eq(missionDrugSheetChanges.rowId, row.id), eq(missionDrugSheetChanges.part, "row"), eq(missionDrugSheetChanges.kept, true), sql`${missionDrugSheetChanges.before} is not null`))
    .orderBy(desc(missionDrugSheetChanges.at))
    .limit(1);
  return last ? (last.typedAt ?? last.at) : null;
}

/**
 * Stores one part of a row, or does not: the one typed last is kept (D11). Either way the
 * history gets a line, so nothing a person typed vanishes. Answers the row as it is afterwards.
 */
async function applyPart(
  tx: MyCasesTx,
  row: MissionDrugSheetRowDb,
  part: SheetPart,
  input: SheetPartInput<SheetPart>,
  who: { id: string; name: string },
  now: Date,
  report: SheetSaveReport | null = null,
): Promise<{ row: MissionDrugSheetRowDb; outcome: SheetPartOutcome }> {
  const claimed = new Date(input.typedAt);
  // A time that has not come yet is not believed: the moment it arrived is used, and the history line carries no typed time.
  const ahead = claimed.getTime() > now.getTime();
  const typed = ahead ? now : claimed;
  const stands = await standsAt(tx, row, part);
  const stamp = STAMP[part](row, stands);
  const line = {
    demoSpace: row.demoSpace,
    rowId: row.id,
    missionId: row.missionId,
    part,
    after: withUnit(part, input.values, input.unit),
    byId: who.id,
    byName: who.name,
    typedAt: ahead ? null : typed,
    at: now,
    via: report ? ("report" as const) : ("web" as const),
  };
  if (!typedLast(typed.getTime(), stands ? stands.getTime() : null)) {
    await tx.insert(missionDrugSheetChanges).values({ ...line, before: { ...stamp.values, byName: stamp.byName, at: stamp.at }, kept: false });
    return { row, outcome: { part, outcome: "not_kept", stands: stamp } };
  }
  if (samePartValues(part, stamp.values, input.values)) return { row, outcome: { part, outcome: "unchanged" } };
  if (numberOf(part, input.values) !== null) {
    // No unit on the row: nothing of this save is stored (the transaction is undone).
    if (row.amountUnit === null) throw new AnesthesiaError("invalid", "Invalid request", [SHEET_NUMBER_NEEDS_UNIT_MESSAGE]);
    // Typed in a unit the row no longer has: the number is not stored; the history keeps what was typed.
    if (input.unit !== row.amountUnit) {
      await tx.insert(missionDrugSheetChanges).values({ ...line, before: { ...stamp.values, byName: stamp.byName, at: stamp.at }, kept: false });
      return { row, outcome: { part, outcome: "unit_changed", unit: row.amountUnit } };
    }
  }
  const unseen = input.seen !== null && !samePartValues(part, input.seen, stamp.values);
  const values: Record<string, unknown> = {};
  for (const field of SHEET_PART_FIELDS[part]) values[field] = (input.values as unknown as Record<string, unknown>)[field] ?? null;
  const [saved] = await tx
    .update(missionDrugSheetRows)
    .set({
      ...values,
      // The on-site part says where it came from: a report line a keeper took names its sender,
      // and a value a keeper typed afterwards is the team's again.
      ...(part === "on_site"
        ? { onSiteByName: who.name, onSiteAt: typed, source: report ? ("local_report" as const) : ("team" as const), reportedByName: report ? report.reportedByName : null }
        : {}),
      ...(part === "needed" ? { neededByName: who.name, neededAt: typed } : {}),
      updatedById: who.id,
      updatedByName: who.name,
      updatedAt: now,
    })
    .where(eq(missionDrugSheetRows.id, row.id))
    .returning();
  await tx
    .insert(missionDrugSheetChanges)
    .values({ ...line, before: { ...stamp.values, byName: stamp.byName, at: stamp.at, ...(unseen ? { unseen: true } : {}) }, kept: true });
  const after = part === "row" && saved.amountUnit !== row.amountUnit ? await clearNumbers(tx, row, saved, who, typed, now) : saved;
  return { row: after, outcome: { part, outcome: "saved", replaced: unseen ? stamp : null } };
}

/**
 * The row's unit was changed: both of its numbers were in the old unit, so both are cleared in
 * the same save, and each leaves a history line with the number and the unit it was in. Who
 * typed the on-site value and the tick, and when, stays as it was: they are still theirs.
 */
async function clearNumbers(
  tx: MyCasesTx,
  before: MissionDrugSheetRowDb,
  row: MissionDrugSheetRowDb,
  who: { id: string; name: string },
  typed: Date,
  now: Date,
): Promise<MissionDrugSheetRowDb> {
  const parts = (["on_site", "needed"] as const).filter((part) => numberOf(part, partValuesOf(before, part)) !== null);
  if (parts.length === 0) return row;
  const [cleared] = await tx.update(missionDrugSheetRows).set({ amount: null, neededAmount: null }).where(eq(missionDrugSheetRows.id, row.id)).returning();
  for (const part of parts) {
    const stamp = STAMP[part](before, null);
    await tx.insert(missionDrugSheetChanges).values({
      demoSpace: row.demoSpace,
      rowId: row.id,
      missionId: row.missionId,
      part,
      before: { ...stamp.values, byName: stamp.byName, at: stamp.at },
      after: { ...partValuesOf(cleared, part), unitChangedTo: row.amountUnit },
      byId: who.id,
      byName: who.name,
      typedAt: typed,
      at: now,
      via: "web",
      kept: true,
    });
  }
  return cleared;
}

async function rowCount(tx: MyCasesTx, scope: MissionScope, session: Pick<Caller, "demoSpace">): Promise<number> {
  const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(missionDrugSheetRows).where(rowsOfScope(scope, session));
  return n?.n ?? 0;
}

/** A new row, as the sheet has it before anyone typed a part: not known, not needed. Null when it is already there. */
async function insertRow(
  tx: MyCasesTx,
  scope: MissionScope,
  add: { drugKey: string | null; name: string; strength: string | null },
  who: { id: string; name: string },
  now: Date,
  more: Partial<typeof missionDrugSheetRows.$inferInsert> = {},
  said: Record<string, unknown> = {},
): Promise<MissionDrugSheetRowDb | null> {
  const [row] = await tx
    .insert(missionDrugSheetRows)
    .values({
      demoSpace: scope.space,
      missionId: scope.missionId,
      scopeKey: scope.scopeKey,
      drugKey: add.drugKey,
      name: add.name,
      strength: add.strength,
      updatedById: who.id,
      updatedByName: who.name,
      updatedAt: now,
      createdAt: now,
      ...more,
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return null;
  await tx.insert(missionDrugSheetChanges).values({
    demoSpace: row.demoSpace,
    rowId: row.id,
    missionId: row.missionId,
    part: "row",
    before: null,
    after: { name: row.name, strength: row.strength, drugKey: row.drugKey, ...said },
    byId: who.id,
    byName: who.name,
    typedAt: now,
    at: now,
    via: "web",
    kept: true,
  });
  return row;
}

/**
 * A save that carries a line of a report from the clinic (phase DR5): the row then says who
 * reported it, and the history line says it came by a report. The rule and the steps of the
 * save are the same.
 */
export interface SheetSaveReport {
  reportedByName: string;
}

/** Saves one row: a new one, or the changed parts of a stored one. One transaction, one history line per part. */
export async function saveDrugSheetRow(
  missionId: string | null,
  input: DrugSheetSaveInput,
  session: Caller,
  byName: string,
  now: Date = new Date(),
): Promise<SheetSave> {
  return db.transaction((tx) => saveDrugSheetRowIn(tx, missionId, input, session, byName, now));
}

/**
 * The save itself, inside a transaction the caller holds: the ONE way a row of the sheet is
 * written. It asks `sheetAccess` itself, every time, whoever calls it.
 */
export async function saveDrugSheetRowIn(
  tx: MyCasesTx,
  missionId: string | null,
  input: DrugSheetSaveInput,
  session: Caller,
  byName: string,
  now: Date = new Date(),
  report: SheetSaveReport | null = null,
): Promise<SheetSave> {
  {
    const access = await sheetAccess(tx, missionId, session);
    if (!access) return { ok: false, why: "not_found" } as const;
    if (!access.may.includes("keep")) return { ok: false, why: "not_allowed" } as const;
    const who = { id: session.userId, name: byName };
    let row: MissionDrugSheetRowDb | null;
    if (input.add) {
      if ((await rowCount(tx, access.scope, session)) >= DRUG_SHEET_LIMITS.rows) return { ok: false, why: "full" } as const;
      row = await insertRow(tx, access.scope, input.add, who, now);
      if (!row) return { ok: false, why: "exists" } as const;
    } else {
      [row = null] = await tx
        .select()
        .from(missionDrugSheetRows)
        .where(and(eq(missionDrugSheetRows.id, input.rowId ?? ""), rowsOfScope(access.scope, session)))
        .for("update")
        .limit(1);
      // A row of another mission or of another space is answered like one that does not exist.
      if (!row) return { ok: false, why: "not_found" } as const;
    }
    const outcomes: SheetPartOutcome[] = [];
    const unitBefore = row.amountUnit;
    for (const { part, input: partInput } of partsOfSave(input)) {
      // The rest of the row is stored first. When this very save changed the unit, it cleared the
      // numbers itself: what the sender saw of them before is no sign of someone else's change.
      const own = row.amountUnit !== unitBefore && part !== "row" ? { ...partInput, seen: null } : partInput;
      const applied = await applyPart(tx, row, part, own, who, now, report);
      row = applied.row;
      outcomes.push(applied.outcome);
    }
    const [view] = await viewsOf(tx, [row], now);
    return { ok: true, response: { row: view, outcomes, may: access.may } } as const;
  }
}

export type SheetAdd = { ok: true; added: number; sheet: DrugSheetResponse } | { ok: false; why: "not_found" | "not_allowed" };

/**
 * "Start from the drug list": one row for each drug and strength of the list in use that the
 * sheet does not hold yet (the organization's active rows, else the built-in list). Every new
 * row is not known and not needed: a name, and nothing about it.
 */
export async function addFromDrugList(missionId: string | null, session: Caller, byName: string, now: Date = new Date()): Promise<SheetAdd> {
  return db.transaction(async (tx) => {
    const access = await sheetAccess(tx, missionId, session);
    if (!access) return { ok: false, why: "not_found" } as const;
    if (!access.may.includes("keep")) return { ok: false, why: "not_allowed" } as const;
    const own = await tx.select().from(drugList).orderBy(asc(drugList.position), asc(drugList.name));
    const list =
      own.length > 0
        ? own.filter((d) => d.active).map((d) => ({ key: d.key, name: d.name, strengths: d.strengths ?? [] }))
        : DRUG_LIST.map((d) => ({ key: d.key, name: d.name, strengths: [] as string[] }));
    let room = DRUG_SHEET_LIMITS.rows - (await rowCount(tx, access.scope, session));
    let added = 0;
    for (const drug of list) {
      for (const strength of drug.strengths.length > 0 ? drug.strengths : [null]) {
        if (room < 1) break;
        const text = strength === null ? null : String(strength).trim().slice(0, DRUG_SHEET_LIMITS.strength) || null;
        const row = await insertRow(tx, access.scope, { drugKey: drug.key, name: drug.name, strength: text }, { id: session.userId, name: byName }, now, {}, { fromList: true });
        if (row) {
          added++;
          room--;
        }
      }
    }
    return { ok: true, added, sheet: await sheetOf(tx, access, session, now) } as const;
  });
}

/**
 * "Copy settings from" (the plan's Data model): a sheet's rows written onto another mission's
 * sheet, inside the transaction of the copy that calls it. The needed part and the count unit
 * are kept; the on-site part goes back to not known, with no number and no note. A row the
 * target already holds is left as it is. The same rule as a save: the caller must be able to
 * read both sheets and keep the target's, with the anesthesia record on. Otherwise nothing is
 * copied. Answers how many rows were written.
 */
export async function copyDrugSheet(
  tx: MyCasesTx,
  fromMissionId: string | null,
  toMissionId: string | null,
  session: Caller,
  byName: string,
  now: Date = new Date(),
): Promise<number> {
  if (!(await isModuleEnabled(ANESTHESIA_RECORD_MODULE))) return 0;
  const from = await sheetAccess(tx, fromMissionId, session);
  const to = await sheetAccess(tx, toMissionId, session);
  if (!from || !to || from.scope.scopeKey === to.scope.scopeKey || !to.may.includes("keep")) return 0;
  const source = await tx.select().from(missionDrugSheetRows).where(rowsOfScope(from.scope, session)).orderBy(asc(missionDrugSheetRows.createdAt));
  let room = DRUG_SHEET_LIMITS.rows - (await rowCount(tx, to.scope, session));
  let copied = 0;
  for (const s of source) {
    if (room < 1) break;
    const row = await insertRow(
      tx,
      to.scope,
      { drugKey: s.drugKey, name: s.name, strength: s.strength },
      { id: session.userId, name: byName },
      now,
      { amountUnit: s.amountUnit, needed: s.needed, neededAmount: s.neededAmount, neededNote: s.neededNote, neededByName: s.neededByName, neededAt: s.neededAt },
      { copiedFrom: from.scope.missionName },
    );
    if (row) {
      copied++;
      room--;
    }
  }
  return copied;
}
