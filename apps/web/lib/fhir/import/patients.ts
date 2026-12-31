// lib/fhir/import/patients.ts
//
// Writes an imported patient. Deliberately not `POST /api/patient`: that route notifies every
// Triage user and fills in-app defaults (F10). Import is quiet (D8): one summary at the end,
// sent by the job runner. The record number comes from the column default (patients_mrn_seq);
// priority keeps its default (Kyle). The status is the first value of the organization's status
// set (lib/patient/statusSet.ts, org-modules D5): the column default in a surgical organization,
// "New" in a telehealth one.

import { eq } from "drizzle-orm";
import { missions, patients } from "@/db/schema";
import type { DbOrTx } from "@/lib/clinical/listItems";
import { patientStatusSet } from "@/lib/patient/statusSet";
import { defaultStatusFor, type PatientStatus } from "@firstline/shared/patient";
import { isUuid } from "../ids";
import { cutText } from "../text";
import type { PatientFields } from "./plan";

/** Where imported patients land. */
export interface ImportPlacement {
  missionId: string | null;
  /** The status a new imported patient starts with: the first value of the organization's set. */
  status: PatientStatus;
}

/**
 * Where a run's patients land: the mission the admin picked for the run (`options.missionId`),
 * or none, and the status set's first value. Priority is never set here: the table's default
 * applies. Keep every placement rule in this one function.
 */
export async function importedPatientPlacement(
  handle: DbOrTx,
  options: Record<string, unknown> | null | undefined,
): Promise<{ placement: ImportPlacement; note: string | null }> {
  const raw = options?.missionId;
  const missionId = typeof raw === "string" && isUuid(raw) ? raw : null;
  const status = defaultStatusFor(await patientStatusSet());
  if (!missionId) return { placement: { missionId: null, status }, note: null };
  const [mission] = await handle
    .select({ id: missions.id })
    .from(missions)
    .where(eq(missions.id, missionId))
    .limit(1);
  if (!mission) {
    return {
      placement: { missionId: null, status },
      note: "The chosen mission no longer exists; patients were imported without a mission.",
    };
  }
  return { placement: { missionId, status }, note: null };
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
      status: placement.status,
    })
    .onConflictDoNothing({ target: patients.id })
    .returning({ id: patients.id });
  return inserted.length > 0;
}
