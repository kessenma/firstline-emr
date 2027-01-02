// app/api/patient/[id]/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { patients, users, rxOrders, patientMedia } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { sendPatientDeletionMessage } from "@/utils/telegram/sendPatientDeletionMessage";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { storageService } from "@/lib/storage";
import { deletePatientRecorded } from "@/lib/fhir/api/deletions";
import { hasLegacyText, oldAppLegacyFields, pickLegacyFields } from "@/lib/clinical/bridge";
import { applyLegacyText } from "@/lib/clinical/listItems";
import { listItemUser } from "@/lib/clinical/access";
import { readTypedMeasures } from "@firstline/shared/visits";
import { dashboardRowView, isDashboardOnlyUpdate } from "@/lib/patient/chartAccess";
import { mayDeletePatient, patientDeleteRefusal } from "@/lib/patient/patientDeletion";
import { getOrgProfile } from "@/lib/org/profile";
import {
  checkChartAccess,
  loadCareTeamLeadIds,
  denySpecialtyChange,
  denyUnlessChartAccess,
  checkWithJoinPrompt,
  PATIENT_NOT_FOUND,
} from "@/lib/patient/chartAccessDb";
import { parseGenderUpdate } from "@/lib/patients/patientGender";
import { enumValueProblem } from "@/lib/enumField";
import { recordChartAccess, recordChartUse, requestSource } from "@/lib/patient/chartAccessRecord";
import { guardClearedMove } from "@/lib/anesthesia/clearance";
import { patientStatusSet, statusAfterPick, statusUpdateProblem } from "@/lib/patient/statusSet";
import { patientRowWithSpecialties, patientSpecialtyNames } from "@/lib/specialties/read";
import { checkPatientSpecialties, writePatientSpecialties } from "@/lib/specialties/assign";
import { recordPickAfterSave } from "@/lib/medgemma/triageSpecialty";

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    // Support both NextAuth sessions (web) and JWT tokens (mobile)
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = await props.params;
    const patientId = params.id;


    // Validate UUID format
    if (!UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Invalid patient ID format" },
        { status: 400 },
      );
    }

    // The chart rule (lib/patient/chartAccess.ts). A chart the user can't
    // open answers 403 with the join prompt's text.
    // On success the check says how the chart opened: the reply carries it so a
    // chart opened through a 24-hour look can say so (and until when).
    const gate = await checkWithJoinPrompt(session, patientId);
    if ("denied" in gate) return gate.denied;
    const access = gate.allowed;

    // Fetch patient with coordinator details
    const patient = await db
      .select({
        id: patients.id,
        mrn: patients.mrn,
        firstName: patients.firstName,
        lastName: patients.lastName,
        phone: patients.phone,
        email: patients.email,
        telegramChatId: patients.telegramChatId,
        telegramAccessHash: patients.telegramAccessHash,
        bmi: patients.bmi,
        heightValue: patients.heightValue,
        heightUnit: patients.heightUnit,
        weightValue: patients.weightValue,
        weightUnit: patients.weightUnit,
        dob: patients.dob,
        gender: patients.gender,
        country: patients.country,
        city: patients.city,
        language: patients.language,
        occupation: patients.occupation,
        chiefComplaint: patients.chiefComplaint,
        diagnosis: patients.diagnosis,
        diagnosisCat: patients.diagnosisCat,
        icd10: patients.icd10,
        hospital: patients.hospital,
        priority: patients.priority,
        specialties: patientSpecialtyNames(),
        status: patients.status,
        baselineAmbu: patients.baselineAmbu,
        pmhx: patients.pmhx,
        pshx: patients.pshx,
        famhx: patients.famhx,
        allergies: patients.allergies,
        currentMeds: patients.currentMeds,
        prevMeds: patients.prevMeds,
        smokeCount: patients.smokeCount,
        drinkCount: patients.drinkCount,
        otherDrugs: patients.otherDrugs,
        coordinatorId: patients.coordinatorId,
        triagedBy: patients.triagedBy,
        careTeam: patients.careTeam,
        isPatient: patients.isPatient,
        patientRelation: patients.patientRelation,
        genderPreference: patients.genderPreference,
        previouslyRegistered: patients.previouslyRegistered,
        scheduledVidChat: patients.scheduledVidChat,
        surgeryDate: patients.surgeryDate,
        dashboardNotes: patients.dashboardNotes,
        hasSubmittedInfo: patients.hasSubmittedInfo,
        missionId: patients.missionId,
        createdAt: patients.createdAt,
        updatedAt: patients.updatedAt,
        // Include coordinator details
        coordinator: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          accountType: users.accountType,
        },
      })
      .from(patients)
      .leftJoin(users, eq(patients.coordinatorId, users.id))
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });
    }

    // Fetch patient media. `id` is required by the client — without it the
    // gallery cannot address a single photo for deletion.
    const photos = await db
      .select({
        id: patientMedia.id,
        url: patientMedia.url,
        contentType: patientMedia.contentType,
        source: patientMedia.source,
        // The anesthesia case a photo of a paper record names; null on every other photo.
        caseId: patientMedia.caseId,
        uploadedAt: patientMedia.uploadedAt,
      })
      .from(patientMedia)
      .where(eq(patientMedia.patientId, patientId));

    // The record of chart access (lib/patient/chartAccessRecord.ts); a failed
    // write doesn't stop the chart from opening.
    await recordChartAccess({
      userId: session.userId,
      patientId,
      action: "open",
      source: requestSource(request),
    });

    return NextResponse.json({
      patient: { ...patient[0], photos },
      chartAccess: { allowed: true, reason: access.reason, lookEndsAt: access.lookEndsAt ?? null },
    });
  } catch (error) {
    console.error("[Error] Error fetching patient:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    // Support both NextAuth sessions (web) and JWT tokens (mobile)
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = await props.params;
    const patientId = params.id;


    // Validate UUID format
    if (!UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Invalid patient ID format" },
        { status: 400 },
      );
    }

    const requestData = await request.json();

    // Dashboard row edits (priority, status, specialty, dashboard note) are
    // open to every staff member, as the list shows those fields to all of
    // them; anything else is a chart edit and follows the chart rule. A
    // dashboard edit by someone who can't open the chart answers with the
    // row's fields only.
    let rowOnly = false;
    if (!isDashboardOnlyUpdate(requestData)) {
      const denied = await denyUnlessChartAccess(session, patientId, request);
      if (denied) return denied;
    } else {
      const check = await checkChartAccess(session, patientId);
      // No such patient (or, on a demo, another visitor's: lib/demo/spaces.ts).
      if (check.status === "missing") {
        return NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 });
      }
      rowOnly = check.status === "denied";
      // Someone who may open the chart gets the whole record back: recorded as a change.
      if (!rowOnly) await recordChartUse(session.userId, patientId, request);
    }

    // Only triage, coordinators and admins change a patient's specialties.
    const specialtyDenied = await denySpecialtyChange(
      session,
      patientId,
      requestData?.specialties,
    );
    if (specialtyDenied) return specialtyDenied;

    // Destructure to check if it's an RX order update
    const { rxOrderId, updatedRxOrder, ...patientUpdateData } = requestData;

    if (rxOrderId && updatedRxOrder) {

      // **Validation for RX Order**
      if (!updatedRxOrder.rxDispenserName && !updatedRxOrder.RxDispenserName) {
        console.error("[Error] Validation failed: Missing RX Dispenser Name.");
        return NextResponse.json(
          { error: "RX dispenser name is required." },
          { status: 400 },
        );
      }
      // rxStatus goes into an enum column: a value outside its list is a 400, not a 500.
      if (updatedRxOrder.rxStatus) {
        const problem = enumValueProblem("rxStatus", updatedRxOrder.rxStatus, rxOrders.rxStatus);
        if (problem) return NextResponse.json({ error: problem, field: "rxStatus" }, { status: 400 });
      }

      // **Step 1: Find the RX order**
      const existingRxOrder = await db
        .select()
        .from(rxOrders)
        .where(
          and(
            eq(rxOrders.patientId, patientId),
            eq(rxOrders.rxOrderId, rxOrderId),
          ),
        )
        .limit(1);

      if (!existingRxOrder || existingRxOrder.length === 0) {
        console.error(
          `[Error] RX Order with ID ${rxOrderId} not found for patient ${patientId}.`,
        );
        return NextResponse.json(
          { error: "RX order not found." },
          { status: 404 },
        );
      }


      // **Step 2: Prepare the update fields**
      const updateFields: any = {
        updatedAt: new Date(),
      };

      if (updatedRxOrder.rxDispenserName || updatedRxOrder.RxDispenserName) {
        updateFields.rxDispenserName =
          updatedRxOrder.rxDispenserName || updatedRxOrder.RxDispenserName;
      }

      if (
        updatedRxOrder.rxDispenserContact ||
        updatedRxOrder.RxDispenserContact
      ) {
        updateFields.rxDispenserContact =
          updatedRxOrder.rxDispenserContact ||
          updatedRxOrder.RxDispenserContact;
      }

      if (updatedRxOrder.rxStatus) {
        updateFields.rxStatus = updatedRxOrder.rxStatus;
      }

      if (updatedRxOrder.submitted !== undefined) {
        updateFields.submitted = updatedRxOrder.submitted;
      }

      if (updatedRxOrder.partialRxNotes !== undefined) {
        updateFields.partialRxNotes = updatedRxOrder.partialRxNotes;
      }

      // **Step 3: Clear QR codes if submitted**
      if (updatedRxOrder.submitted) {
        updateFields.pharmacyQrCode = null;
        updateFields.pharmacyQrUrl = null;
      }

      // **Step 4: Apply the updates**
      const updated = await db
        .update(rxOrders)
        .set(updateFields)
        .where(eq(rxOrders.id, existingRxOrder[0].id))
        .returning();


      // Fetch updated patient with all details
      const updatedPatient = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          phone: patients.phone,
          email: patients.email,
          telegramChatId: patients.telegramChatId,
          telegramAccessHash: patients.telegramAccessHash,
          bmi: patients.bmi,
          dob: patients.dob,
          gender: patients.gender,
          country: patients.country,
          city: patients.city,
          language: patients.language,
          occupation: patients.occupation,
          chiefComplaint: patients.chiefComplaint,
          diagnosis: patients.diagnosis,
          diagnosisCat: patients.diagnosisCat,
          icd10: patients.icd10,
          hospital: patients.hospital,
          priority: patients.priority,
          specialties: patientSpecialtyNames(),
          status: patients.status,
          baselineAmbu: patients.baselineAmbu,
          pmhx: patients.pmhx,
          pshx: patients.pshx,
          famhx: patients.famhx,
          allergies: patients.allergies,
          currentMeds: patients.currentMeds,
          prevMeds: patients.prevMeds,
          smokeCount: patients.smokeCount,
          drinkCount: patients.drinkCount,
          otherDrugs: patients.otherDrugs,
          coordinatorId: patients.coordinatorId,
          triagedBy: patients.triagedBy,
          careTeam: patients.careTeam,
          isPatient: patients.isPatient,
          patientRelation: patients.patientRelation,
          genderPreference: patients.genderPreference,
          previouslyRegistered: patients.previouslyRegistered,
          scheduledVidChat: patients.scheduledVidChat,
          surgeryDate: patients.surgeryDate,
          dashboardNotes: patients.dashboardNotes,
          hasSubmittedInfo: patients.hasSubmittedInfo,
          createdAt: patients.createdAt,
          updatedAt: patients.updatedAt,
        })
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);

      return NextResponse.json(
        {
          message: "RX order updated successfully.",
          patient: updatedPatient[0],
        },
        { status: 200 },
      );
    } else {

      // Check if patient exists
      const existingPatient = await db
        .select()
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);

      if (!existingPatient || existingPatient.length === 0) {
        console.error("[Error] Patient with ID", patientId, "not found.");
        return NextResponse.json(
          { error: "Patient not found" },
          { status: 404 },
        );
      }

      // Build update object
      const updateData: any = {
        updatedAt: new Date(),
      };

      // patients.gender is an enum (Male/Female): reject anything else with a 400 instead of
      // letting Postgres fail the whole update (a gender preference belongs in genderPreference).
      const genderUpdate = parseGenderUpdate(patientUpdateData.gender);
      if (!genderUpdate.ok) {
        return NextResponse.json({ error: genderUpdate.error }, { status: 400 });
      }
      patientUpdateData.gender = genderUpdate.value;

      // priority, status and baselineAmbu are enums as well: a value outside the
      // database's list is a 400 that names the field (lib/enumField.ts).
      for (const field of ["priority", "status", "baselineAmbu"] as const) {
        if (patientUpdateData[field] === undefined) continue;
        const problem = enumValueProblem(field, patientUpdateData[field], patients[field]);
        if (problem) return NextResponse.json({ error: problem, field }, { status: 400 });
      }

      // The patient's status set (lib/patient/statusSet.ts, org-modules D5, D6): a status of
      // the set, or the one the patient already has. In a telehealth organization a clinician
      // can't set a patient back to New, and picking a specialty moves New to In care in the
      // same save.
      const storedStatus = existingPatient[0].status;
      const statusSet =
        patientUpdateData.status !== undefined || patientUpdateData.specialties !== undefined
          ? await patientStatusSet({ patientId })
          : null;
      if (statusSet && patientUpdateData.status !== undefined && patientUpdateData.status !== null) {
        const problem = statusUpdateProblem(statusSet, patientUpdateData.status, storedStatus, session.accountType);
        if (problem) return NextResponse.json({ error: problem, field: "status" }, { status: 400 });
      }
      if (statusSet && patientUpdateData.status === undefined && Array.isArray(patientUpdateData.specialties)) {
        const moved = statusAfterPick(statusSet, storedStatus, patientUpdateData.specialties);
        if (moved) patientUpdateData.status = moved;
      }

      // Map all possible fields from patientUpdateData
      const fieldMappings: { [key: string]: string } = {
        firstName: "firstName",
        lastName: "lastName",
        phone: "phone",
        email: "email",
        telegramChatId: "telegramChatId",
        telegramAccessHash: "telegramAccessHash",
        bmi: "bmi",
        dob: "dob",
        gender: "gender",
        country: "country",
        city: "city",
        language: "language",
        occupation: "occupation",
        chiefComplaint: "chiefComplaint",
        diagnosis: "diagnosis",
        diagnosisCat: "diagnosisCat",
        icd10: "icd10",
        hospital: "hospital",
        priority: "priority",
        // specialties: written through lib/specialties/assign.ts, see below
        status: "status",
        baselineAmbu: "baselineAmbu",
        // pmhx, pshx, famhx, allergies, currentMeds, prevMeds: list rows, see below
        smokeCount: "smokeCount",
        drinkCount: "drinkCount",
        otherDrugs: "otherDrugs",
        coordinatorId: "coordinatorId",
        triagedBy: "triagedBy",
        careTeam: "careTeam",
        isPatient: "isPatient",
        patientRelation: "patientRelation",
        genderPreference: "genderPreference",
        previouslyRegistered: "previouslyRegistered",
        scheduledVidChat: "scheduledVidChat",
        surgeryDate: "surgeryDate",
        dashboardNotes: "dashboardNotes",
        hasSubmittedInfo: "hasSubmittedInfo",
        missionId: "missionId",
      };

      for (const [key, dbField] of Object.entries(fieldMappings)) {
        if (patientUpdateData[key] !== undefined) {
          // Handle date fields
          if (
            key === "dob" ||
            key === "scheduledVidChat" ||
            key === "surgeryDate"
          ) {
            updateData[dbField] = patientUpdateData[key]
              ? new Date(patientUpdateData[key])
              : null;
          } else {
            updateData[dbField] = patientUpdateData[key];
          }
        }
      }

      // Typed height and weight: stored as entered, value and unit together (Q74).
      const measures = readTypedMeasures(patientUpdateData ?? {});
      if (!measures.ok) {
        return NextResponse.json({ error: measures.error }, { status: 400 });
      }
      Object.assign(updateData, measures.value);

      // Clear the unassigned-specialty flag when specialties are updated
      if (patientUpdateData.specialties !== undefined) {
        updateData.hasSpecialtyWithoutDoctors = false;
      }


      // The six history fields from older clients become list rows (new lines only); the
      // columns are rewritten from the rows, never from the request text.
      const legacyFields = oldAppLegacyFields(pickLegacyFields(patientUpdateData));

      // Which clearances a patient needs before "Pre-Op / Cleared" (anesthesia plan D16).
      // Does nothing with the organization's default setting.
      const cleared = await guardClearedMove(request, patientId, existingPatient[0].status, updateData);
      if (cleared.response) return cleared.response;

      // Which specialties the patient may hold (lib/specialties/assign.ts); written below,
      // before the row's other fields, so the row handed back is the row as stored.
      const held =
        patientUpdateData.specialties !== undefined
          ? await checkPatientSpecialties(db, patientId, patientUpdateData.specialties)
          : null;
      if (held && !held.ok) {
        return NextResponse.json({ error: held.message, code: held.code }, { status: 400 });
      }

      // Perform update
      const updatedPatient = await db.transaction(async (tx) => {
        if (hasLegacyText(legacyFields)) {
          await applyLegacyText(tx, patientId, legacyFields, {
            source: "legacy_app",
            user: listItemUser(session),
          });
        }
        if (held?.ok) await writePatientSpecialties(tx, patientId, held.value);
        const written = await tx
          .update(patients)
          .set(updateData)
          .where(eq(patients.id, patientId))
          .returning();
        // The specialties as the rows hold them once this statement has written the list.
        return Promise.all(written.map((row) => patientRowWithSpecialties(tx, row)));
      });


      // Editing a patient records you on their care team (Triage/Coordinator
      // only). Non-fatal — the update above is already committed.
      await recordPatientEditor({
        patientId,
        userId: session.userId,
        accountType: session.accountType,
      });

      // A specialty written here (the phone's Use and the phone's specialty picker save through
      // this route) takes or changes MedGemma's waiting suggestion, as the triage route does.
      if (held?.ok) await recordPickAfterSave(patientId, held.value, session.userId);

      return NextResponse.json(
        {
          patient: rowOnly
            ? dashboardRowView(updatedPatient[0])
            : updatedPatient[0],
          ...cleared.extra,
        },
        { status: 200 },
      );
    }
  } catch (error) {
    console.error("[Error] Unexpected error while updating patient:", error);
    return NextResponse.json(
      { error: "Failed to update patient." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await props.params;

    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Valid patient ID is required" },
        { status: 400 },
      );
    }

    // A patient that is already gone keeps the idempotent 200 below; one the
    // user can't open answers 404.
    const access = await checkChartAccess(session, id);
    if (access.status === "denied") {
      return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });
    }

    // Find the patient first
    const existing = await db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        telegramChatId: patients.telegramChatId,
        language: patients.language,
      })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!existing || existing.length === 0) {
      // Record doesn't exist — treat as success for idempotent PowerSync retries
      return NextResponse.json({ message: "Patient not found" }, { status: 200 });
    }

    // Deleting for good is for admins, and for the care-team lead when the
    // organisation allows it (lib/patient/patientDeletion.ts, admin Privacy
    // Settings); the phone shows this sentence for a refused synced delete.
    if (!session.isAdmin) {
      const { leadsDeletePatients } = await getOrgProfile();
      const leads = leadsDeletePatients ? await loadCareTeamLeadIds(id) : [];
      if (!mayDeletePatient(session, leads, leadsDeletePatients)) {
        return NextResponse.json({ error: patientDeleteRefusal(leadsDeletePatients) }, { status: 403 });
      }
    }

    const patient = existing[0];

    // Full cleanup (Telegram notification, media, etc.)
    if (patient.telegramChatId) {
      try {
        await sendPatientDeletionMessage(
          patient.telegramChatId,
          `${patient.firstName} ${patient.lastName}`,
          patient.language || "english",
        );
      } catch (telegramError) {
        console.error("[Warning] Failed to send Telegram deletion message:", telegramError);
      }

      const env = storageService.getEnvironmentPrefix();
      try {
        await Promise.all([
          storageService.deleteByPrefix(`${env}/telegram/photos/${patient.telegramChatId}`),
          storageService.deleteByPrefix(`${env}/telegram/audio/${patient.telegramChatId}`),
        ]);
      } catch (mediaError) {
        console.error("[Warning] Failed to delete telegram media:", mediaError);
      }
    }

    // Delete patient media from storage
    const env = storageService.getEnvironmentPrefix();
    try {
      await storageService.deleteByPrefix(`${env}/patient-media/${id}`);
      await storageService.deleteByPrefix(`${env}/patient-photos/${id}`);
    } catch (mediaError) {
      console.error("[Warning] Failed to delete patient media:", mediaError);
    }

    await deletePatientRecorded(id);
    console.info("[patient-delete] patient", id, "deleted by", session.userId);
    await recordChartAccess({
      userId: session.userId,
      patientId: id,
      action: "delete",
      source: requestSource(request),
    });

    return NextResponse.json({
      message: `Patient ${patient.firstName} ${patient.lastName} deleted successfully`,
    });
  } catch (error: any) {
    console.error("[Error] Failed to delete patient:", error.message);
    return NextResponse.json(
      { error: "Failed to delete patient" },
      { status: 500 },
    );
  }
}
