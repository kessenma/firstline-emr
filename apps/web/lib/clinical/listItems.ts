// Docs: https://docs.firstline.care/clinicians/patient-chart/
// lib/clinical/listItems.ts
// The one place that reads and writes patient_list_items and keeps the six old text columns on
// `patients` as summaries of them (OpenEMR compatibility plan, D2 and D5).
//
// Every function takes a database handle: the app's `db` or a transaction from
// `db.transaction(...)`. Given `db`, a write opens its own transaction; given a transaction, it
// runs inside it, so a caller (the Phase 2 import, a route that also updates the patient row)
// can group several writes and roll them back together.
//
// Writes are always quiet: they never send notifications or touch the care team (callers decide
// on side effects), so the Phase 2 import can call them directly (D8).
//
// Every write takes the actor (staff on the web or the phone, the patient, an import) and records
// each real change to a row in the chart change record (lib/patient/chartChanges.ts, patient
// portal D13) in the same transaction: one row per item created, edited or removed, none when a
// request changes nothing (a retry, the same values again).

import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { patientListItems, patients, users } from "@/db/schema";
import type { PatientListItem } from "@/db/schema";
import {
  LEGACY_COLUMNS,
  NO_KNOWN_ALLERGIES,
  isNoKnownAllergies,
  summarize,
  type LegacyColumn,
  type ListItemInput,
  type ListItemKind,
  type ListItemRow,
  type ListItemSource,
  type ListItemStatus,
  type UpdateListItemRequest,
} from "@firstline/shared/clinical";
import { planLegacyItems, type LegacyFields } from "./bridge";
import { recordFromSnapshot, snapshotPatient } from "@/lib/fhir/api/deletions";
import {
  diffFields,
  recordChartChange,
  resolveChartActor,
  type ChartActor,
} from "@/lib/patient/chartChanges";

type AppDb = typeof appDb;
/** A transaction handle from `db.transaction`. */
export type ClinicalTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
/** Either the app's database or an open transaction. */
export type DbOrTx = AppDb | ClinicalTx;

/** Who made a change. `name` is looked up from `users` when left out. */
export interface ListItemUser {
  id: string | null;
  name?: string | null;
}

export interface ListItemWriteOptions {
  source: ListItemSource;
  user?: ListItemUser | null;
  /** Who the chart change record names for each row this write creates or changes. */
  actor: ChartActor;
}

/** The fields of a list row the chart change record compares (never ids or times). */
export const RECORDED_ITEM_FIELDS = [
  "text",
  "status",
  "codeSystem",
  "code",
  "codeDisplay",
  "startDate",
  "endDate",
  "note",
  "relation",
  "reaction",
  "severity",
  "doseText",
] as const satisfies readonly (keyof PatientListItem)[];

/** One "create" row per new list row: every field it was created with. */
async function recordCreated(
  tx: ClinicalTx,
  patientId: string,
  rows: readonly PatientListItem[],
  actor: ChartActor,
): Promise<void> {
  if (rows.length === 0) return;
  const who = await resolveChartActor(tx, actor);
  for (const row of rows) {
    await recordChartChange(tx, {
      patientId,
      actor: who,
      target: "list_item",
      targetId: row.id,
      itemKind: row.kind,
      action: "create",
      changes: diffFields<PatientListItem>(null, row, RECORDED_ITEM_FIELDS),
    });
  }
}

export type ClinicalListErrorCode = "patient_not_found" | "id_conflict" | "allergy_conflict";

export class ClinicalListError extends Error {
  constructor(
    public readonly code: ClinicalListErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ClinicalListError";
  }
}

/** Snake-case column → Drizzle key on `patients`. */
const PATIENT_COLUMN = {
  pmhx: "pmhx",
  pshx: "pshx",
  famhx: "famhx",
  allergies: "allergies",
  current_meds: "currentMeds",
  prev_meds: "prevMeds",
} as const satisfies Record<LegacyColumn, keyof typeof patients.$inferSelect>;

type LegacyTexts = Record<LegacyColumn, string | null>;

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function isTx(handle: DbOrTx): handle is ClinicalTx {
  return typeof (handle as { rollback?: unknown }).rollback === "function";
}

/** Runs `fn` in a transaction: the caller's, or a new one. */
async function inTx<T>(handle: DbOrTx, fn: (tx: ClinicalTx) => Promise<T>): Promise<T> {
  if (isTx(handle)) return fn(handle);
  return (handle as AppDb).transaction(fn);
}

let lastCreatedMs = 0;
/**
 * Creation times that strictly increase within this process. Rows made in one transaction would
 * otherwise share `now()`, and the summaries are ordered by creation time.
 */
function nextCreatedAt(): Date {
  const now = Date.now();
  lastCreatedMs = now > lastCreatedMs ? now : lastCreatedMs + 1;
  return new Date(lastCreatedMs);
}

function iso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

/** DB row → API shape. */
export function toListItemRow(row: PatientListItem): ListItemRow {
  return {
    id: row.id,
    patientId: row.patientId,
    kind: row.kind,
    text: row.text,
    codeSystem: row.codeSystem,
    code: row.code,
    codeDisplay: row.codeDisplay,
    status: row.status,
    startDate: row.startDate,
    endDate: row.endDate,
    note: row.note,
    source: row.source,
    recordedById: row.recordedById,
    recordedByName: row.recordedByName,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    relation: row.relation,
    reaction: row.reaction,
    severity: (row.severity as ListItemRow["severity"]) ?? null,
    doseText: row.doseText,
  };
}

async function resolveUser(
  tx: ClinicalTx,
  user: ListItemUser | null | undefined,
): Promise<{ id: string | null; name: string | null }> {
  if (!user) return { id: null, name: null };
  if (user.name !== undefined || !user.id) return { id: user.id, name: user.name ?? null };
  const [u] = await tx
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!u) return { id: null, name: null };
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return { id: user.id, name: name || u.email || null };
}

/** Locks the patient row for the rest of the transaction and returns its old text columns. */
async function lockPatient(tx: ClinicalTx, patientId: string): Promise<LegacyTexts> {
  const [row] = await tx
    .select({
      pmhx: patients.pmhx,
      pshx: patients.pshx,
      famhx: patients.famhx,
      allergies: patients.allergies,
      currentMeds: patients.currentMeds,
      prevMeds: patients.prevMeds,
    })
    .from(patients)
    .where(eq(patients.id, patientId))
    .for("update")
    .limit(1);
  if (!row) throw new ClinicalListError("patient_not_found", "Patient not found");
  return {
    pmhx: row.pmhx,
    pshx: row.pshx,
    famhx: row.famhx,
    allergies: row.allergies,
    current_meds: row.currentMeds,
    prev_meds: row.prevMeds,
  };
}

async function allRows(tx: DbOrTx, patientId: string): Promise<PatientListItem[]> {
  return tx
    .select()
    .from(patientListItems)
    .where(eq(patientListItems.patientId, patientId))
    .orderBy(asc(patientListItems.createdAt), asc(patientListItems.id));
}

interface NewRow {
  id?: string;
  kind: ListItemKind;
  text: string;
  status: "active" | "inactive";
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  note?: string | null;
  relation?: string | null;
  reaction?: string | null;
  severity?: string | null;
  doseText?: string | null;
}

async function insertRows(
  tx: ClinicalTx,
  patientId: string,
  rows: NewRow[],
  source: ListItemSource,
  user: { id: string | null; name: string | null },
): Promise<PatientListItem[]> {
  if (rows.length === 0) return [];
  const values = rows.map((r) => {
    const createdAt = nextCreatedAt();
    return {
      ...(r.id ? { id: r.id } : {}),
      patientId,
      kind: r.kind,
      text: r.text,
      codeSystem: r.codeSystem ?? null,
      code: r.code ?? null,
      codeDisplay: r.codeDisplay ?? null,
      status: r.status,
      startDate: r.startDate ?? null,
      endDate: r.endDate ?? null,
      note: r.note ?? null,
      relation: r.kind === "family_history" ? (r.relation ?? null) : null,
      reaction: r.kind === "allergy" ? (r.reaction ?? null) : null,
      severity: r.kind === "allergy" ? (r.severity ?? null) : null,
      doseText: r.kind === "medication" ? (r.doseText ?? null) : null,
      source,
      recordedById: user.id,
      recordedByName: user.name,
      createdAt,
      updatedAt: createdAt,
    };
  });
  return tx.insert(patientListItems).values(values).returning();
}

/**
 * Text in an old column that no row explains becomes rows (`legacy_text`). The columns are
 * written only from rows, so this finds text put there some other way: a writer not yet moved to
 * the rows, a restore of an old backup, or seed data. Lines that match a row of any status are
 * left alone, so a removed item never comes back this way.
 */
async function adoptColumnText(
  tx: ClinicalTx,
  patientId: string,
  texts: LegacyTexts,
  rows: PatientListItem[],
): Promise<PatientListItem[]> {
  const planned = planLegacyItems(texts, rows);
  if (planned.length === 0) return [];
  return insertRows(tx, patientId, planned, "legacy_text", { id: null, name: null });
}

/**
 * Adding a real allergy makes an active "no known allergies" row untrue: mark it inactive, and
 * record that change under the same actor as the allergy.
 */
async function retireNoKnownAllergies(
  tx: ClinicalTx,
  patientId: string,
  added: readonly { kind: ListItemKind; status: string; code?: string | null; codeSystem?: string | null }[],
  actor: ChartActor,
): Promise<void> {
  const realAllergy = added.some(
    (i) => i.kind === "allergy" && i.status === "active" && !isNoKnownAllergies(i),
  );
  if (!realAllergy) return;
  const retired = await tx
    .update(patientListItems)
    .set({ status: "inactive", updatedAt: new Date() })
    .where(
      and(
        eq(patientListItems.patientId, patientId),
        eq(patientListItems.kind, "allergy"),
        eq(patientListItems.status, "active"),
        eq(patientListItems.code, NO_KNOWN_ALLERGIES.code),
        eq(patientListItems.codeSystem, NO_KNOWN_ALLERGIES.codeSystem),
      ),
    )
    .returning({ id: patientListItems.id, kind: patientListItems.kind });
  if (retired.length === 0) return;
  const who = await resolveChartActor(tx, actor);
  for (const row of retired) {
    await recordChartChange(tx, {
      patientId,
      actor: who,
      target: "list_item",
      targetId: row.id,
      itemKind: row.kind,
      action: "update",
      changes: [{ field: "status", before: "active", after: "inactive" }],
    });
  }
}

/** Rewrites the given old columns from the rows; writes the patient only when text changed. */
async function writeSummaries(
  tx: ClinicalTx,
  patientId: string,
  current: LegacyTexts,
  columns: readonly LegacyColumn[] = LEGACY_COLUMNS,
): Promise<LegacyTexts> {
  const rows = await allRows(tx, patientId);
  const next: LegacyTexts = { ...current };
  const set: Record<string, string | null | Date> = {};
  for (const column of columns) {
    const text = summarize(rows, column);
    next[column] = text;
    if ((current[column] ?? null) !== text) set[PATIENT_COLUMN[column]] = text;
  }
  if (Object.keys(set).length > 0) {
    set.updatedAt = new Date();
    await tx.update(patients).set(set).where(eq(patients.id, patientId));
  }
  return next;
}

/** Shared frame of every write: lock, adopt stray column text, act, refresh summaries. */
async function writeFrame<T>(
  handle: DbOrTx,
  patientId: string,
  act: (tx: ClinicalTx, rows: PatientListItem[]) => Promise<T>,
): Promise<T> {
  return inTx(handle, async (tx) => {
    const texts = await lockPatient(tx, patientId);
    const before = await allRows(tx, patientId);
    const adopted = await adoptColumnText(tx, patientId, texts, before);
    const result = await act(tx, [...before, ...adopted]);
    // Rewrite every column: cheap, and it also settles columns that adoption touched.
    await writeSummaries(tx, patientId, texts);
    return result;
  });
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

export interface ListItemsQuery {
  /** One kind, or several; all kinds when left out. */
  kind?: ListItemKind | readonly ListItemKind[];
  /** Include `entered_in_error` rows (default false). */
  includeEnteredInError?: boolean;
}

/** A patient's items in creation order. */
export async function getListItems(
  handle: DbOrTx,
  patientId: string,
  query: ListItemsQuery = {},
): Promise<ListItemRow[]> {
  const kinds = query.kind === undefined ? [] : Array.isArray(query.kind) ? query.kind : [query.kind];
  const where = [eq(patientListItems.patientId, patientId)];
  if (kinds.length === 1) where.push(eq(patientListItems.kind, kinds[0] as ListItemKind));
  else if (kinds.length > 1) where.push(inArray(patientListItems.kind, kinds as ListItemKind[]));
  if (!query.includeEnteredInError) where.push(ne(patientListItems.status, "entered_in_error"));
  const rows = await handle
    .select()
    .from(patientListItems)
    .where(and(...where))
    .orderBy(asc(patientListItems.createdAt), asc(patientListItems.id));
  return rows.map(toListItemRow);
}

/** One item of a patient, or null (also null when it belongs to another patient). */
export async function getListItem(
  handle: DbOrTx,
  patientId: string,
  itemId: string,
): Promise<ListItemRow | null> {
  const [row] = await handle
    .select()
    .from(patientListItems)
    .where(and(eq(patientListItems.id, itemId), eq(patientListItems.patientId, patientId)))
    .limit(1);
  return row ? toListItemRow(row) : null;
}

/** Summaries the rows give right now, without writing anything. */
export async function computeSummaries(handle: DbOrTx, patientId: string): Promise<LegacyTexts> {
  const rows = await allRows(handle, patientId);
  const out = {} as LegacyTexts;
  for (const column of LEGACY_COLUMNS) out[column] = summarize(rows, column);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------

/**
 * Creates items (already validated, e.g. with `validateCreateListItems`). A client-made `id`
 * that already exists on this patient returns the existing row unchanged, so an offline client
 * can retry; one that belongs to another patient throws `id_conflict`. Throws
 * `patient_not_found` when the patient doesn't exist.
 */
export async function createListItems(
  handle: DbOrTx,
  patientId: string,
  items: readonly ListItemInput[],
  opts: ListItemWriteOptions,
): Promise<ListItemRow[]> {
  return writeFrame(handle, patientId, async (tx) => {
    const ids = items.map((i) => i.id).filter((v): v is string => !!v);
    const existing = ids.length
      ? await tx.select().from(patientListItems).where(inArray(patientListItems.id, ids))
      : [];
    const byId = new Map(existing.map((r) => [r.id, r]));
    for (const r of existing) {
      if (r.patientId !== patientId) {
        throw new ClinicalListError("id_conflict", "An item with this id belongs to another patient");
      }
    }
    const user = await resolveUser(tx, opts.user);
    // New items only; an id sent twice in one request is created once.
    const seen = new Set<string>(byId.keys());
    const fresh = items.filter((i) => {
      if (!i.id) return true;
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
    const created = await insertRows(
      tx,
      patientId,
      fresh.map((i) => ({ ...i, status: i.status ?? "active" })),
      opts.source,
      user,
    );
    await recordCreated(tx, patientId, created, opts.actor);
    await retireNoKnownAllergies(tx, patientId, created, opts.actor);
    // Answer in request order (Postgres returns a multi-row insert in VALUES order).
    const rowFor = new Map<ListItemInput, PatientListItem>();
    fresh.forEach((item, k) => rowFor.set(item, created[k]));
    for (const r of created) byId.set(r.id, r);
    const out: ListItemRow[] = [];
    const answered = new Set<string>();
    for (const item of items) {
      const row = rowFor.get(item) ?? (item.id ? byId.get(item.id) : undefined);
      if (!row || answered.has(row.id)) continue;
      answered.add(row.id);
      out.push(toListItemRow(row));
    }
    return out;
  });
}

/** PATCH changes. Like `UpdateListItemRequest`, but any status, `entered_in_error` included. */
export type ListItemChanges = Omit<UpdateListItemRequest, "status"> & { status?: ListItemStatus };

/**
 * Edits an item (changes already validated with `validateUpdateListItem` for its kind).
 * Returns null when the item isn't this patient's. Records the fields that changed (action
 * `remove` when this made the item entered in error); an edit that changes nothing records
 * nothing.
 */
export async function updateListItem(
  handle: DbOrTx,
  patientId: string,
  itemId: string,
  changes: ListItemChanges,
  actor: ChartActor,
): Promise<ListItemRow | null> {
  return writeFrame(handle, patientId, async (tx) => {
    const [row] = await tx
      .select()
      .from(patientListItems)
      .where(and(eq(patientListItems.id, itemId), eq(patientListItems.patientId, patientId)))
      .limit(1);
    if (!row) return null;
    // "No known allergies" can't be made active while a real allergy is active.
    if (changes.status === "active" && row.status !== "active" && isNoKnownAllergies(row)) {
      const [real] = await tx
        .select({ id: patientListItems.id })
        .from(patientListItems)
        .where(
          and(
            eq(patientListItems.patientId, patientId),
            eq(patientListItems.kind, "allergy"),
            eq(patientListItems.status, "active"),
            ne(patientListItems.id, row.id),
          ),
        )
        .limit(1);
      if (real) {
        throw new ClinicalListError(
          "allergy_conflict",
          "An allergy is recorded: mark it inactive or remove it first.",
        );
      }
    }
    const set: Partial<typeof patientListItems.$inferInsert> = { updatedAt: new Date() };
    const assign = <K extends keyof ListItemChanges & keyof typeof patientListItems.$inferInsert>(
      key: K,
    ) => {
      if (changes[key] !== undefined) (set as Record<string, unknown>)[key] = changes[key];
    };
    assign("text");
    assign("codeSystem");
    assign("code");
    assign("codeDisplay");
    assign("status");
    assign("startDate");
    assign("endDate");
    assign("note");
    if (row.kind === "family_history") assign("relation");
    if (row.kind === "allergy") {
      assign("reaction");
      assign("severity");
    }
    if (row.kind === "medication") assign("doseText");
    // Made active again without a new end date: the old resolved / stopped date no longer holds.
    if (changes.status === "active" && row.status !== "active" && changes.endDate === undefined) {
      set.endDate = null;
    }
    // Clearing the code clears its system and display too.
    if (changes.code === null) {
      set.codeSystem = null;
      set.codeDisplay = null;
    }
    const [updated] = await tx
      .update(patientListItems)
      .set(set)
      .where(eq(patientListItems.id, itemId))
      .returning();
    const removed = updated.status === "entered_in_error" && row.status !== "entered_in_error";
    await recordChartChange(tx, {
      patientId,
      actor,
      target: "list_item",
      targetId: updated.id,
      itemKind: updated.kind,
      action: removed ? "remove" : "update",
      changes: diffFields<PatientListItem>(row, updated, RECORDED_ITEM_FIELDS),
    });
    if (row.status !== "active" && updated.status === "active") {
      await retireNoKnownAllergies(tx, patientId, [updated], actor);
    }
    return toListItemRow(updated);
  });
}

/**
 * Removes an item: status `entered_in_error`, never a hard delete (D10). Returns null when the
 * item isn't this patient's; removing twice is harmless (and records nothing the second time).
 */
export async function removeListItem(
  handle: DbOrTx,
  patientId: string,
  itemId: string,
  actor: ChartActor,
): Promise<ListItemRow | null> {
  return updateListItem(handle, patientId, itemId, { status: "entered_in_error" }, actor);
}

/**
 * The old-field bridge (D5). For each old field present, lines that match no item of the
 * column's kind (any status) become rows; missing lines are ignored; nothing is edited or
 * removed. The text is never written to the column: the column is rewritten from the rows.
 * Use `source: "legacy_app"` for old clients, `"clinician"` for a staff form sent as text
 * (draft publish), `"patient"` for the intake form. Returns the rows it created.
 */
export async function applyLegacyText(
  handle: DbOrTx,
  patientId: string,
  fields: LegacyFields,
  opts: ListItemWriteOptions,
): Promise<ListItemRow[]> {
  return writeFrame(handle, patientId, async (tx, rows) => {
    const planned = planLegacyItems(fields, rows);
    if (planned.length === 0) return [];
    const user = await resolveUser(tx, opts.user);
    const created = await insertRows(tx, patientId, planned, opts.source, user);
    await recordCreated(tx, patientId, created, opts.actor);
    await retireNoKnownAllergies(tx, patientId, created, opts.actor);
    return created.map(toListItemRow);
  });
}

/**
 * Deletes rows an import created (undo of that import) and rewrites the old columns from the
 * rows that remain. The only hard delete: imported rows nobody edited. Unlike every other write
 * it doesn't adopt stray column text first, which would bring the removed items back as
 * "from old record" rows. Returns how many rows were deleted.
 */
export async function deleteImportedListItems(
  handle: DbOrTx,
  patientId: string,
  itemIds: readonly string[],
): Promise<number> {
  if (itemIds.length === 0) return 0;
  return inTx(handle, async (tx) => {
    const texts = await lockPatient(tx, patientId);
    // What the FHIR API served of this patient, before the delete (deletion records, Phase 7).
    const snapshot = await snapshotPatient(tx, patientId);
    const deleted = await tx
      .delete(patientListItems)
      .where(
        and(
          eq(patientListItems.patientId, patientId),
          eq(patientListItems.source, "import"),
          inArray(patientListItems.id, [...itemIds]),
        ),
      )
      .returning({ id: patientListItems.id });
    await recordFromSnapshot(tx, snapshot, { listItemIds: deleted.map((d) => d.id) });
    await writeSummaries(tx, patientId, texts);
    return deleted.length;
  });
}

/**
 * Rewrites the six old columns from the rows (after adopting stray column text, see
 * `applyLegacyText`). For callers that changed rows some other way, e.g. a restore.
 */
export async function refreshSummaries(handle: DbOrTx, patientId: string): Promise<LegacyTexts> {
  return inTx(handle, async (tx) => {
    const texts = await lockPatient(tx, patientId);
    const before = await allRows(tx, patientId);
    await adoptColumnText(tx, patientId, texts, before);
    return writeSummaries(tx, patientId, texts);
  });
}

