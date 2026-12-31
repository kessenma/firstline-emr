// app/api/patient/route.ts

export const dynamic = "force-dynamic";

import { noticeLink } from "@firstline/shared/notifications";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { eq } from "drizzle-orm";
import { patientListResponse } from "@/lib/patient/listPage";
import { PatientStatusList } from "@/data/patientStatus.enum";
import { notArchivedPatient } from "@/lib/patient/archive";
import { statusForCreate } from "@/lib/patient/statusSet";
import { getActiveIntakeMission } from "@/lib/missions/getActiveIntakeMission";
import { notificationService } from "@/lib/NotificationService";
import { validateCreateListItems, type ListItemInput } from "@firstline/shared/clinical";
import { hasLegacyText, oldAppLegacyFields, pickLegacyFields } from "@/lib/clinical/bridge";
import { applyLegacyText, createListItems } from "@/lib/clinical/listItems";
import { listItemUser } from "@/lib/clinical/access";
import { checkCreateGender, requiresGender } from "@/lib/patient/createGender";
import { enumValueProblem } from "@/lib/enumField";
import { decodeJsonText, parsePatientPhone } from "@firstline/shared/patient-utils";
import { guardClearedMove } from "@/lib/anesthesia/clearance";
import { ensureCareTeamMembership } from "@/lib/server/ensureCareTeamMembership";
import { isClinician, TRIAGE } from "@firstline/shared/user";
import { patientRowWithSpecialties } from "@/lib/specialties/read";
import { checkPatientSpecialties, writePatientSpecialties } from "@/lib/specialties/assign";
import {
  denyCreateOfExisting,
  isRepeatOfCreate,
  patientExistsResponse,
  storedPatient,
  type StoredPatient,
} from "@/lib/patient/createExisting";

// Phone app builds before the upload fix sent phone and specialties as JSON text
// ("{\"countryCode\":…}", "[\"Spine\"]"). Store the real shapes whatever the client sends.
function phoneInput(phone: unknown) {
  return typeof phone === "string" ? parsePatientPhone(phone) : phone;
}

function specialtiesInput(specialties: unknown) {
  if (typeof specialties !== "string") return specialties;
  const decoded = decodeJsonText(specialties);
  if (Array.isArray(decoded)) return decoded;
  return typeof decoded === "string" && decoded.trim() ? [decoded] : [];
}

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The patient list (dashboard): every staff member sees every patient here, so
// it carries the shared list fields only (lib/patient/listFields.ts). Contact
// details, date of birth and the clinical record open with the chart. `fields`
// in the query is ignored (older clients send `fields=minimal`).
export async function GET(request: NextRequest) {
  try {
    // Support both NextAuth sessions (web) and JWT tokens (mobile)
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // `scope=all` powers the "All Patients" view: active AND discharged from a
    // single cursor, so it paginates coherently. Default excludes discharged.
    const includeDischarged = new URL(request.url).searchParams.get("scope") === "all";
    return await patientListResponse(
      request.url,
      session,
      includeDischarged ? undefined : notArchivedPatient(),
    );
  } catch (error: any) {
    console.error("[Error] Failed to fetch all patients:", error.message);
    return NextResponse.json(
      { error: `Failed to fetch all patients: ${error.message}` },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // Support both NextAuth sessions (web) and JWT tokens (mobile)
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json();

    const {
      id, // client-provided UUID (e.g. from PowerSync offline create)
      firstName,
      lastName,
      dob,
      language,
      chiefComplaint,
      city,
      country,
      priority,
      specialty,
      specialties,
      status,
      coordinatorId, // not stored: no column takes it
      assignedDocId, // Doctors' ID (not used in current schema)
      phone,
      email,
      telegramChatId,
      telegramAccessHash,
      gender,
      bmi,
      occupation,
      diagnosis,
      diagnosisCat,
      icd10,
      hospital,
      missionId,
      baselineAmbu,
      genderPreference,
      isPatient,
      patientRelation,
      previouslyRegistered,
      dashboardNotes,
    } = payload;

    // An id that is already a patient's: this request changes nothing. It is either the
    // creator's own create arriving again, answered further down, or it is refused here the
    // way the edit route refuses (lib/patient/createExisting.ts).
    const sentId = typeof id === "string" && UUID_REGEX.test(id) ? id : null;
    const existing = sentId ? await storedPatient(sentId) : null;
    if (existing) {
      const refused = await denyCreateOfExisting(session, existing);
      if (refused) return refused;
    }

    // Gender (Q90): required when the web form or web CSV asks for it; older phone builds and
    // the phone's CSV upload don't, and keep creating patients without one.
    const genderCheck = checkCreateGender(gender, requiresGender(payload));
    if (!genderCheck.ok) {
      return NextResponse.json({ message: genderCheck.error, field: "gender" }, { status: 400 });
    }

    // priority, status and baselineAmbu go into enum columns: a value outside the database's
    // list is a 400 that names the field (lib/enumField.ts), not a 500. A missing or empty
    // priority or status takes the default below, as before.
    for (const [field, value] of [
      ["priority", priority || undefined],
      ["status", status || undefined],
      ["baselineAmbu", baselineAmbu],
    ] as const) {
      if (value === undefined) continue;
      const problem = enumValueProblem(field, value, patients[field]);
      if (problem) return NextResponse.json({ message: problem, field }, { status: 400 });
    }

    // The status follows the organization's status set (lib/patient/statusSet.ts, org-modules
    // D5): a missing status or the surgical default becomes the set's first value ("New" in a
    // telehealth organization); a value of the other set is refused. A demo visitor who
    // answered "telehealth" gets that set for their own patients (org-modules D14).
    const createStatus = await statusForCreate(status, session);
    if (!createStatus.ok) {
      return NextResponse.json({ message: createStatus.error, field: "status" }, { status: 400 });
    }

    // Build patient data
    const patientData: any = {
      firstName,
      lastName,
      dob: dob ? new Date(dob) : null,
      language,
      chiefComplaint,
      city,
      country,
      priority: priority || "Not Selected",
      status: createStatus.status,
      hospital: hospital || null,
      createdById: session.userId, // audit trail: who created this patient
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Use client-provided ID if valid (e.g. from PowerSync offline create)
    if (sentId) {
      patientData.id = sentId;
    }

    // A new patient has no clearance yet: where the organization asks for the anesthesia
    // assessment first (plan D16), it starts as not cleared. Nothing changes by default.
    const cleared = await guardClearedMove(request, null, null, patientData, PatientStatusList.PRE_OP_NOT_CLEARED);
    if (cleared.response) return cleared.response;

    // Add optional fields
    if (phone !== undefined) patientData.phone = phoneInput(phone);
    if (email !== undefined) patientData.email = email;
    if (telegramChatId !== undefined)
      patientData.telegramChatId = telegramChatId;
    if (telegramAccessHash !== undefined)
      patientData.telegramAccessHash = telegramAccessHash;
    if (genderCheck.gender !== undefined) patientData.gender = genderCheck.gender;
    if (bmi !== undefined) patientData.bmi = bmi;
    if (occupation !== undefined) patientData.occupation = occupation;
    if (diagnosis !== undefined) patientData.diagnosis = diagnosis;
    if (diagnosisCat !== undefined) patientData.diagnosisCat = diagnosisCat;
    if (icd10 !== undefined) patientData.icd10 = icd10;
    if (baselineAmbu !== undefined) patientData.baselineAmbu = baselineAmbu;
    if (genderPreference !== undefined)
      patientData.genderPreference = genderPreference;
    if (isPatient !== undefined) patientData.isPatient = isPatient;
    if (patientRelation !== undefined)
      patientData.patientRelation = patientRelation;
    if (previouslyRegistered !== undefined)
      patientData.previouslyRegistered = previouslyRegistered;
    if (dashboardNotes !== undefined)
      patientData.dashboardNotes = dashboardNotes;
    // History fields (pmhx … prevMeds) are list rows, written after the patient below.

    // Handle specialty/specialties array: which names the patient may hold is decided by
    // lib/specialties/assign.ts, and written through it below.
    const held =
      specialty || specialties
        ? await checkPatientSpecialties(
            db,
            sentId,
            specialty ? [specialty] : specialtiesInput(specialties),
            session,
          )
        : null;
    if (held && !held.ok) {
      return NextResponse.json({ message: held.message, code: held.code }, { status: 400 });
    }

    // Handle coordinator assignment
    if (coordinatorId && UUID_REGEX.test(coordinatorId)) {
      patientData.coordinatorId = coordinatorId;
    }

    // Assign mission: respect client-provided missionId, fall back to active intake
    if (missionId) {
      patientData.missionId = missionId;
    } else {
      const activeMission = await getActiveIntakeMission();
      if (activeMission) {
        patientData.missionId = activeMission.id;
        if (!patientData.hospital && activeMission.defaultIntakeHospital) {
          patientData.hospital = activeMission.defaultIntakeHospital;
        }
      }
    }


    // Optional list items (the web forms) and old history text (older phone builds, the CSV
    // upload): checked before anything is written.
    let listItems: ListItemInput[] = [];
    if (payload.listItems !== undefined) {
      const parsed = validateCreateListItems({ items: payload.listItems });
      if (!parsed.ok) {
        return NextResponse.json(
          { message: "Invalid list items.", error: parsed.errors.join("; ") },
          { status: 400 },
        );
      }
      listItems = parsed.value.items;
    }
    const legacyFields = oldAppLegacyFields(pickLegacyFields(payload));
    const recorder = listItemUser(session);

    // The creator's create arriving again (a phone sends it again when the answer got lost):
    // the same answer as the first time, with nothing written, notified or added. Anything
    // else for an id that exists is a change, and changes go through the edit route.
    const answerForExisting = async (stored: StoredPatient) => {
      if (!(await isRepeatOfCreate(stored, patientData, held?.ok ? held.value : undefined))) {
        return patientExistsResponse();
      }
      return NextResponse.json(
        {
          message: "Patient created successfully!",
          patient: await patientRowWithSpecialties(db, stored),
          ...cleared.extra,
        },
        { status: 201 },
      );
    };
    if (existing) return answerForExisting(existing);

    // Create the patient. The history columns are never set from the request: rows are
    // created for new lines and the columns rewritten from the rows, in the same transaction.
    // An id taken while this request ran (two tries close together) writes nothing here.
    const newPatient = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(patients)
        .values(patientData)
        .onConflictDoNothing({ target: patients.id })
        .returning();
      if (!row) return null;
      if (held?.ok) await writePatientSpecialties(tx, row.id, held.value);
      if (listItems.length > 0) {
        await createListItems(tx, row.id, listItems, { source: "clinician", user: recorder });
      }
      if (hasLegacyText(legacyFields)) {
        await applyLegacyText(tx, row.id, legacyFields, { source: "legacy_app", user: recorder });
      }
      // A doctor who registers a patient may open the chart they just made: the chart rule
      // lets doctors in through the care team or a matching specialty, and a new patient often
      // has no specialty yet. Added in this transaction, so the creator's own second try that
      // arrives at the same moment already finds them on the team. A savepoint keeps a
      // failure here from undoing the create.
      if (isClinician(session.accountType) && !session.isAdmin) {
        try {
          await tx.transaction((sp) =>
            ensureCareTeamMembership({ patientId: row.id, userId: session.userId, role: "consulting", tx: sp }),
          );
        } catch (error) {
          console.error("[patient-create] could not add the creator to the care team", {
            patientId: row.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      if (listItems.length === 0 && !hasLegacyText(legacyFields)) return [row];
      return tx.select().from(patients).where(eq(patients.id, row.id)).limit(1);
    });

    if (!newPatient) {
      const taken = sentId ? await storedPatient(sentId) : null;
      if (!taken) throw new Error("patient insert wrote no row");
      return (await denyCreateOfExisting(session, taken)) ?? answerForExisting(taken);
    }


    // Notify triage users about new patient (fire-and-forget)
    const patientName =
      [firstName, lastName].filter(Boolean).join(" ") || "New patient";
    notificationService
      .sendToAccountType({
        type: "patient_update",
        category: "patient_action",
        message: `New patient created: ${patientName}`,
        accountType: TRIAGE,
        title: "New Patient",
        patientId: newPatient[0].id,
        redirectTo: noticeLink("patient.created", { patientId: newPatient[0].id }),
        authorizedOnly: false,
      })
      .catch((err) =>
        console.error("Failed to send new patient notification:", err),
      );

    return NextResponse.json(
      {
        message: "Patient created successfully!",
        patient: await patientRowWithSpecialties(db, newPatient[0]),
        ...cleared.extra,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("[Error] Failed to create patient:", error.code || "", error.constraint || "");
    return NextResponse.json(
      { message: "Failed to create patient." },
      { status: 500 },
    );
  }
}
