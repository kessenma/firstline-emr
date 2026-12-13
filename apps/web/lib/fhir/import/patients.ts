// lib/fhir/import/patients.ts
//
// Writes an imported patient. Deliberately not `POST /api/patient`: that route notifies every
// Triage user and fills in-app defaults (F10). Import is quiet (D8): one summary at the end,
// sent by the job runner. The record number comes from the column default (patients_mrn_seq);
// status and priority keep their defaults (Kyle).

import { eq } from "drizzle-orm";
import { missions, patients } from "@/db/schema";
import type { DbOrTx } from "@/lib/clinical/listItems";
import { isUuid } from "../ids";
import { cutText } from "../text";
import type { PatientFields } from "./plan";

/** Where imported patients land. */
export interface ImportPlacement {
  missionId: string | null;
}

/**
 * Where a run's patients land: the mission the admin picked for the run (`options.missionId`),
 * or none. Status and priority are never set here: the table's defaults apply. Keep every
 * placement rule in this one function.
 */
export async function importedPatientPlacement(
  handle: DbOrTx,
  options: Record<string, unknown> | null | undefined,
): Promise<{ placement: ImportPlacement; note: string | null }> {
  const raw = options?.missionId;
  const missionId = typeof raw === "string" && isUuid(raw) ? raw : null;
  if (!missionId) return { placement: { missionId: null }, note: null };
  const [mission] = await handle
    .select({ id: missions.id })
    .from(missions)
    .where(eq(missions.id, missionId))
    .limit(1);
  if (!mission) {
    return {
      placement: { missionId: null },
      note: "The chosen mission no longer exists; patients were imported without a mission.",
    };
  }
  return { placement: { missionId }, note: null };
}

function fit(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  return cutText(value, max, { wordBoundary: false }).head;
}

/**
 * Inserts one imported patient with a known id; does nothing when the id already exists (a
 * replayed batch). Returns true when a row was inserted. Never notifies anyone.
 */
export async function insertImportedPatient(
  handle: DbOrTx,
  id: string,
  fields: PatientFields,
  placement: ImportPlacement,
): Promise<boolean> {
  const phone =
    fields.phone && fields.phone.phoneNumber
      ? {
          countryCode: fit(fields.phone.countryCode, 16) ?? "",
          phoneNumber: fit(fields.phone.phoneNumber, 64) ?? "",
        }
      : null;
  const inserted = await handle
    .insert(patients)
    .values({
      id,
      firstName: fit(fields.firstName, 255),
      lastName: fit(fields.lastName, 255),
      dob: fields.dob ? new Date(`${fields.dob}T00:00:00.000Z`) : null,
      gender: fields.gender,
      phone,
      email: fit(fields.email, 255),
      city: fit(fields.city, 255),
      country: fit(fields.country, 255),
      language: fit(fields.language, 100),
      missionId: placement.missionId,
    })
    .onConflictDoNothing({ target: patients.id })
    .returning({ id: patients.id });
  return inserted.length > 0;
}
