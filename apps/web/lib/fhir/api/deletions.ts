// lib/fhir/api/deletions.ts
//
// Deletion records (Q134; Phase 7 → RD18). Every code path that deletes, outright, a row the FHIR
// API serves calls this inside its own transaction, so the record and the delete commit together.
// A record holds what was deleted (resource type and FHIR id), whose (patient id) and which
// mission the patient was in; no content, no names, no who. P7-C lists them in `_since` exports
// (`deleted`, S9), P7-B answers 410 on a read of one (RD20).
//
// Which ids disappear is worked out with the chart download's own code (load.ts +
// patientResources): the patient's resources now, minus the rows being removed (with the
// database's cascades, RF17), so derived resources (a patient-row Condition, a visit's BMI, the
// care team) are listed exactly as the API served them. Drafts were never served and never appear.
//
// Paths (RF16): patient deletes (Clear Test Data, both patient delete routes, import undo), note
// deletes (two routes, import undo), visit and reading deletes (import undo), list items
// (`deleteImportedListItems`), prescription lines (`writeRxItems`), missions (delete-mission).
// A deleted mission is recorded as its Location; a Group read of it (RD21) looks for that record.

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { fhirDeletedResources, missions, notes, patients } from "@/db/schema";
import { loadPatientExportData, type ExportReader } from "../export/load";
import { patientResources, type PatientExportData } from "../export/patientBundle";
import type { MapperContext } from "../jobs/types";
import type { DeletedResource, PatientRemoval } from "./types";

/** What the helpers need: drizzle's select, insert and execute (the app db or a transaction). */
export type DeletionsDb = ExportReader & Pick<typeof db, "insert" | "execute">;

// Ids don't depend on the server address or the clock; the mappers still want both.
const ID_CONTEXT: MapperContext = { serverUrl: "https://firstline.invalid", now: () => new Date(0) };

/** Resource types that never belong to one patient's deletion (missions are recorded on their own). */
const NOT_PATIENT_OWNED = new Set(["Location", "Organization", "Practitioner"]);

function keyOf(r: { resourceType: string; id?: string }): string {
  return `${r.resourceType}/${r.id ?? ""}`;
}

/** The patient's data after `removal`, with the database's cascades applied (RF17). */
export function applyRemoval(data: PatientExportData, removal: PatientRemoval): PatientExportData | null {
  if (removal.patient) return null;
  const drop = (ids?: readonly string[]) => new Set(ids ?? []);
  const items = drop(removal.listItemIds);
  const notes = drop(removal.noteIds);
  const visits = drop(removal.encounterIds);
  const readings = drop(removal.observationIds);
  const rxItems = drop(removal.rxItemIds);
  return {
    ...data,
    listItems: data.listItems.filter((i) => !items.has(i.id)),
    // Notes and prescriptions keep their rows when their visit goes (ON DELETE SET NULL).
    notes: data.notes
      .filter((n) => !notes.has(n.id))
      .map((n) => (n.encounterId && visits.has(n.encounterId) ? { ...n, encounterId: null } : n)),
    prescriptions: data.prescriptions.map((p) => ({
      ...p,
      ...(p.encounterId && visits.has(p.encounterId) ? { encounterId: null } : {}),
      ...(p.items ? { items: p.items.filter((i) => !rxItems.has(i.id)) } : {}),
    })),
    encounters: (data.encounters ?? []).filter((e) => !visits.has(e.id)),
    // A visit's readings go with it (ON DELETE CASCADE).
    observations: (data.observations ?? []).filter(
      (o) => !readings.has(o.id) && !(o.encounterId && visits.has(o.encounterId)),
    ),
  };
}

/**
 * Pure: the resources of one patient that disappear with `removal`, as deletion records. Location
 * resources (missions named by visits) are never included.
 */
export function deletedResourceIds(
  data: PatientExportData,
  removal: PatientRemoval,
  missionId: string | null,
): DeletedResource[] {
  const before = patientResources(data, ID_CONTEXT).filter((r) => !NOT_PATIENT_OWNED.has(r.resourceType));
  const afterData = applyRemoval(data, removal);
  const after = new Set(
    afterData ? patientResources(afterData, ID_CONTEXT).map((r) => keyOf(r as { resourceType: string; id?: string })) : [],
  );
  const seen = new Set<string>();
  const out: DeletedResource[] = [];
  for (const r of before) {
    const res = r as { resourceType: string; id?: string };
    const key = keyOf(res);
    if (!res.id || after.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ resourceType: res.resourceType, resourceId: res.id, patientId: data.patient.id, missionId });
  }
  return out;
}

/** A patient's state read before a removal whose exact rows are known only afterwards. */
export interface PatientSnapshot {
  data: PatientExportData;
  missionId: string | null;
}

function nothingRemoved(removal: PatientRemoval): boolean {
  if (removal.patient) return false;
  return ![removal.listItemIds, removal.noteIds, removal.encounterIds, removal.observationIds, removal.rxItemIds].some(
    (ids) => ids && ids.length > 0,
  );
}

/**
 * Locks the patient row (FOR UPDATE: no child row can be added for this patient until the
 * transaction ends) and reads its resources. Null when the patient doesn't exist.
 */
export async function snapshotPatient(tx: DeletionsDb, patientId: string): Promise<PatientSnapshot | null> {
  const locked = await tx.execute(sql`SELECT mission_id::text AS mission_id FROM patients WHERE id = ${patientId} FOR UPDATE`);
  const row = (locked.rows as Array<{ mission_id: string | null }>)[0];
  if (!row) return null;
  const data = await loadPatientExportData(patientId, tx);
  if (!data) return null;
  return { data, missionId: row.mission_id };
}

/** Writes the records for `removal` from a snapshot taken earlier in the same transaction. */
export async function recordFromSnapshot(
  tx: DeletionsDb,
  snapshot: PatientSnapshot | null,
  removal: PatientRemoval,
): Promise<number> {
  if (!snapshot || nothingRemoved(removal)) return 0;
  return insertDeletions(tx, deletedResourceIds(snapshot.data, removal, snapshot.missionId));
}

/**
 * Records what `removal` takes from one patient. Call it inside the deleting transaction, before
 * the delete, when the rows to delete are known exactly. Returns the number of records written.
 */
export async function recordPatientDeletions(
  tx: DeletionsDb,
  patientId: string,
  removal: PatientRemoval,
): Promise<number> {
  if (nothingRemoved(removal)) return 0;
  return recordFromSnapshot(tx, await snapshotPatient(tx, patientId), removal);
}

/** Records a deleted mission as its Location (its patients stay, with no mission). */
export async function recordMissionDeletion(tx: DeletionsDb, missionId: string): Promise<number> {
  return insertDeletions(tx, [{ resourceType: "Location", resourceId: missionId, patientId: null, missionId }]);
}

/**
 * Deletes one patient outright (the database cascades the rest, RF17) and records every resource
 * of it, in one transaction. For the patient delete routes.
 */
export async function deletePatientRecorded(patientId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await recordPatientDeletions(tx, patientId, { patient: true });
    await tx.delete(patients).where(eq(patients.id, patientId));
  });
}

/**
 * Deletes one note of a patient outright and records it (a draft was never served, so it leaves
 * no record). Returns whether a row was deleted.
 */
export async function deleteNoteRecorded(patientId: string, noteId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await recordPatientDeletions(tx, patientId, { noteIds: [noteId] });
    const deleted = await tx
      .delete(notes)
      .where(and(eq(notes.id, noteId), eq(notes.patientId, patientId)))
      .returning({ id: notes.id });
    return deleted.length > 0;
  });
}

/**
 * Deletes one mission and records its Location, in one transaction (its patients stay, their
 * mission cleared by the database).
 */
export async function deleteMissionRecorded(missionId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await recordMissionDeletion(tx, missionId);
    await tx.delete(missions).where(eq(missions.id, missionId));
  });
}

/** Inserts deletion records in chunks. */
export async function insertDeletions(tx: DeletionsDb, entries: readonly DeletedResource[]): Promise<number> {
  for (let i = 0; i < entries.length; i += 1000) {
    await tx.insert(fhirDeletedResources).values(
      entries.slice(i, i + 1000).map((e) => ({
        resourceType: e.resourceType,
        resourceId: e.resourceId,
        patientId: e.patientId,
        missionId: e.missionId,
      })),
    );
  }
  return entries.length;
}
