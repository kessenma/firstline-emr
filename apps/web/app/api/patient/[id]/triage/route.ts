// Docs: https://docs.firstline.care/clinicians/triage/
// app/api/patient/[id]/triage/route.ts

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { eq } from "drizzle-orm";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { dashboardRowView } from "@/lib/patient/chartAccess";
import { checkChartAccess, denySpecialtyChange } from "@/lib/patient/chartAccessDb";
import { recordChartUse } from "@/lib/patient/chartAccessRecord";
import { patientRowWithSpecialties } from "@/lib/specialties/read";
import { checkPatientSpecialties, writePatientSpecialties } from "@/lib/specialties/assign";
import { patientStatusSet, statusAfterPick } from "@/lib/patient/statusSet";
import { isTriage } from "@firstline/shared/user";
import { recordTriagePick } from "@/lib/medgemma/triageSpecialty";

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface TriageRequestBody {
  specialty?: string;
  specialties?: string[];
  hospital?: string | null;
  triagedBy?: {
    firstName: string;
    lastName: string;
    email: string;
  };
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  try {
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Extract ID from the URL path
    const pathParts = request.nextUrl.pathname.split("/");
    const id = pathParts[pathParts.length - 2]; // Get the ID from /api/patient/[id]/triage


    if (!id) {
      return NextResponse.json(
        { message: "Patient ID is required." },
        { status: 400 },
      );
    }

    // Validate UUID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { message: "Invalid patient ID format." },
        { status: 400 },
      );
    }

    const body = (await request.json()) as TriageRequestBody;
    const { specialty, specialties, hospital, triagedBy } = body;


    // Check if patient exists
    const existingPatient = await db
      .select()
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!existingPatient || existingPatient.length === 0) {
      return NextResponse.json(
        { message: "Patient not found." },
        { status: 404 },
      );
    }

    const rowOnly = (await checkChartAccess(session, id)).status === "denied";
    // Someone who may open the chart gets the whole record back: recorded as a change.
    if (!rowOnly) await recordChartUse(session.userId, id, request);

    // Only triage, coordinators and admins change a patient's specialties.
    const specialtyDenied = await denySpecialtyChange(
      session,
      id,
      specialty ? [specialty] : specialties,
    );
    if (specialtyDenied) return specialtyDenied;

    // Build update data
    const updateData: any = {
      updatedAt: new Date(),
    };

    // Handle specialty/specialties: which names the patient may hold is decided by
    // lib/specialties/assign.ts, and written through it below.
    const held =
      specialty || specialties
        ? await checkPatientSpecialties(db, id, specialty ? [specialty] : specialties)
        : null;
    if (held && !held.ok) {
      return NextResponse.json({ message: held.message, code: held.code }, { status: 400 });
    }
    if (held) updateData.hasSpecialtyWithoutDoctors = false;

    // Telehealth triage (lib/patient/statusSet.ts, org-modules D6): picking a specialty moves a
    // New patient to In care in this same save. The surgical set keeps its status as it is.
    if (held?.ok) {
      const moved = statusAfterPick(await patientStatusSet({ patientId: id }), existingPatient[0].status, held.value);
      if (moved) {
        updateData.status = moved;
        // Like "Pre-Op / Cleared" in the surgical set, the move records who triaged the patient.
        if (!triagedBy && isTriage(session.accountType)) {
          updateData.triagedBy = {
            firstName: session.firstName ?? "",
            lastName: session.lastName ?? "",
            email: session.email,
          };
        }
      }
    }

    // Handle hospital
    if (hospital !== undefined) {
      updateData.hospital = hospital;
    }

    // Handle triagedBy
    if (triagedBy) {
      updateData.triagedBy = triagedBy;
    }


    // Perform update
    const written = await db.transaction(async (tx) => {
      if (held?.ok) await writePatientSpecialties(tx, id, held.value);
      return tx.update(patients).set(updateData).where(eq(patients.id, id)).returning();
    });
    // The specialties as the rows hold them (lib/specialties/read.ts).
    const updatedPatient = await Promise.all(written.map((row) => patientRowWithSpecialties(db, row)));


    // Assigning a specialty is the defining triage action — record it.
    await recordPatientEditor({
      patientId: id,
      userId: session.userId,
      accountType: session.accountType,
    });

    // MedGemma's waiting suggestion (lib/medgemma/triageSpecialty.ts): the pick takes it or
    // changes it, in the record of suggestions. Never in the way of the save.
    if (held?.ok && held.value && held.value.length > 0) {
      await recordTriagePick(id, held.value[0], session.userId).catch((error) =>
        console.error("[medgemma] could not record the pick:", error instanceof Error ? error.message : String(error)),
      );
    }

    return NextResponse.json(
      {
        message: "Patient specialty updated successfully!",
        // Triage edits are dashboard edits, open to all staff; someone who
        // can't open the chart (lib/patient/chartAccess.ts) gets the row's
        // fields back, not the record.
        patient: rowOnly ? dashboardRowView(updatedPatient[0]) : updatedPatient[0],
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[Error] Error updating patient:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { message: "Failed to update patient.", error: errorMessage },
      { status: 500 },
    );
  }
}
