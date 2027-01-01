export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { patients, patientDrafts } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { draftTextToListItems, validateCreateListItems } from "@firstline/shared/clinical";
import { pickLegacyFields, type LegacyFields } from "@/lib/clinical/bridge";
import { createListItems } from "@/lib/clinical/listItems";
import { listItemUser } from "@/lib/clinical/access";
import { checkCreateGender, requiresGender } from "@/lib/patient/createGender";
import { enumValueProblem } from "@/lib/enumField";
import { guardClearedMove } from "@/lib/anesthesia/clearance";
import { statusForCreate } from "@/lib/patient/statusSet";
import { patientRowWithSpecialties } from "@/lib/specialties/read";
import { checkPatientSpecialties, writePatientSpecialties } from "@/lib/specialties/assign";
import { denyCreateOfExisting, patientExistsResponse, storedPatient } from "@/lib/patient/createExisting";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Publish a draft — moves it from patient_drafts to patients table
export async function POST(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json();
    const { draftId, ...overrideFields } = payload;

    if (!draftId || !UUID_REGEX.test(draftId)) {
      return NextResponse.json(
        { error: "Valid draft ID is required" },
        { status: 400 },
      );
    }

    // 1. Fetch the draft (must be owned by current user)
    const draftRows = await db
      .select()
      .from(patientDrafts)
      .where(
        and(
          eq(patientDrafts.id, draftId),
          eq(patientDrafts.createdById, session.userId),
        ),
      )
      .limit(1);

    if (draftRows.length === 0) {
      return NextResponse.json(
        { error: "Draft not found or not owned by you" },
        { status: 404 },
      );
    }

    const draft = draftRows[0];

    // A draft becomes a new patient under the draft's id. Where that id is already a
    // patient's, publishing changes nothing: it is refused the way the edit route refuses,
    // or as a patient that exists (lib/patient/createExisting.ts). The draft stays.
    const existing = await storedPatient(draft.id);
    if (existing) {
      return (await denyCreateOfExisting(session, existing)) ?? patientExistsResponse();
    }

    // 2. Build patient data from draft + any override fields
    const patientData: Record<string, any> = {
      id: draft.id, // keep same UUID for continuity
      firstName: overrideFields.firstName ?? draft.firstName,
      lastName: overrideFields.lastName ?? draft.lastName,
      phone: overrideFields.phone ?? draft.phone,
      email: overrideFields.email ?? draft.email,
      dob: overrideFields.dob
        ? new Date(overrideFields.dob)
        : draft.dob,
      country: overrideFields.country ?? draft.country,
      city: overrideFields.city ?? draft.city,
      language: overrideFields.language ?? draft.language,
      chiefComplaint: overrideFields.chiefComplaint ?? draft.chiefComplaint,
      hospital: overrideFields.hospital ?? draft.hospital,
      missionId: overrideFields.missionId ?? draft.missionId,
      createdById: session.userId,
      status: overrideFields.status || "Pre-Op / Not Cleared", // set from the status set below
      priority: overrideFields.priority || "Not Selected",
      createdAt: draft.createdAt, // preserve original creation time
      updatedAt: new Date(),
    };

    // Handle gender — draft stores as varchar, patients uses enum. Required when the web form
    // asks for it (Q90); a draft's leftover text that isn't a gender value is refused.
    const genderCheck = checkCreateGender(overrideFields.gender ?? draft.gender, requiresGender(payload));
    if (!genderCheck.ok) {
      return NextResponse.json({ error: genderCheck.error, field: "gender" }, { status: 400 });
    }
    if (genderCheck.gender) patientData.gender = genderCheck.gender;

    // status and priority go into enum columns: a value outside the database's list is a 400
    // that names the field (lib/enumField.ts), not a 500. Empty takes the default, as before.
    for (const field of ["status", "priority"] as const) {
      if (!overrideFields[field]) continue;
      const problem = enumValueProblem(field, overrideFields[field], patients[field]);
      if (problem) return NextResponse.json({ error: problem, field }, { status: 400 });
    }

    // The status follows the organization's status set (lib/patient/statusSet.ts, org-modules
    // D5): a missing status or the surgical default becomes the set's first value ("New" in a
    // telehealth organization); a value of the other set is refused.
    const createStatus = await statusForCreate(overrideFields.status, session);
    if (!createStatus.ok) {
      return NextResponse.json({ error: createStatus.error, field: "status" }, { status: 400 });
    }
    patientData.status = createStatus.status;

    // A new patient has no clearance yet: where the organization asks for the anesthesia
    // assessment first (plan D16), it starts as not cleared. Nothing changes by default.
    const cleared = await guardClearedMove(request, null, null, patientData, "Pre-Op / Not Cleared");
    if (cleared.response) return cleared.response;

    // Handle specialty/specialties. A draft's names are unchecked until now: which of them
    // the patient may hold is decided by lib/specialties/assign.ts, and written through it.
    const sentSpecialties = overrideFields.specialty
      ? [overrideFields.specialty]
      : overrideFields.specialties || draft.specialties;
    const held = sentSpecialties ? await checkPatientSpecialties(db, draft.id, sentSpecialties, session) : null;
    if (held && !held.ok) {
      return NextResponse.json({ error: held.message, code: held.code }, { status: 400 });
    }

    // 3. Insert into patients table (use same UUID). The draft's list text becomes list rows
    //    and the old columns are rewritten from them, in the same transaction; deleting the
    //    draft is part of it too, so a failed publish leaves the draft in place.
    const override = pickLegacyFields(overrideFields);
    const legacyFields: LegacyFields = {
      ...override,
      allergies: override.allergies ?? draft.allergies,
      current_meds: override.current_meds ?? draft.currentMeds,
      pmhx: override.pmhx ?? draft.pmhx,
      pshx: override.pshx ?? draft.pshx,
      famhx: override.famhx ?? draft.famhx,
    };

    // The same conversion the phone's local publish and the web's direct create use
    // (@firstline/shared/clinical formLists.ts): one row per line, a surgery line's date tag
    // and a family line's relation tag onto the row (Q68), "No allergies" as its own row.
    const items = draftTextToListItems(legacyFields);
    if (items.length > 0) {
      const checked = validateCreateListItems({ items });
      if (!checked.ok) {
        return NextResponse.json(
          { error: `The lists can't be saved: ${checked.errors.join("; ")}` },
          { status: 400 },
        );
      }
    }

    // An id taken while this request ran writes nothing here, and the draft stays.
    const newPatient = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(patients)
        .values(patientData)
        .onConflictDoNothing({ target: patients.id })
        .returning();
      if (!row) return null;
      if (held?.ok) await writePatientSpecialties(tx, row.id, held.value);

      let result = row;
      if (items.length > 0) {
        await createListItems(tx, row.id, items, {
          source: "clinician",
          user: listItemUser(session),
        });
        [result] = await tx.select().from(patients).where(eq(patients.id, row.id)).limit(1);
      }

      // 4. Delete the draft
      await tx.delete(patientDrafts).where(eq(patientDrafts.id, draftId));
      return [result];
    });

    if (!newPatient) {
      const taken = await storedPatient(draft.id);
      return (taken && (await denyCreateOfExisting(session, taken))) ?? patientExistsResponse();
    }

    return NextResponse.json(
      { data: await patientRowWithSpecialties(db, newPatient[0]), ...cleared.extra },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("[Error] Failed to publish draft:", error.message);
    return NextResponse.json(
      { error: `Failed to publish draft: ${error.message}` },
      { status: 500 },
    );
  }
}
