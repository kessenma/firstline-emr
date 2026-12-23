// lib/patient/patientDetails.ts
// The one write of a patient's own details (patient portal D12, D13; README F29), used by the
// staff chart (PATCH /api/patient/{id}, web and phone), the intake form, and later the portal.
// It writes the given columns in one UPDATE, as the callers did before, and records the detail
// fields that really changed in the chart change record (lib/patient/chartChanges.ts) in the
// same transaction. Columns that aren't details (status, priority, hospital, care team, the
// dashboard note, scheduling, Telegram link, the history summaries) may ride along in the same
// statement; they are written but not recorded: they have their own trails or are dashboard
// state.

import { eq } from "drizzle-orm";
import { dobToDateOnly } from "@firstline/shared/patient-utils";
import type { ChartFieldChange } from "@firstline/shared/patient-portal";
import { patients, type Patient } from "@/db/schema";
import type { ClinicalTx } from "@/lib/clinical/listItems";
import { diffFields, recordChartChange, type ChartActor } from "./chartChanges";

/**
 * The patient's details (README F29): name, date of birth, contact, place, language and work,
 * plus the clinical facts kept on the patient row (sex, complaint, diagnosis, height and weight,
 * social history, who the record is for). In the order History lists them.
 */
export const PATIENT_DETAIL_FIELDS = [
  "firstName",
  "lastName",
  "dob",
  "gender",
  "phone",
  "email",
  "city",
  "country",
  "language",
  "occupation",
  "chiefComplaint",
  "diagnosis",
  "diagnosisCat",
  "icd10",
  "baselineAmbu",
  "heightValue",
  "heightUnit",
  "weightValue",
  "weightUnit",
  "bmi",
  "smokeCount",
  "drinkCount",
  "otherDrugs",
  "isPatient",
  "patientRelation",
  "genderPreference",
  "previouslyRegistered",
] as const satisfies readonly (keyof Patient)[];

export type PatientDetailField = (typeof PATIENT_DETAIL_FIELDS)[number];

/**
 * A date of birth is a calendar day (stored as a timestamp): compare and record it as
 * `YYYY-MM-DD`, so re-saving the same day at another time of day is no change.
 */
const DETAIL_NORMALIZE = { dob: (value: unknown) => dobToDateOnly(value) } as const;

/** The detail fields that differ between two patient rows, as the record keeps them. */
export function diffPatientDetails(
  before: Partial<Patient> | null | undefined,
  after: Partial<Patient> | null | undefined,
): ChartFieldChange[] {
  return diffFields<Patient>(before, after, PATIENT_DETAIL_FIELDS, DETAIL_NORMALIZE);
}

/** Columns of the patient row a caller may set in the same statement. */
export type PatientColumns = Partial<typeof patients.$inferInsert>;

/**
 * Writes `changes` to the patient row in one UPDATE (inside the caller's transaction) and
 * returns the rows it wrote, exactly as `tx.update(patients).set(changes)...returning()` would:
 * an empty list when the patient doesn't exist. Detail fields that differ before and after are
 * recorded as one change row for `actor`; nothing is recorded when none changed.
 */
export async function applyPatientDetails(
  tx: ClinicalTx,
  patientId: string,
  changes: PatientColumns,
  actor: ChartActor,
): Promise<Patient[]> {
  // The row as it was, locked for the rest of the transaction so the diff is the real one.
  const [before] = await tx
    .select()
    .from(patients)
    .where(eq(patients.id, patientId))
    .for("update")
    .limit(1);
  const written = await tx
    .update(patients)
    .set(changes)
    .where(eq(patients.id, patientId))
    .returning();
  const after = written[0];
  if (before && after) {
    await recordChartChange(tx, {
      patientId,
      actor,
      target: "patient",
      targetId: null,
      itemKind: null,
      action: "update",
      changes: diffPatientDetails(before, after),
    });
  }
  return written;
}

/**
 * Records the details a write the helper didn't make changed (the phone's create retry, an
 * upsert that met an existing row): `before` as read in the same transaction, `after` as
 * written. Nothing is recorded when no detail changed or there was no row before.
 */
export async function recordPatientDetailsChange(
  tx: ClinicalTx,
  patientId: string,
  before: Patient | null | undefined,
  after: Patient | null | undefined,
  actor: ChartActor,
): Promise<boolean> {
  if (!before || !after) return false;
  return recordChartChange(tx, {
    patientId,
    actor,
    target: "patient",
    targetId: null,
    itemKind: null,
    action: "update",
    changes: diffPatientDetails(before, after),
  });
}
