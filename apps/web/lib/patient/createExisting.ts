// apps/web/lib/patient/createExisting.ts
//
// A create request whose id is already a patient's.
//
// A client may choose the id of the patient it creates: the phone creates patients offline
// and uploads them later, and sends the same request again when the answer got lost, possibly
// much later. So a create can arrive for an id that exists. Both create routes
// (POST /api/patient and POST /api/patient/drafts/publish) answer it with the helpers here:
//
// - It writes nothing. Changing a patient goes through the edit route
//   (PATCH /api/patient/{id}) and its checks.
// - The chart rule comes first, as on the edit route: someone who can't open the chart gets
//   the edit route's 404, the same as for a patient that isn't there.
// - The person who created the patient gets the create's own answer, with the patient as it
//   is now, so a retry is idempotent. That holds whatever the request holds: a repeat is not
//   an edit. When someone changed the patient since (a web edit), the stored patient no longer
//   matches the create, and a 409 there would make the phone send the old fields to the edit
//   route, undoing the later change. Nobody is told again and the creation time stays.
// - Anyone else who can open the chart gets 409. The phone's upload answers a 409 by sending
//   the change to the edit route.
//
// No rule of its own: who may open a chart is lib/patient/chartAccess.ts, through
// checkChartAccess, answered with denyUnlessChartAccess's 404. A refused request and a 409
// write nothing to the record of chart access: they read nothing of the chart. The creator's
// answer carries the patient as it is now, so it is recorded as an open
// (chartAccessRecord.ts), from the web or the phone by how the request signed in.

import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { chartUseOfMethod } from "@firstline/shared/care-team";
import type { UserSession } from "@/lib/dal";
import { patientRowWithSpecialties } from "@/lib/specialties/read";
import { checkChartAccess, PATIENT_NOT_FOUND } from "./chartAccessDb";
import { recordChartAccess, requestSource } from "./chartAccessRecord";

export const PATIENT_EXISTS_MESSAGE =
  "A patient with this id already exists. Send changes to the patient's own address.";

/** What a create answers; its creator's repeat answers the same. */
export const PATIENT_CREATED_MESSAGE = "Patient created successfully!";

/** 409: the id is taken, and this request is not its creator's retry. */
export function patientExistsResponse(): NextResponse {
  return NextResponse.json({ error: PATIENT_EXISTS_MESSAGE, code: "patient_exists" }, { status: 409 });
}

/**
 * The drafts route's answer when a new draft's id is another draft's. Only the web form saves
 * drafts: it shows `error` and follows no status with another request.
 */
export const DRAFT_ID_TAKEN = {
  error: "This id is already in use. Nothing was saved.",
  code: "draft_id_taken",
} as const;

export type StoredPatient = typeof patients.$inferSelect;

/** The patient with this id, or null. */
export async function storedPatient(patientId: string): Promise<StoredPatient | null> {
  const [row] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
  return row ?? null;
}

/**
 * The refusal for a create of a patient that exists, or null when the caller created that
 * patient (answered with creatorsCreateAnswer).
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

/**
 * POST /api/patient, the creator's create for a patient that exists (denyCreateOfExisting let
 * it through): the answer a create gives, with the patient as it is now, recorded as an open
 * of the chart. Writes nothing else.
 */
export async function creatorsCreateAnswer(
  session: UserSession,
  stored: StoredPatient,
  request: Request,
): Promise<NextResponse> {
  await recordChartAccess({
    userId: session.userId,
    patientId: stored.id,
    action: chartUseOfMethod("GET"),
    source: requestSource(request),
  });
  return NextResponse.json(
    { message: PATIENT_CREATED_MESSAGE, patient: await patientRowWithSpecialties(db, stored) },
    { status: 201 },
  );
}
