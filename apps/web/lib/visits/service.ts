// lib/visits/service.ts
// The one place that reads and writes visits (`patient_encounters`) and their vitals and lab
// results (`patient_observations`), OpenEMR compatibility Phase 4. Routes, the Phase 2 import,
// the phone's uploads and the video-call hooks all call it (contract: ./types.ts).
//
// Every function takes the app's `db` or an open transaction; given `db`, a write opens its own
// transaction. Writes are quiet (no notifications, no care-team changes), so import can call
// them directly (D8). Units are stored as entered; conversion is for display only.

import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import {
  missions,
  notes,
  patientEncounters,
  patientObservations,
  patients,
  users,
  type NewPatientObservation,
  type PatientEncounter,
  type PatientObservation,
} from "@/db/schema";
import {
  encounterStatusForCall,
  RESTORE_WINDOW_MINUTES,
  type CreateObservationsRequest,
  type EncounterInput,
  type EncounterRow,
  type EncounterSource,
  type EncounterSummary,
  type ObservationInput,
  type ObservationRow,
  type ObservationSource,
  type UpdateEncounterRequest,
  type UpdateObservationRequest,
  type VideoCallStatus,
} from "@firstline/shared/visits";
import { OPEN_ENCOUNTER_STATUSES, pickDayVisit } from "./rules";
import { restoreRefusal } from "./restore";
import type {
  CreateObservationsResult,
  ListEncountersOptions,
  ListObservationsOptions,
  VisitsDbOrTx,
  VisitsService,
  VisitsTx,
  VisitsUser,
  VisitsWriteSource,
} from "./types";

type AppDb = typeof appDb;

export type VisitsErrorCode =
  | "patient_not_found"
  | "id_conflict"
  | "encounter_not_found"
  | "encounter_removed"
  | "observation_removed"
  | "mission_not_found"
  | "restore_not_allowed"
  | "restore_expired"
  | "restore_unavailable"
  | "observation_not_removed"
  | "invalid";

/** Why a removed visit can't be brought back (shown as they are). */
export const RESTORE_MESSAGES = {
  notAllowed: "Only the person who removed this visit, or an admin, can bring it back.",
  expired: `This visit was removed more than ${RESTORE_WINDOW_MINUTES} minutes ago, so it can't be brought back. Add it again instead.`,
  unavailable: "This visit was removed before undo was possible, so it can't be brought back. Add it again instead.",
} as const;

/** Why a removed vital or lab result can't be brought back (Q108; shown as they are). */
export const OBSERVATION_RESTORE_MESSAGES = {
  notAllowed: "Only the person who removed this reading, or an admin, can bring it back.",
  expired: `This reading was removed more than ${RESTORE_WINDOW_MINUTES} minutes ago, so it can't be brought back. Add it again instead.`,
  unavailable: "This reading was removed before undo was possible, so it can't be brought back. Add it again instead.",
  notRemoved: "This reading isn't removed.",
  visitRemoved: "This reading's visit was removed, so the reading can't come back on its own.",
} as const;

export class VisitsError extends Error {
  constructor(
    public readonly code: VisitsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "VisitsError";
  }
}

const REMOVED = "entered_in_error" as const;
// How far around a measurement the day's-visit query looks; the exact rule is in rules.ts.
const DAY_QUERY_SLACK_MS = 40 * 3_600_000;

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function isTx(handle: VisitsDbOrTx): handle is VisitsTx {
  return typeof (handle as { rollback?: unknown }).rollback === "function";
}

async function inTx<T>(handle: VisitsDbOrTx, fn: (tx: VisitsTx) => Promise<T>): Promise<T> {
  if (isTx(handle)) return fn(handle);
  return (handle as AppDb).transaction(fn);
}

function iso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function isoOrNull(v: Date | string | null): string | null {
  return v === null ? null : iso(v);
}

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** DB row → API shape. */
export function toEncounterRow(r: PatientEncounter): EncounterRow {
  return {
    id: r.id,
    patientId: r.patientId,
    class: r.class,
    status: r.status,
    startAt: iso(r.startAt),
    endAt: isoOrNull(r.endAt),
    reasonText: r.reasonText,
    missionId: r.missionId,
    videoCallSessionId: r.videoCallSessionId,
    source: r.source,
    recordedById: r.recordedById,
    recordedByName: r.recordedByName,
    note: r.note,
    removedAt: r.removedAt ? iso(r.removedAt) : null,
    removedById: r.removedById ?? null,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

/** DB row → API shape. `value_num` is numeric in Postgres; always a number (or null) here. */
export function toObservationRow(r: PatientObservation): ObservationRow {
  return {
    id: r.id,
    patientId: r.patientId,
    encounterId: r.encounterId,
    category: r.category,
    codeSystem: r.codeSystem,
    code: r.code,
    codeDisplay: r.codeDisplay,
    text: r.text,
    valueNum: num(r.valueNum),
    unit: r.unit,
    valueText: r.valueText,
    components: r.components ?? null,
    referenceRangeText: r.referenceRangeText,
    effectiveAt: iso(r.effectiveAt),
    status: r.status,
    note: r.note,
    source: r.source,
    recordedById: r.recordedById,
    recordedByName: r.recordedByName,
    removedAt: r.removedAt ? iso(r.removedAt) : null,
    removedById: r.removedById ?? null,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
  };
}

async function resolveUser(
  tx: VisitsTx,
  user: VisitsUser | null | undefined,
): Promise<{ id: string | null; name: string | null }> {
  if (!user?.id) return { id: null, name: user?.name ?? null };
  const [u] = await tx
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  // An id that names no user (a deleted account) keeps the name only: the column is a foreign key.
  if (!u) return { id: null, name: user.name ?? null };
  if (user.name !== undefined && user.name !== null) return { id: user.id, name: user.name };
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return { id: user.id, name: name || u.email || null };
}

/**
 * Serializes visit writes for one patient (two clinicians adding vitals at once share one day's
 * visit instead of making two) without locking the patient row itself. Throws
 * `patient_not_found` when the patient doesn't exist.
 */
async function lockPatientVisits(tx: VisitsTx, patientId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`visits:${patientId}`}, 0))`);
  const [p] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!p) throw new VisitsError("patient_not_found", "Patient not found");
}

function encounterSource(source: VisitsWriteSource): EncounterSource {
  return source;
}

function observationSource(source: VisitsWriteSource): ObservationSource {
  return source === "import" ? "import" : "clinician";
}

async function assertMission(tx: VisitsTx, missionId: string | null | undefined): Promise<void> {
  if (!missionId) return;
  const [m] = await tx.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
  if (!m) throw new VisitsError("mission_not_found", "missionId names no mission");
}

function hasValue(v: {
  valueNum?: number | null;
  valueText?: string | null;
  components?: unknown[] | null;
}): boolean {
  return v.valueNum != null || (v.valueText != null && v.valueText !== "") || (v.components?.length ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

export async function getEncounter(
  handle: VisitsDbOrTx,
  patientId: string,
  encounterId: string,
): Promise<EncounterRow | null> {
  const [r] = await handle
    .select()
    .from(patientEncounters)
    .where(and(eq(patientEncounters.id, encounterId), eq(patientEncounters.patientId, patientId)))
    .limit(1);
  return r ? toEncounterRow(r) : null;
}

export async function getObservation(
  handle: VisitsDbOrTx,
  patientId: string,
  observationId: string,
): Promise<ObservationRow | null> {
  const [r] = await handle
    .select()
    .from(patientObservations)
    .where(and(eq(patientObservations.id, observationId), eq(patientObservations.patientId, patientId)))
    .limit(1);
  return r ? toObservationRow(r) : null;
}

/** Newest first, each with its observation count (removed ones not counted) and note ids. */
export async function listEncounters(
  handle: VisitsDbOrTx,
  patientId: string,
  opts: ListEncountersOptions = {},
): Promise<EncounterSummary[]> {
  const rows = await handle
    .select()
    .from(patientEncounters)
    .where(
      and(
        eq(patientEncounters.patientId, patientId),
        opts.all ? undefined : ne(patientEncounters.status, REMOVED),
      ),
    )
    .orderBy(desc(patientEncounters.startAt), desc(patientEncounters.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const counts = await handle
    .select({ encounterId: patientObservations.encounterId, n: sql<number>`count(*)::int` })
    .from(patientObservations)
    .where(
      and(
        eq(patientObservations.patientId, patientId),
        inArray(patientObservations.encounterId, ids),
        ne(patientObservations.status, REMOVED),
      ),
    )
    .groupBy(patientObservations.encounterId);
  const countBy = new Map(counts.map((c) => [c.encounterId, Number(c.n)]));

  const noteRows = await handle
    .select({ id: notes.id, encounterId: notes.encounterId })
    .from(notes)
    .where(and(eq(notes.patientId, patientId), inArray(notes.encounterId, ids)))
    .orderBy(asc(notes.date), asc(notes.id));
  const notesBy = new Map<string, string[]>();
  for (const n of noteRows) {
    if (!n.encounterId) continue;
    const list = notesBy.get(n.encounterId) ?? [];
    list.push(n.id);
    notesBy.set(n.encounterId, list);
  }

  return rows.map((r) => ({
    ...toEncounterRow(r),
    observationCount: countBy.get(r.id) ?? 0,
    noteIds: notesBy.get(r.id) ?? [],
  }));
}

/** Newest measurement first. */
export async function listObservations(
  handle: VisitsDbOrTx,
  patientId: string,
  opts: ListObservationsOptions = {},
): Promise<ObservationRow[]> {
  const rows = await handle
    .select()
    .from(patientObservations)
    .where(
      and(
        eq(patientObservations.patientId, patientId),
        opts.category ? eq(patientObservations.category, opts.category) : undefined,
        opts.encounterId ? eq(patientObservations.encounterId, opts.encounterId) : undefined,
        opts.all ? undefined : ne(patientObservations.status, REMOVED),
      ),
    )
    .orderBy(desc(patientObservations.effectiveAt), desc(patientObservations.createdAt), asc(patientObservations.id));
  return rows.map(toObservationRow);
}

/**
 * The visit a note or prescription may point at: this patient's and not removed. Null
 * otherwise (the caller decides whether that is an error).
 */
export async function findLinkableEncounter(
  handle: VisitsDbOrTx,
  patientId: string,
  encounterId: string,
): Promise<EncounterRow | null> {
  const enc = await getEncounter(handle, patientId, encounterId);
  return enc && enc.status !== REMOVED ? enc : null;
}

/** The id of the visit made for a video call of this patient, or null. */
export async function encounterIdForCall(
  handle: VisitsDbOrTx,
  patientId: string,
  videoCallSessionId: string,
): Promise<string | null> {
  const [r] = await handle
    .select({ id: patientEncounters.id })
    .from(patientEncounters)
    .where(
      and(
        eq(patientEncounters.videoCallSessionId, videoCallSessionId),
        eq(patientEncounters.patientId, patientId),
      ),
    )
    .limit(1);
  return r?.id ?? null;
}

// ---------------------------------------------------------------------------------------------
// Visits
// ---------------------------------------------------------------------------------------------

/**
 * Creates a visit (input already validated with `validateCreateEncounter`). A client-made `id`
 * that already exists on this patient returns that row unchanged (retry-safe); one that belongs
 * to another patient throws `id_conflict`.
 */
export async function createEncounter(
  handle: VisitsDbOrTx,
  patientId: string,
  input: EncounterInput,
  user: VisitsUser,
  source: VisitsWriteSource = "clinician",
): Promise<EncounterRow> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    if (input.id) {
      const [existing] = await tx
        .select()
        .from(patientEncounters)
        .where(eq(patientEncounters.id, input.id))
        .limit(1);
      if (existing) {
        if (existing.patientId !== patientId) {
          throw new VisitsError("id_conflict", "A visit with this id belongs to another patient");
        }
        return toEncounterRow(existing);
      }
    }
    if (input.endAt && new Date(input.endAt) < new Date(input.startAt)) {
      throw new VisitsError("invalid", "endAt is before startAt");
    }
    await assertMission(tx, input.missionId);
    const who = await resolveUser(tx, user);
    const [row] = await tx
      .insert(patientEncounters)
      .values({
        ...(input.id ? { id: input.id } : {}),
        patientId,
        class: input.class,
        status: input.status ?? "in_progress",
        startAt: new Date(input.startAt),
        endAt: input.endAt ? new Date(input.endAt) : null,
        reasonText: input.reasonText ?? null,
        missionId: input.missionId ?? null,
        note: input.note ?? null,
        source: encounterSource(source),
        recordedById: who.id,
        recordedByName: who.name,
      })
      .onConflictDoNothing({ target: patientEncounters.id })
      .returning();
    if (row) return toEncounterRow(row);
    // Lost a race with the same id on another patient (this patient's writes are serialized).
    throw new VisitsError("id_conflict", "A visit with this id belongs to another patient");
  });
}

/**
 * Edits a visit (patch already validated with `validateUpdateEncounter`). `entered_in_error`
 * removes it and, in the same transaction, every observation in it, recording when, by whom and
 * the status each had so `restoreEncounter` can undo it (Q95). A removed visit can't be edited
 * (`encounter_removed`); removing it again returns it unchanged. Null when the visit isn't this
 * patient's.
 */
export async function updateEncounter(
  handle: VisitsDbOrTx,
  patientId: string,
  encounterId: string,
  patch: UpdateEncounterRequest,
  user: VisitsUser,
  now: Date = new Date(),
): Promise<EncounterRow | null> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    const [cur] = await tx
      .select()
      .from(patientEncounters)
      .where(and(eq(patientEncounters.id, encounterId), eq(patientEncounters.patientId, patientId)))
      .limit(1);
    if (!cur) return null;
    if (cur.status === REMOVED) {
      if (patch.status === REMOVED) return toEncounterRow(cur);
      throw new VisitsError("encounter_removed", "This visit was removed");
    }

    const startAt = patch.startAt !== undefined ? new Date(patch.startAt) : cur.startAt;
    const endAt =
      patch.endAt !== undefined ? (patch.endAt === null ? null : new Date(patch.endAt)) : cur.endAt;
    // Checked only when the patch moves a time, so a visit can always be removed.
    const movesTime = patch.startAt !== undefined || patch.endAt !== undefined;
    if (movesTime && endAt && endAt < startAt) {
      throw new VisitsError("invalid", "endAt is before startAt");
    }
    if (patch.missionId !== undefined) await assertMission(tx, patch.missionId);

    const removing = patch.status === REMOVED;
    const remover = removing ? await resolveUser(tx, user) : null;
    const set: Partial<typeof patientEncounters.$inferInsert> = { updatedAt: now };
    if (patch.class !== undefined) set.class = patch.class;
    if (patch.status !== undefined) set.status = patch.status;
    if (patch.startAt !== undefined) set.startAt = startAt;
    if (patch.endAt !== undefined) set.endAt = endAt;
    if (patch.reasonText !== undefined) set.reasonText = patch.reasonText;
    if (patch.missionId !== undefined) set.missionId = patch.missionId;
    if (patch.note !== undefined) set.note = patch.note;
    if (removing) {
      set.removedAt = now;
      set.removedById = remover?.id ?? null;
      set.removedFromStatus = cur.status;
    }

    const [row] = await tx
      .update(patientEncounters)
      .set(set)
      .where(eq(patientEncounters.id, encounterId))
      .returning();

    if (removing) {
      // Only rows still in the chart go with the visit; ones removed earlier keep their own
      // removal (and stay removed if the visit is restored).
      await tx
        .update(patientObservations)
        .set({
          status: REMOVED,
          updatedAt: now,
          removedAt: now,
          removedById: remover?.id ?? null,
          removedFromStatus: sql`${patientObservations.status}`,
          removedWithVisit: true,
        })
        .where(and(eq(patientObservations.encounterId, encounterId), ne(patientObservations.status, REMOVED)));
    }
    return toEncounterRow(row);
  });
}

/** Who asks to bring a removed visit back. */
export interface RestoreActor {
  id: string;
  isAdmin: boolean;
}

/**
 * Brings back a removed visit and exactly the vitals and lab results removed with it (Q95):
 * within RESTORE_WINDOW_MS of the removal, by the person who removed it or an admin. Each row gets
 * the status it had. Observations removed on their own before stay removed. A visit that isn't
 * removed comes back unchanged with no observations (a retried restore). Null when the visit
 * isn't this patient's. `now` is for tests.
 */
export async function restoreEncounter(
  handle: VisitsDbOrTx,
  patientId: string,
  encounterId: string,
  actor: RestoreActor,
  now: Date = new Date(),
): Promise<{ encounter: EncounterRow; observations: ObservationRow[] } | null> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    const [cur] = await tx
      .select()
      .from(patientEncounters)
      .where(and(eq(patientEncounters.id, encounterId), eq(patientEncounters.patientId, patientId)))
      .limit(1);
    if (!cur) return null;
    if (cur.status !== REMOVED) return { encounter: toEncounterRow(cur), observations: [] };
    const refusal = restoreRefusal(cur, actor, now);
    if (refusal === "restore_unavailable") throw new VisitsError(refusal, RESTORE_MESSAGES.unavailable);
    if (refusal === "restore_not_allowed") throw new VisitsError(refusal, RESTORE_MESSAGES.notAllowed);
    if (refusal === "restore_expired") throw new VisitsError(refusal, RESTORE_MESSAGES.expired);

    const [row] = await tx
      .update(patientEncounters)
      .set({ status: cur.removedFromStatus ?? "finished", removedAt: null, removedById: null, removedFromStatus: null, updatedAt: now })
      .where(eq(patientEncounters.id, encounterId))
      .returning();
    const back = await tx
      .update(patientObservations)
      .set({
        status: sql`coalesce(${patientObservations.removedFromStatus}, 'final')`,
        removedAt: null,
        removedById: null,
        removedFromStatus: null,
        removedWithVisit: false,
        updatedAt: now,
      })
      .where(
        and(
          eq(patientObservations.encounterId, encounterId),
          eq(patientObservations.status, REMOVED),
          eq(patientObservations.removedWithVisit, true),
        ),
      )
      .returning();
    return { encounter: toEncounterRow(row), observations: back.map(toObservationRow) };
  });
}

// ---------------------------------------------------------------------------------------------
// Observations
// ---------------------------------------------------------------------------------------------

/** The day's open visit for `refIso`, or a new in-person one (Q73). Caller holds the lock. */
async function dayVisit(
  tx: VisitsTx,
  patientId: string,
  refIso: string,
  day: { localDate?: string; utcOffsetMinutes?: number | null },
  who: { id: string | null; name: string | null },
): Promise<PatientEncounter> {
  const refMs = Date.parse(refIso);
  const candidates = await tx
    .select()
    .from(patientEncounters)
    .where(
      and(
        eq(patientEncounters.patientId, patientId),
        inArray(patientEncounters.status, [...OPEN_ENCOUNTER_STATUSES]),
        gte(patientEncounters.startAt, new Date(refMs - DAY_QUERY_SLACK_MS)),
        lte(patientEncounters.startAt, new Date(refMs + DAY_QUERY_SLACK_MS)),
      ),
    );
  const picked = pickDayVisit(candidates, refIso, day.localDate, day.utcOffsetMinutes);
  if (picked) return picked;
  const [created] = await tx
    .insert(patientEncounters)
    .values({
      patientId,
      class: "AMB",
      status: "in_progress",
      startAt: new Date(refMs),
      source: "clinician",
      recordedById: who.id,
      recordedByName: who.name,
    })
    .returning();
  return created;
}

/**
 * A create request plus the client's UTC offset in minutes east of UTC, when it sent one (it
 * makes "the day" exact; see rules.ts).
 */
export type CreateObservationsInput = CreateObservationsRequest & { utcOffsetMinutes?: number | null };

/**
 * Creates observations (request already validated with `validateCreateObservations`).
 * Retry-safe like `createEncounter`. An item naming a visit must name one of this patient's
 * visits that isn't removed. Items without a visit go into the day's open visit, else a new
 * in-person one; from import (`source = "import"`) they keep no visit.
 */
export async function createObservations(
  handle: VisitsDbOrTx,
  patientId: string,
  req: CreateObservationsInput,
  user: VisitsUser,
  source: VisitsWriteSource = "clinician",
): Promise<CreateObservationsResult> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    const items = req.items;

    const ids = items.map((i) => i.id).filter((v): v is string => !!v);
    const existing = ids.length
      ? await tx.select().from(patientObservations).where(inArray(patientObservations.id, ids))
      : [];
    for (const r of existing) {
      if (r.patientId !== patientId) {
        throw new VisitsError("id_conflict", "An observation with this id belongs to another patient");
      }
    }
    const byId = new Map(existing.map((r) => [r.id, r]));
    const seen = new Set<string>(byId.keys());
    const fresh = items.filter((i) => {
      if (!i.id) return true;
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });

    // Visits named by the new items must be this patient's and not removed.
    const named = [...new Set(fresh.map((i) => i.encounterId).filter((v): v is string => !!v))];
    if (named.length) {
      const found = await tx.select().from(patientEncounters).where(inArray(patientEncounters.id, named));
      const foundBy = new Map(found.map((e) => [e.id, e]));
      for (const id of named) {
        const e = foundBy.get(id);
        if (!e || e.patientId !== patientId) {
          throw new VisitsError("encounter_not_found", "encounterId names no visit of this patient");
        }
        if (e.status === REMOVED) throw new VisitsError("encounter_removed", "This visit was removed");
      }
    }

    const who = await resolveUser(tx, user);
    const unplaced = fresh.filter((i) => !i.encounterId);
    let placedIn: PatientEncounter | null = null;
    if (unplaced.length && source !== "import") {
      placedIn = await dayVisit(tx, patientId, unplaced[0].effectiveAt, req, who);
    }

    const values: NewPatientObservation[] = fresh.map((i: ObservationInput) => ({
      ...(i.id ? { id: i.id } : {}),
      patientId,
      encounterId: i.encounterId ?? placedIn?.id ?? null,
      category: i.category,
      codeSystem: i.codeSystem ?? null,
      code: i.code ?? null,
      codeDisplay: i.codeDisplay ?? null,
      text: i.text,
      valueNum: i.valueNum ?? null,
      unit: i.unit ?? null,
      valueText: i.valueText ?? null,
      components: i.components ?? null,
      referenceRangeText: i.referenceRangeText ?? null,
      effectiveAt: new Date(i.effectiveAt),
      status: "final",
      note: i.note ?? null,
      source: observationSource(source),
      recordedById: who.id,
      recordedByName: who.name,
    }));
    const created = values.length ? await tx.insert(patientObservations).values(values).returning() : [];

    // Answer in request order (Postgres returns a multi-row insert in VALUES order).
    const rowFor = new Map<ObservationInput, PatientObservation>();
    fresh.forEach((item, k) => rowFor.set(item, created[k]));
    for (const r of created) byId.set(r.id, r);
    const out: PatientObservation[] = [];
    const answered = new Set<string>();
    for (const item of items) {
      const row = rowFor.get(item) ?? (item.id ? byId.get(item.id) : undefined);
      if (!row || answered.has(row.id)) continue;
      answered.add(row.id);
      out.push(row);
    }

    const encIds = [...new Set(out.map((o) => o.encounterId).filter((v): v is string => !!v))];
    const encRows = encIds.length
      ? await tx
          .select()
          .from(patientEncounters)
          .where(inArray(patientEncounters.id, encIds))
          .orderBy(desc(patientEncounters.startAt))
      : [];
    return { observations: out.map(toObservationRow), encounters: encRows.map(toEncounterRow) };
  });
}

/**
 * Edits an observation (patch already validated with `validateUpdateObservation`). A changed
 * value on a `final` row makes it `amended` unless the patch sets a status. `entered_in_error`
 * removes it (DELETE); removing it again returns it unchanged. A removed observation, or one in
 * a removed visit, can't be edited. Null when it isn't this patient's.
 */
export async function updateObservation(
  handle: VisitsDbOrTx,
  patientId: string,
  observationId: string,
  patch: UpdateObservationRequest,
  user: VisitsUser,
): Promise<ObservationRow | null> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    const [cur] = await tx
      .select()
      .from(patientObservations)
      .where(and(eq(patientObservations.id, observationId), eq(patientObservations.patientId, patientId)))
      .limit(1);
    if (!cur) return null;
    const removing = patch.status === REMOVED;
    if (cur.status === REMOVED) {
      if (removing) return toObservationRow(cur);
      throw new VisitsError("observation_removed", "This observation was removed");
    }
    if (cur.encounterId && !removing) {
      const [enc] = await tx
        .select({ status: patientEncounters.status })
        .from(patientEncounters)
        .where(eq(patientEncounters.id, cur.encounterId))
        .limit(1);
      if (enc?.status === REMOVED) throw new VisitsError("encounter_removed", "This visit was removed");
    }

    const set: Partial<typeof patientObservations.$inferInsert> = { updatedAt: new Date() };
    const keys = [
      "codeSystem",
      "code",
      "codeDisplay",
      "text",
      "valueNum",
      "unit",
      "valueText",
      "components",
      "referenceRangeText",
      "note",
    ] as const;
    for (const k of keys) {
      if (patch[k] !== undefined) (set as Record<string, unknown>)[k] = patch[k];
    }
    if (patch.effectiveAt !== undefined) set.effectiveAt = new Date(patch.effectiveAt);

    const merged = {
      valueNum: patch.valueNum !== undefined ? patch.valueNum : num(cur.valueNum),
      valueText: patch.valueText !== undefined ? patch.valueText : cur.valueText,
      components: patch.components !== undefined ? patch.components : cur.components,
    };
    if (!removing && !hasValue(merged)) {
      throw new VisitsError("invalid", "An observation needs valueNum, valueText or components");
    }
    const mergedCode = patch.code !== undefined ? patch.code : cur.code;
    const mergedSystem = patch.codeSystem !== undefined ? patch.codeSystem : cur.codeSystem;
    if (!!mergedCode !== !!mergedSystem) {
      throw new VisitsError("invalid", "code and codeSystem go together");
    }

    if (patch.status !== undefined) set.status = patch.status;
    else {
      const valueChanged = (
        ["text", "valueNum", "unit", "valueText", "components", "code", "effectiveAt"] as const
      ).some((k) => patch[k] !== undefined);
      if (valueChanged && cur.status === "final") set.status = "amended";
    }
    if (removing) {
      // Removed on its own: not brought back by a restore of its visit (Q95).
      const remover = await resolveUser(tx, user);
      set.removedAt = set.updatedAt;
      set.removedById = remover.id;
      set.removedFromStatus = cur.status;
      set.removedWithVisit = false;
    }

    const [row] = await tx
      .update(patientObservations)
      .set(set)
      .where(eq(patientObservations.id, observationId))
      .returning();
    return toObservationRow(row);
  });
}

/**
 * Brings back one vital or lab result removed on its own (Q108), with the status it had: within
 * RESTORE_WINDOW_MS of the removal, by the person who removed it or an admin (same guard as a
 * visit). Refused with 409 when it isn't removed or its visit is removed (a reading removed with
 * its visit comes back only with the visit). Null when it isn't this patient's. `now` is for
 * tests.
 */
export async function restoreObservation(
  handle: VisitsDbOrTx,
  patientId: string,
  observationId: string,
  actor: RestoreActor,
  now: Date = new Date(),
): Promise<ObservationRow | null> {
  return inTx(handle, async (tx) => {
    await lockPatientVisits(tx, patientId);
    const [cur] = await tx
      .select()
      .from(patientObservations)
      .where(and(eq(patientObservations.id, observationId), eq(patientObservations.patientId, patientId)))
      .limit(1);
    if (!cur) return null;
    const M = OBSERVATION_RESTORE_MESSAGES;
    if (cur.status !== REMOVED) throw new VisitsError("observation_not_removed", M.notRemoved);
    const refusal = restoreRefusal(cur, actor, now);
    if (refusal === "restore_unavailable") throw new VisitsError(refusal, M.unavailable);
    if (refusal === "restore_not_allowed") throw new VisitsError(refusal, M.notAllowed);
    if (refusal === "restore_expired") throw new VisitsError(refusal, M.expired);
    if (cur.encounterId) {
      const [enc] = await tx
        .select({ status: patientEncounters.status })
        .from(patientEncounters)
        .where(eq(patientEncounters.id, cur.encounterId))
        .limit(1);
      if (enc?.status === REMOVED || cur.removedWithVisit) throw new VisitsError("encounter_removed", M.visitRemoved);
    }

    const [row] = await tx
      .update(patientObservations)
      .set({
        status: cur.removedFromStatus ?? "final",
        removedAt: null,
        removedById: null,
        removedFromStatus: null,
        removedWithVisit: false,
        updatedAt: now,
      })
      .where(eq(patientObservations.id, observationId))
      .returning();
    return toObservationRow(row);
  });
}

// ---------------------------------------------------------------------------------------------
// Video calls (one visit per call, Q72)
// ---------------------------------------------------------------------------------------------

/**
 * A planned video visit for a call, in the caller's transaction (video-call start). Calling it
 * again for the same call returns the existing visit unchanged, whatever its status.
 */
export async function createVisitForCall(
  tx: VisitsTx,
  call: { id: string; patientId: string; startedById: string | null; createdAt: Date },
): Promise<EncounterRow> {
  const who = await resolveUser(tx, { id: call.startedById });
  const [row] = await tx
    .insert(patientEncounters)
    .values({
      patientId: call.patientId,
      class: "VR",
      status: "planned",
      startAt: call.createdAt,
      videoCallSessionId: call.id,
      source: "video_call",
      recordedById: who.id,
      recordedByName: who.name,
    })
    .onConflictDoNothing({ target: patientEncounters.videoCallSessionId })
    .returning();
  if (row) return toEncounterRow(row);
  const [existing] = await tx
    .select()
    .from(patientEncounters)
    .where(eq(patientEncounters.videoCallSessionId, call.id))
    .limit(1);
  return toEncounterRow(existing);
}

/**
 * Follows a call's status change (video-call webhook): status by `encounterStatusForCall`,
 * `start_at` from the call's first join, `end_at` when the call is over. A visit a clinician
 * removed stays removed. Nothing is written when nothing changed (the webhook repeats events).
 * Null when the call has no visit.
 */
export async function syncVisitWithCall(
  handle: VisitsDbOrTx,
  call: { id: string; status: VideoCallStatus; startedAt: Date | null; endedAt: Date | null },
): Promise<EncounterRow | null> {
  const [enc] = await handle
    .select()
    .from(patientEncounters)
    .where(eq(patientEncounters.videoCallSessionId, call.id))
    .limit(1);
  if (!enc) return null;
  if (enc.status === REMOVED) return toEncounterRow(enc);

  const status = encounterStatusForCall(call.status);
  const over = status === "finished" || status === "cancelled";
  const startAt = call.startedAt ?? enc.startAt;
  const endAt = over ? (call.endedAt ?? enc.endAt) : enc.endAt;
  const same =
    enc.status === status &&
    enc.startAt.getTime() === startAt.getTime() &&
    (enc.endAt?.getTime() ?? null) === (endAt?.getTime() ?? null);
  if (same) return toEncounterRow(enc);

  const [row] = await handle
    .update(patientEncounters)
    .set({ status, startAt, endAt, updatedAt: new Date() })
    .where(eq(patientEncounters.id, enc.id))
    .returning();
  return toEncounterRow(row);
}

/** The service as the contract in ./types.ts names it. */
export const visitsService: VisitsService = {
  listEncounters,
  createEncounter,
  updateEncounter,
  listObservations,
  createObservations,
  updateObservation,
  restoreObservation,
  createVisitForCall,
  syncVisitWithCall,
};
