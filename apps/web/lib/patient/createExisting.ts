// apps/web/lib/patient/createExisting.ts
//
// A create request whose id is already a patient's.
//
// A client may choose the id of the patient it creates: the phone creates patients offline
// and uploads them later, and sends the same request again when the answer got lost. So a
// create can arrive for an id that exists. Both create routes (POST /api/patient and
// POST /api/patient/drafts/publish) answer it with the helpers here:
//
// - It writes nothing. Changing a patient goes through the edit route
//   (PATCH /api/patient/{id}) and its checks.
// - The chart rule comes first, as on the edit route: someone who can't open the chart gets
//   the edit route's 404, the same as for a patient that isn't there.
// - The person who created the patient, sending the same create again, gets the create's own
//   answer, so a retry is idempotent.
// - Anyone else who can open the chart gets 409. The phone's upload answers a 409 by sending
//   the change to the edit route.
//
// No rule of its own: who may open a chart is lib/patient/chartAccess.ts, through
// checkChartAccess, answered with denyUnlessChartAccess's 404. Nothing is written to the
// record of chart access here: the request writes nothing, and the creator's own retry gets
// back only what it sent.

import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { specialtiesDiffer } from "@firstline/shared/care-team";
import type { UserSession } from "@/lib/dal";
import { specialtyNamesOfPatient } from "@/lib/specialties/read";
import { checkChartAccess, PATIENT_NOT_FOUND } from "./chartAccessDb";

export const PATIENT_EXISTS_MESSAGE =
  "A patient with this id already exists. Send changes to the patient's own address.";

/** 409: the id is taken, and this request is not its creator's retry. */
export function patientExistsResponse(): NextResponse {
  return NextResponse.json({ error: PATIENT_EXISTS_MESSAGE, code: "patient_exists" }, { status: 409 });
}

export type StoredPatient = typeof patients.$inferSelect;

/** The patient with this id, or null. */
export async function storedPatient(patientId: string): Promise<StoredPatient | null> {
  const [row] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
  return row ?? null;
}

/**
 * The refusal for a create of a patient that exists, or null when the request may still be
 * its creator's retry (isRepeatOfCreate decides that, once the route knows what it would
 * have written).
 */
export async function denyCreateOfExisting(
  session: UserSession,
  stored: Pick<StoredPatient, "id" | "createdById">,
): Promise<NextResponse | null> {
  const check = await checkChartAccess(session, stored.id);
  if (check.status !== "allowed") {
    return NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 });
  }
  return stored.createdById === session.userId ? null : patientExistsResponse();
}

// Set by the server on every create, whatever the request holds.
const NOT_COMPARED: ReadonlySet<string> = new Set(["id", "createdById", "createdAt", "updatedAt"]);

function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortedKeys(v)]),
    );
  }
  return value;
}

function sameValue(stored: unknown, written: unknown): boolean {
  if (stored === null || stored === undefined || written === null || written === undefined) {
    return (stored ?? null) === (written ?? null);
  }
  if (stored instanceof Date || written instanceof Date) {
    const a = new Date(stored as Date | string).getTime();
    const b = new Date(written as Date | string).getTime();
    return !Number.isNaN(a) && a === b;
  }
  if (typeof stored === "object" || typeof written === "object") {
    return JSON.stringify(sortedKeys(stored)) === JSON.stringify(sortedKeys(written));
  }
  // Text columns hand a number or a yes/no back as text.
  return String(stored) === String(written);
}

/**
 * True when every field the create would write is what the patient already holds. A field
 * the request leaves out (undefined) is not written and not compared.
 */
export function holdsSameFields(stored: Record<string, unknown>, written: Record<string, unknown>): boolean {
  return Object.entries(written).every(
    ([key, value]) => value === undefined || NOT_COMPARED.has(key) || sameValue(stored[key], value),
  );
}

/**
 * True when the create is the same one that made this patient: the same fields and, when
 * the request names specialties, the same list. `specialties` is the checked list the route
 * would write (undefined: none sent).
 */
export async function isRepeatOfCreate(
  stored: StoredPatient,
  written: Record<string, unknown>,
  specialties: readonly string[] | null | undefined,
): Promise<boolean> {
  if (!holdsSameFields(stored, written)) return false;
  if (specialties === undefined) return true;
  return !specialtiesDiffer(await specialtyNamesOfPatient(db, stored.id), specialties);
}
