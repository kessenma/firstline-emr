// lib/fhir/import/undo.ts
//
// Undo of an import job: removes the rows the job created that nobody changed since, and says
// what it kept and why. "Changed since" = the row's `updated_at` moved past the link's
// `last_synced_at` (set when the job wrote it). A patient is also kept when it now holds
// anything the job didn't create (a note, a photo, an item typed in Firstline), so nothing made
// here is ever deleted along with it. Links to existing patients (a merged possible duplicate)
// are removed; the patients themselves never are.

import { and, eq, inArray, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import {
  externalIdentifiers,
  importedPractitioners,
  patientListItems,
  patients,
} from "@/db/schema";
import { computeSummaries, type ClinicalTx } from "@/lib/clinical/listItems";
import type { JobCounts, ReportReason } from "../jobs/types";
import { importedRowId } from "./ids";
import { recountPractitioners, syncLinks, uuidArray } from "./apply";

type AppDb = typeof appDb;

export interface UndoResult {
  /** Rows removed per resource type ("Patient", "Condition", …, "Practitioner"). */
  removed: JobCounts;
  /** What was kept, with content-free reasons. */
  kept: ReportReason[];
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
  Practitioner: "People from OpenEMR",
};

/** Snake-case summary column → Drizzle key on `patients`. */
const SUMMARY_COLUMNS = {
  pmhx: "pmhx",
  pshx: "pshx",
  famhx: "famhx",
  allergies: "allergies",
  current_meds: "currentMeds",
  prev_meds: "prevMeds",
} as const;

/**
 * Deletes list items an import created and rewrites the patient's summary columns from the rows
 * that remain. Not `refreshSummaries`: that adopts column text no row explains, which would
 * bring the removed items back as "from old record" rows.
 * TODO(lead): move into lib/clinical/listItems.ts as `deleteImportedListItems` (Needs from lead).
 */
async function deleteItemsAndResummarize(
  tx: ClinicalTx,
  patientId: string,
  itemIds: string[],
) {
  await tx
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.id, patientId))
    .for("update");
  await tx
    .delete(patientListItems)
    .where(
      and(
        eq(patientListItems.patientId, patientId),
        inArray(patientListItems.id, itemIds),
      ),
    );
  const [current] = await tx
    .select({
      pmhx: patients.pmhx,
      pshx: patients.pshx,
      famhx: patients.famhx,
      allergies: patients.allergies,
      currentMeds: patients.currentMeds,
      prevMeds: patients.prevMeds,
    })
    .from(patients)
    .where(eq(patients.id, patientId));
  if (!current) return;
  const next = await computeSummaries(tx, patientId);
  const set: Record<string, string | null | Date> = {};
  for (const [column, key] of Object.entries(SUMMARY_COLUMNS)) {
    const text = next[column as keyof typeof next];
    if ((current[key] ?? null) !== text) set[key] = text;
  }
  if (Object.keys(set).length) {
    set.updatedAt = new Date();
    await tx.update(patients).set(set).where(eq(patients.id, patientId));
  }
}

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

/** Patients (of `ids`) that some other table still points at, besides `ignoreItems`. */
async function patientsWithOtherRecords(
  tx: ClinicalTx,
  ids: string[],
  ignoreItems: Set<string>,
): Promise<Set<string>> {
  const busy = new Set<string>();
  if (!ids.length) return busy;
  for (const ref of await patientReferences(tx)) {
    if (ref.table === "patient_list_items") continue;
    const result = await tx.execute(
      sql`SELECT DISTINCT ${sql.identifier(ref.column)}::text AS id FROM ${sql.raw(ref.table)}
          WHERE ${sql.identifier(ref.column)} = ANY(${uuidArray(ids)})`,
    );
    for (const r of result.rows as Array<{ id: string }>) busy.add(r.id);
  }
  const items = await tx
    .select({ id: patientListItems.id, patientId: patientListItems.patientId })
    .from(patientListItems)
    .where(inArray(patientListItems.patientId, ids));
  for (const i of items) if (!ignoreItems.has(i.id)) busy.add(i.patientId);
  return busy;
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

    // ── List items ──
    const itemLinks = links.filter((l) => l.resourceType !== "Patient");
    const itemState = new Map<string, { patientId: string; edited: boolean }>();
    for (let i = 0; i < itemLinks.length; i += 1000) {
      const ids = itemLinks.slice(i, i + 1000).map((l) => l.localId);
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
    const removeItems = new Map<string, { patientId: string; type: string }>();
    const patientsWithKeptItems = new Set<string>();
    for (const l of itemLinks) {
      const state = itemState.get(l.localId);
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
      removeItems.set(l.localId, {
        patientId: state.patientId,
        type: l.resourceType,
      });
      deleteLinks.add(l.id);
    }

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
    const busy = await patientsWithOtherRecords(
      tx,
      candidates.map((l) => l.localId),
      new Set(removeItems.keys()),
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
            LEFT JOIN patients p ON e.resource_type = 'Patient' AND p.id = e.local_id
            LEFT JOIN patient_list_items i ON e.resource_type <> 'Patient' AND i.id = e.local_id
            WHERE (p.id = ANY(${uuidArray(survivors)}) OR i.patient_id = ANY(${uuidArray(survivors)}))
              AND COALESCE(p.updated_at, i.updated_at) = e.last_synced_at`)
          ).rows as Array<{ id: string }>
        ).map((r) => r.id)
      : [];
    for (const [patientId, itemIds] of itemsByPatient) {
      await deleteItemsAndResummarize(tx, patientId, itemIds);
    }
    await syncLinks(
      tx,
      unchanged.filter((id) => !deleteLinks.has(id)),
    );

    const removeIds = [...removePatients];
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
    return { removed, kept };
  });
}
