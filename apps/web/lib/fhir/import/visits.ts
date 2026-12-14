// lib/fhir/import/visits.ts
//
// Writes the visit-side records an import planned (Phase 4): visits (`patient_encounters`),
// vitals and lab results (`patient_observations`) and notes (finished `blank` notes), all with
// the ids the planner derived from the job (replays write nothing twice) and source import.
// Quiet: no notifications (D8). Runs inside the caller's savepoint, one patient at a time.
//
// The visits service (lib/visits/service.ts, P4-A) is the one writer of visits and
// observations for routes and phones; the import keeps this small insert of rows it fully
// describes (ids, status, author name, source) until that service takes such rows.

import { sql } from "drizzle-orm";
import { notes, patientEncounters, patientObservations } from "@/db/schema";
import type { ClinicalTx } from "@/lib/clinical/listItems";
import type { RecordWrite } from "./plan";

export type VisitRecordWrite = Exclude<RecordWrite, { op: "create_item" | "create_file" }>;

export interface VisitInsertOptions {
  /** `notes.email` is required; notes routes store the patient's email there. */
  patientEmail: string;
}

/**
 * Inserts the given records of one patient (visits first, so vitals and notes can point at
 * them). Rows that already exist are left alone. Returns how many rows were inserted.
 */
export async function insertVisitRecords(
  tx: ClinicalTx,
  patientId: string,
  writes: readonly VisitRecordWrite[],
  opts: VisitInsertOptions,
): Promise<number> {
  let inserted = 0;
  const encounters = writes.filter(
    (w): w is Extract<VisitRecordWrite, { op: "create_encounter" }> => w.op === "create_encounter",
  );
  const observations = writes.filter(
    (w): w is Extract<VisitRecordWrite, { op: "create_observation" }> => w.op === "create_observation",
  );
  const noteWrites = writes.filter(
    (w): w is Extract<VisitRecordWrite, { op: "create_note" }> => w.op === "create_note",
  );

  if (encounters.length) {
    const rows = await tx
      .insert(patientEncounters)
      .values(
        encounters.map((w) => ({
          id: w.localId,
          patientId,
          class: w.encounter.class,
          status: w.encounter.status,
          startAt: new Date(w.encounter.startAt),
          endAt: w.encounter.endAt ? new Date(w.encounter.endAt) : null,
          reasonText: w.encounter.reasonText,
          note: w.encounter.note,
          source: "import" as const,
          recordedById: null,
          recordedByName: w.authorName,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: patientEncounters.id });
    inserted += rows.length;
  }

  if (observations.length) {
    const rows = await tx
      .insert(patientObservations)
      .values(
        observations.map((w) => ({
          id: w.localId,
          patientId,
          encounterId: w.encounterId,
          category: w.observation.category,
          codeSystem: w.observation.codeSystem,
          code: w.observation.code,
          codeDisplay: w.observation.codeDisplay,
          text: w.observation.text,
          valueNum: w.observation.valueNum,
          unit: w.observation.unit,
          valueText: w.observation.valueText,
          components: w.observation.components,
          referenceRangeText: w.observation.referenceRangeText,
          effectiveAt: new Date(w.observation.effectiveAt),
          status: w.observation.status,
          note: w.observation.note,
          source: "import" as const,
          recordedById: null,
          recordedByName: w.authorName,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: patientObservations.id });
    inserted += rows.length;
  }

  if (noteWrites.length) {
    const rows = await tx
      .insert(notes)
      .values(
        noteWrites.map((w) => ({
          id: w.localId,
          patientId,
          email: opts.patientEmail,
          noteType: "blank" as const,
          date: new Date(w.note.date),
          authorName: w.authorName ? w.authorName.slice(0, 255) : null,
          authorId: null,
          content: { noteField: w.note.text },
          draft: false,
          encounterId: w.encounterId,
          // Same instant for both, so the link written next reads the row as unchanged.
          createdAt: sql`now()`,
          updatedAt: sql`now()`,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: notes.id });
    inserted += rows.length;
  }
  return inserted;
}
