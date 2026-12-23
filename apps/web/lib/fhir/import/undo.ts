// lib/fhir/import/undo.ts
//
// Undo of an import job: removes the rows the job created that nobody changed since, and says
// what it kept and why. "Changed since" = the row's `updated_at` moved past the link's
// `last_synced_at` (set when the job wrote it). A patient is also kept when it now holds
// anything the job didn't create (a note, a photo, an item typed in Firstline), so nothing made
// here is ever deleted along with it; a visit likewise when it holds vitals or notes the job
// didn't create. Links to existing patients (a merged possible duplicate) are removed; the
// patients themselves never are.

import { and, eq, inArray, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import {
  chartChanges,
  externalIdentifiers,
  importedPractitioners,
  notes,
  patientEncounters,
  patientListItems,
  patientMedia,
  patientObservations,
  patients,
  rxOrders,
} from "@/db/schema";
import { deleteImportedListItems, type ClinicalTx } from "@/lib/clinical/listItems";
import { recordPatientDeletions } from "../api/deletions";
import type { PatientRemoval } from "../api/types";
import type { JobCounts, ReportReason } from "../jobs/types";
import { FILE_REPORT_TYPE } from "./files";
import { importedRowId } from "./ids";
import {
  LOCAL_ROW_JOINS,
  LOCAL_ROW_PATIENT_ID,
  LOCAL_ROW_UPDATED_AT,
  recountPractitioners,
  syncLinks,
  uuidArray,
} from "./apply";

type AppDb = typeof appDb;

export interface UndoResult {
  /** Rows removed per resource type ("Patient", "Condition", …, "Practitioner"). */
  removed: JobCounts;
  /** What was kept, with content-free reasons. */
  kept: ReportReason[];
  /**
   * Object keys of the patient files removed (Q79). The caller deletes the objects once the
   * transaction has committed; never stored on the job or logged.
   */
  removedFiles: string[];
}

const KEPT_MESSAGES = {
  edited_here: "changed in Firstline after the import",
  has_other_records: "has records added in Firstline since",
  has_records: "is still named on records",
  linked_user: "is linked to a Firstline user",
} as const;
type KeptCode = keyof typeof KEPT_MESSAGES;

const LABELS: Record<string, string> = {
  Patient: "Patients",
  Condition: "Problems",
  AllergyIntolerance: "Allergies",
  MedicationRequest: "Medicines",
  MedicationStatement: "Medicines",
  Procedure: "Surgeries",
  FamilyMemberHistory: "Family history",
  Encounter: "Visits",
  Observation: "Vitals and lab results",
  DocumentReference: "Notes",
  [FILE_REPORT_TYPE]: "Patient files",
  Practitioner: "People from OpenEMR",
};

/** Tables of the visit-side records an import creates (Phase 4), by resource type. */
const VISIT_RECORD_TABLES: Record<string, "patient_encounters" | "patient_observations" | "notes"> = {
  Encounter: "patient_encounters",
  Observation: "patient_observations",
  DocumentReference: "notes",
};

/** Tables (and columns) that reference patients.id, read from the catalog. */
async function patientReferences(
  tx: ClinicalTx,
): Promise<Array<{ table: string; column: string }>> {
  const result = await tx.execute(sql`
    SELECT c.conrelid::regclass::text AS "table", a.attname AS "column"
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.confrelid = 'patients'::regclass`);
  return result.rows as Array<{ table: string; column: string }>;
}

/**
 * Patients (of `ids`) that some other table still points at, besides the rows being removed
 * (`ignore`: table name → row ids; list items, visits, vitals and labs, notes).
 */
async function patientsWithOtherRecords(
  tx: ClinicalTx,
  ids: string[],
  ignore: Map<string, Set<string>>,
): Promise<Set<string>> {
  const busy = new Set<string>();
  if (!ids.length) return busy;
  for (const ref of await patientReferences(tx)) {
    const skipRows = ignore.get(ref.table);
    if (skipRows) {
      const result = await tx.execute(
        sql`SELECT id::text AS row_id, ${sql.identifier(ref.column)}::text AS id FROM ${sql.raw(ref.table)}
            WHERE ${sql.identifier(ref.column)} = ANY(${uuidArray(ids)})`,
      );
      for (const r of result.rows as Array<{ row_id: string; id: string }>)
        if (!skipRows.has(r.row_id)) busy.add(r.id);
      continue;
    }
    const result = await tx.execute(
      sql`SELECT DISTINCT ${sql.identifier(ref.column)}::text AS id FROM ${sql.raw(ref.table)}
          WHERE ${sql.identifier(ref.column)} = ANY(${uuidArray(ids)})`,
    );
    for (const r of result.rows as Array<{ id: string }>) busy.add(r.id);
  }
  return busy;
}

/** State of the visit-side rows `ids` (of one table) the job linked: patient, edited since. */
async function visitRecordState(
  tx: ClinicalTx,
  jobId: string,
  resourceType: string,
  ids: string[],
): Promise<Map<string, { patientId: string; edited: boolean }>> {
  const out = new Map<string, { patientId: string; edited: boolean }>();
  const table = VISIT_RECORD_TABLES[resourceType];
  for (let i = 0; i < ids.length; i += 1000) {
    const result = await tx.execute(sql`
      SELECT r.id::text AS id, r.patient_id::text AS patient_id,
        COALESCE(r.updated_at > e.last_synced_at, true) AS edited
      FROM ${sql.raw(table)} r
      JOIN external_identifiers e ON e.local_id = r.id AND e.created_by_job_id = ${jobId}
        AND e.resource_type = ${resourceType}
      WHERE r.id = ANY(${uuidArray(ids.slice(i, i + 1000))})`);
    for (const r of result.rows as Array<{ id: string; patient_id: string; edited: boolean }>)
      out.set(r.id, { patientId: r.patient_id, edited: !!r.edited });
  }
  return out;
}

/** Removes visit-side rows by id (vitals and labs, notes or visits). */
async function removeVisitRows(tx: ClinicalTx, resourceType: string, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    if (resourceType === "Observation")
      await tx.delete(patientObservations).where(inArray(patientObservations.id, chunk));
    else if (resourceType === "DocumentReference")
      await tx.delete(notes).where(inArray(notes.id, chunk));
    else {
      await detachFromVisits(tx, chunk);
      await tx.delete(patientEncounters).where(inArray(patientEncounters.id, chunk));
    }
  }
}

/**
 * Notes and prescriptions that stay when their visit is deleted lose the link to it. The database
 * would clear `encounter_id` by itself (ON DELETE SET NULL) without touching `updated_at`, so
 * "changed since" readers (automatic sending, `_since` exports) would miss the change: clear it
 * here, marking the rows as changed.
 */
export async function detachFromVisits(tx: ClinicalTx, visitIds: string[], now: Date = new Date()): Promise<void> {
  if (!visitIds.length) return;
  await tx.update(notes).set({ encounterId: null, updatedAt: now }).where(inArray(notes.encounterId, visitIds));
  await tx.update(rxOrders).set({ encounterId: null, updatedAt: now }).where(inArray(rxOrders.encounterId, visitIds));
}

function isIdentifierLink(system: string): boolean {
  return system.includes("#identifier:");
}

export async function undoImportJob(
  handle: AppDb,
  jobId: string,
): Promise<UndoResult> {
  return handle.transaction(async (tx) => {
    const removed: JobCounts = {};
    const keptCounts = new Map<
      string,
      { type: string; code: KeptCode; count: number }
    >();
    const keep = (type: string, code: KeptCode) => {
      const key = `${type}|${code}`;
      const hit = keptCounts.get(key);
      if (hit) hit.count++;
      else keptCounts.set(key, { type, code, count: 1 });
    };
    const bump = (type: string, n = 1) => {
      removed[type] = (removed[type] ?? 0) + n;
    };

    const links = await tx
      .select({
        id: externalIdentifiers.id,
        resourceType: externalIdentifiers.resourceType,
        localId: externalIdentifiers.localId,
        externalId: externalIdentifiers.externalId,
        system: externalIdentifiers.system,
        lastSyncedAt: externalIdentifiers.lastSyncedAt,
      })
      .from(externalIdentifiers)
      .where(eq(externalIdentifiers.createdByJobId, jobId));

    const systems = new Set(
      links.filter((l) => !isIdentifierLink(l.system)).map((l) => l.system),
    );
    const deleteLinks = new Set<string>();

    // ── Patient files (Q79): DocumentReference links whose row is a patient file ──
    // Files are never edited in place, so every file the job added goes (with its object).
    const docLinkIds = links.filter((l) => l.resourceType === "DocumentReference").map((l) => l.localId);
    const fileRows = new Map<string, { patientId: string; url: string }>();
    for (let i = 0; i < docLinkIds.length; i += 1000) {
      const rows = await tx
        .select({ id: patientMedia.id, patientId: patientMedia.patientId, url: patientMedia.url })
        .from(patientMedia)
        .where(inArray(patientMedia.id, docLinkIds.slice(i, i + 1000)));
      for (const r of rows) fileRows.set(r.id, { patientId: r.patientId, url: r.url });
    }
    const removeFiles = new Map<string, { patientId: string; url: string }>();
    for (const l of links) {
      if (l.resourceType !== "DocumentReference" || !fileRows.has(l.localId)) continue;
      deleteLinks.add(l.id);
      if (l.localId === importedRowId(jobId, l.resourceType, l.externalId)) {
        removeFiles.set(l.localId, fileRows.get(l.localId)!);
      }
    }

    // ── List items, visits, vitals and labs, notes ──
    const itemLinks = links.filter(
      (l) => l.resourceType !== "Patient" && !(l.resourceType === "DocumentReference" && fileRows.has(l.localId)),
    );
    const listLinks = itemLinks.filter((l) => !VISIT_RECORD_TABLES[l.resourceType]);
    const itemState = new Map<string, { patientId: string; edited: boolean }>();
    for (let i = 0; i < listLinks.length; i += 1000) {
      const ids = listLinks.slice(i, i + 1000).map((l) => l.localId);
      const rows = await tx
        .select({
          id: patientListItems.id,
          patientId: patientListItems.patientId,
          edited: sql<boolean>`COALESCE(${patientListItems.updatedAt} > ${externalIdentifiers.lastSyncedAt}, true)`,
        })
        .from(patientListItems)
        .innerJoin(
          externalIdentifiers,
          and(
            eq(externalIdentifiers.localId, patientListItems.id),
            eq(externalIdentifiers.createdByJobId, jobId),
          ),
        )
        .where(inArray(patientListItems.id, ids));
      for (const r of rows)
        itemState.set(r.id, { patientId: r.patientId, edited: !!r.edited });
    }
    const visitState = new Map<string, { patientId: string; edited: boolean }>();
    for (const type of Object.keys(VISIT_RECORD_TABLES)) {
      const ids = itemLinks.filter((l) => l.resourceType === type).map((l) => l.localId);
      if (!ids.length) continue;
      for (const [id, st] of await visitRecordState(tx, jobId, type, ids))
        visitState.set(`${type}|${id}`, st);
    }
    const removeItems = new Map<string, { patientId: string; type: string }>();
    /** Visit-side rows to remove: resource type → row id → patient and link. */
    const removeVisitRecords = new Map<string, Map<string, { patientId: string; linkId: string }>>();
    const patientsWithKeptItems = new Set<string>();
    for (const l of itemLinks) {
      const visitSide = !!VISIT_RECORD_TABLES[l.resourceType];
      const state = visitSide
        ? visitState.get(`${l.resourceType}|${l.localId}`)
        : itemState.get(l.localId);
      const created =
        l.localId === importedRowId(jobId, l.resourceType, l.externalId);
      if (!state || !created) {
        deleteLinks.add(l.id);
        continue;
      }
      if (state.edited) {
        keep(l.resourceType, "edited_here");
        patientsWithKeptItems.add(state.patientId);
        continue;
      }
      if (visitSide) {
        const byId = removeVisitRecords.get(l.resourceType) ?? new Map();
        byId.set(l.localId, { patientId: state.patientId, linkId: l.id });
        removeVisitRecords.set(l.resourceType, byId);
        continue;
      }
      removeItems.set(l.localId, {
        patientId: state.patientId,
        type: l.resourceType,
      });
      deleteLinks.add(l.id);
    }

    // A visit stays while it holds vitals, labs or notes this job didn't create (or keeps).
    const visitsToRemove = removeVisitRecords.get("Encounter") ?? new Map();
    if (visitsToRemove.size) {
      const leaving = (type: string) => [...(removeVisitRecords.get(type)?.keys() ?? [])];
      const held = await tx.execute(sql`
        SELECT encounter_id::text AS id FROM patient_observations
        WHERE encounter_id = ANY(${uuidArray([...visitsToRemove.keys()])})
          AND NOT (id = ANY(${uuidArray(leaving("Observation"))}))
        UNION
        SELECT encounter_id::text AS id FROM notes
        WHERE encounter_id = ANY(${uuidArray([...visitsToRemove.keys()])})
          AND NOT (id = ANY(${uuidArray(leaving("DocumentReference"))}))`);
      for (const r of held.rows as Array<{ id: string }>) {
        const visit = visitsToRemove.get(r.id);
        if (!visit) continue;
        visitsToRemove.delete(r.id);
        keep("Encounter", "has_other_records");
        patientsWithKeptItems.add(visit.patientId);
      }
    }
    for (const [type, byId] of removeVisitRecords)
      for (const [id, { linkId }] of byId)
        if (type !== "Encounter" || visitsToRemove.has(id)) deleteLinks.add(linkId);

    // ── Patients ──
    const patientLinks = links.filter(
      (l) => l.resourceType === "Patient" && !isIdentifierLink(l.system),
    );
    const createdPatients = patientLinks.filter(
      (l) => l.localId === importedRowId(jobId, "Patient", l.externalId),
    );
    const patientState = new Map<string, { edited: boolean }>();
    if (createdPatients.length) {
      const rows = await tx
        .select({
          id: patients.id,
          edited: sql<boolean>`COALESCE(${patients.updatedAt} > ${externalIdentifiers.lastSyncedAt}, true)`,
        })
        .from(patients)
        .innerJoin(
          externalIdentifiers,
          and(
            eq(externalIdentifiers.localId, patients.id),
            eq(externalIdentifiers.createdByJobId, jobId),
            eq(externalIdentifiers.resourceType, "Patient"),
            sql`${externalIdentifiers.system} NOT LIKE '%#identifier:%'`,
          ),
        )
        .where(
          inArray(
            patients.id,
            createdPatients.map((l) => l.localId),
          ),
        );
      for (const r of rows) patientState.set(r.id, { edited: !!r.edited });
    }
    const candidates = createdPatients.filter((l) => {
      const s = patientState.get(l.localId);
      return s && !s.edited && !patientsWithKeptItems.has(l.localId);
    });
    const candidateIds = candidates.map((l) => l.localId);
    // The chart change record's own rows for what an import added (via `import`) are not
    // records made here: they go with the patient. A staff or patient change keeps it.
    const importChanges = candidateIds.length
      ? await tx
          .select({ id: chartChanges.id })
          .from(chartChanges)
          .where(and(inArray(chartChanges.patientId, candidateIds), eq(chartChanges.via, "import")))
      : [];
    const busy = await patientsWithOtherRecords(
      tx,
      candidateIds,
      new Map<string, Set<string>>([
        ["patient_list_items", new Set(removeItems.keys())],
        ["patient_encounters", new Set(visitsToRemove.keys())],
        ["patient_observations", new Set(removeVisitRecords.get("Observation")?.keys() ?? [])],
        ["notes", new Set(removeVisitRecords.get("DocumentReference")?.keys() ?? [])],
        ["patient_media", new Set(removeFiles.keys())],
        ["chart_changes", new Set(importChanges.map((r) => r.id))],
      ]),
    );
    const removePatients = new Set<string>();
    const keptPatients = new Set<string>();
    for (const l of patientLinks) {
      const created =
        l.localId === importedRowId(jobId, "Patient", l.externalId);
      if (!created) {
        // A link to an existing patient (merged duplicate, or matched by record number).
        if (patientsWithKeptItems.has(l.localId)) keptPatients.add(l.localId);
        else deleteLinks.add(l.id);
        continue;
      }
      const s = patientState.get(l.localId);
      if (!s) {
        deleteLinks.add(l.id);
        continue;
      }
      if (s.edited) keep("Patient", "edited_here");
      else if (patientsWithKeptItems.has(l.localId) || busy.has(l.localId)) {
        keep("Patient", "has_other_records");
      } else {
        removePatients.add(l.localId);
        deleteLinks.add(l.id);
        continue;
      }
      keptPatients.add(l.localId);
    }
    // Record-number links follow their patient.
    for (const l of links) {
      if (
        l.resourceType === "Patient" &&
        isIdentifierLink(l.system) &&
        !keptPatients.has(l.localId)
      ) {
        deleteLinks.add(l.id);
      }
    }

    // ── Write ──
    const itemsByPatient = new Map<string, string[]>();
    for (const [itemId, { patientId, type }] of removeItems) {
      bump(type);
      if (removePatients.has(patientId)) continue; // goes with the patient
      const list = itemsByPatient.get(patientId) ?? [];
      list.push(itemId);
      itemsByPatient.set(patientId, list);
    }
    const survivors = [...itemsByPatient.keys()];
    // Links on surviving patients that are unchanged now stay unchanged after the summaries move.
    const unchanged = survivors.length
      ? (
          (
            await tx.execute(sql`
            SELECT e.id FROM external_identifiers e
            ${LOCAL_ROW_JOINS}
            WHERE ${LOCAL_ROW_PATIENT_ID} = ANY(${uuidArray(survivors)})
              AND ${LOCAL_ROW_UPDATED_AT} = e.last_synced_at`)
          ).rows as Array<{ id: string }>
        ).map((r) => r.id)
      : [];
    // Visit-side rows: vitals and labs, then notes, then visits. Rows of removed patients go
    // with the patient. What the FHIR API served goes on record first (Phase 7, RD18).
    const visitRemovals = new Map<string, { observationIds: string[]; noteIds: string[]; encounterIds: string[] }>();
    for (const type of ["Observation", "DocumentReference", "Encounter"]) {
      const byId = type === "Encounter" ? visitsToRemove : (removeVisitRecords.get(type) ?? new Map());
      for (const [id, { patientId }] of byId) {
        if (removePatients.has(patientId)) continue;
        const r = visitRemovals.get(patientId) ?? { observationIds: [], noteIds: [], encounterIds: [] };
        if (type === "Observation") r.observationIds.push(id);
        else if (type === "DocumentReference") r.noteIds.push(id);
        else r.encounterIds.push(id);
        visitRemovals.set(patientId, r);
      }
    }
    for (const [patientId, removal] of visitRemovals) {
      await recordPatientDeletions(tx, patientId, removal satisfies PatientRemoval);
    }
    for (const type of ["Observation", "DocumentReference", "Encounter"]) {
      const byId = type === "Encounter" ? visitsToRemove : (removeVisitRecords.get(type) ?? new Map());
      const ids: string[] = [];
      for (const [id, { patientId }] of byId) {
        bump(type);
        if (!removePatients.has(patientId)) ids.push(id);
      }
      await removeVisitRows(tx, type, ids);
    }
    for (const [patientId, itemIds] of itemsByPatient) {
      await deleteImportedListItems(tx, patientId, itemIds);
    }
    const fileIds = [...removeFiles.keys()];
    for (let i = 0; i < fileIds.length; i += 1000) {
      await tx.delete(patientMedia).where(inArray(patientMedia.id, fileIds.slice(i, i + 1000)));
    }
    if (fileIds.length) bump(FILE_REPORT_TYPE, fileIds.length);
    await syncLinks(
      tx,
      unchanged.filter((id) => !deleteLinks.has(id)),
    );

    const removeIds = [...removePatients];
    for (const patientId of removeIds) await recordPatientDeletions(tx, patientId, { patient: true });
    for (let i = 0; i < removeIds.length; i += 1000) {
      await tx
        .delete(patients)
        .where(inArray(patients.id, removeIds.slice(i, i + 1000)));
    }
    bump("Patient", removeIds.length);
    if (!removeIds.length) delete removed.Patient;

    const linkIds = [...deleteLinks];
    for (let i = 0; i < linkIds.length; i += 1000) {
      await tx
        .delete(externalIdentifiers)
        .where(inArray(externalIdentifiers.id, linkIds.slice(i, i + 1000)));
    }

    // ── Practitioners ──
    const created = await tx
      .select({
        id: importedPractitioners.id,
        sourceSystem: importedPractitioners.sourceSystem,
        linkedUserId: importedPractitioners.linkedUserId,
        edited: sql<boolean>`${importedPractitioners.updatedAt} > ${importedPractitioners.createdAt}`,
      })
      .from(importedPractitioners)
      .where(eq(importedPractitioners.createdByJobId, jobId));
    for (const p of created) systems.add(p.sourceSystem);
    for (const system of systems) await recountPractitioners(tx, system, "all");
    if (created.length) {
      const counts = await tx
        .select({
          id: importedPractitioners.id,
          recordCount: importedPractitioners.recordCount,
        })
        .from(importedPractitioners)
        .where(
          inArray(
            importedPractitioners.id,
            created.map((p) => p.id),
          ),
        );
      const countOf = new Map(counts.map((c) => [c.id, c.recordCount]));
      const drop: string[] = [];
      for (const p of created) {
        if (p.linkedUserId) keep("Practitioner", "linked_user");
        else if (p.edited) keep("Practitioner", "edited_here");
        else if ((countOf.get(p.id) ?? 0) > 0)
          keep("Practitioner", "has_records");
        else drop.push(p.id);
      }
      if (drop.length) {
        await tx
          .delete(importedPractitioners)
          .where(inArray(importedPractitioners.id, drop));
        bump("Practitioner", drop.length);
      }
    }

    const kept: ReportReason[] = [...keptCounts.values()].map(
      ({ type, code, count }) => ({
        code: `${type}:${code}`,
        message: `${LABELS[type] ?? type} ${KEPT_MESSAGES[code]}`,
        count,
      }),
    );
    return { removed, kept, removedFiles: [...removeFiles.values()].map((f) => f.url) };
  });
}
