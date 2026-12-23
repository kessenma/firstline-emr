// apps/web/app/api/telegram-intake-form/[token]/route.ts

import { type NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { patients, patientListItems } from "@/db/schema";
import { isValidUuid } from "@/lib/validation";
import { intakeFormAlreadySent, intakeFormPatientView } from "@/lib/intakeFormView";
import { validateIntakeToken, getPatientById } from "@/lib/telegram-db-helpers";
import { createListItems } from "@/lib/clinical/listItems";
import { patientActor } from "@/lib/patient/chartChanges";
import { applyPatientDetails } from "@/lib/patient/patientDetails";
import { toPatientLanguage } from "@firstline/shared/org";
import { validateCreateListItems } from "@firstline/shared/clinical";
import { intakeListItems, readIntakeListAnswers } from "./intakeListItems";
import { readIntakeMeasures } from "./intakeMeasures";

/**
 * GET /api/telegram-intake-form/[token]
 *
 * Validates an intake token and returns what the form shows about its patient
 * (lib/intakeFormView.ts).
 *
 * @param token - Secure token string (64-char hex)
 * @returns The form's view of the patient and token submission status
 *
 * @example
 * curl "http://localhost:3000/api/telegram-intake-form/abc123..."
 *
 * Response:
 * {
 *   "patient": { ... },
 *   "tokenSubmitted": false
 * }
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;

  console.log(
    "[telegram-intake-form][GET] Received token:",
    token?.substring(0, 8) + "...",
  );

  if (!token) {
    return NextResponse.json(
      { error: "Missing token", invalidId: true },
      { status: 400 },
    );
  }

  try {
    // Validate the token
    console.log("[telegram-intake-form][GET] Validating token");
    const tokenData = await validateIntakeToken(token);

    if (!tokenData) {
      console.error("[telegram-intake-form][GET] Invalid or expired token");
      return NextResponse.json(
        { error: "Invalid or expired token", invalidId: true },
        { status: 400 },
      );
    }

    const { patientId, telegramChatId, submitted } = tokenData;

    console.log(
      "[telegram-intake-form][GET] Token valid - Patient ID:",
      patientId,
    );

    // Validate patient ID format
    if (!isValidUuid(patientId)) {
      console.error(
        "[telegram-intake-form][GET] Invalid patient ID format:",
        patientId,
      );
      return NextResponse.json(
        { error: "Invalid patient ID format", invalidId: true },
        { status: 400 },
      );
    }

    // Lookup patient by ID
    const patient = await getPatientById(patientId);

    if (!patient) {
      console.warn("[telegram-intake-form][GET] Patient not found:", patientId);
      return NextResponse.json(
        { error: "Patient not found", invalidId: true },
        { status: 404 },
      );
    }

    // Validate the telegramChatId matches the patient record
    if (patient.telegramChatId !== telegramChatId) {
      console.warn(
        `[telegram-intake-form][GET] Telegram Chat ID mismatch: Expected ${patient.telegramChatId} but got ${telegramChatId}`,
      );
      return NextResponse.json(
        { error: "Unauthorized", invalidId: true },
        { status: 401 },
      );
    }

    console.log("[telegram-intake-form][GET] Success - Returning patient data");

    // Only what the form shows, along with token submission status
    return NextResponse.json({
      patient: intakeFormPatientView(patient),
      tokenSubmitted: submitted,
    });
  } catch (error) {
    console.error("[telegram-intake-form][GET] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", invalidId: true },
      { status: 500 },
    );
  }
}

/**
 * POST /api/telegram-intake-form/[token]
 *
 * Submits patient intake form data and marks the token as used. A form is
 * sent once: a second send answers 409.
 *
 * @param token - Secure token string (64-char hex)
 * @body Patient form data (firstName, lastName, etc.)
 * @returns The form's view of the updated patient and token submission status
 *
 * @example
 * curl -X POST "http://localhost:3000/api/telegram-intake-form/abc123..." \
 *   -H "Content-Type: application/json" \
 *   -d '{"firstName":"John","lastName":"Doe","phoneNumber":"1234567890"}'
 *
 * Response:
 * {
 *   "patient": { ... },
 *   "tokenSubmitted": true
 * }
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;

  console.log(
    "[telegram-intake-form][POST] Received token:",
    token?.substring(0, 8) + "...",
  );

  if (!token) {
    return NextResponse.json(
      { error: "Missing token", invalidId: true },
      { status: 400 },
    );
  }

  try {
    // Validate the token
    console.log("[telegram-intake-form][POST] Validating token");
    const tokenData = await validateIntakeToken(token);

    if (!tokenData) {
      console.error("[telegram-intake-form][POST] Invalid or expired token");
      return NextResponse.json(
        { error: "Invalid or expired token", invalidId: true },
        { status: 400 },
      );
    }

    const { patientId, telegramChatId, tokenId } = tokenData;

    console.log(
      "[telegram-intake-form][POST] Token valid - Patient ID:",
      patientId,
    );

    // Validate patient ID format
    if (!isValidUuid(patientId)) {
      console.error(
        "[telegram-intake-form][POST] Invalid patient ID format:",
        patientId,
      );
      return NextResponse.json(
        { error: "Invalid patient ID format", invalidId: true },
        { status: 400 },
      );
    }

    // Find patient
    const patient = await getPatientById(patientId);

    if (!patient) {
      console.warn(
        "[telegram-intake-form][POST] Patient not found:",
        patientId,
      );
      return NextResponse.json(
        { error: "Patient not found", invalidId: true },
        { status: 404 },
      );
    }

    // Validate the telegramChatId matches the patient record
    if (patient.telegramChatId !== telegramChatId) {
      console.warn(
        `[telegram-intake-form][POST] Telegram Chat ID mismatch: Expected ${patient.telegramChatId} but got ${telegramChatId}`,
      );
      return NextResponse.json(
        { error: "Unauthorized", invalidId: true },
        { status: 401 },
      );
    }

    // A form is sent once: the page shows its "already sent" screen from
    // then on, and saving follows the same rule.
    if (
      intakeFormAlreadySent({
        tokenSubmitted: tokenData.submitted,
        hasSubmittedInfo: patient.hasSubmittedInfo,
      })
    ) {
      return NextResponse.json(
        {
          error: "Form already sent",
          message: "This form has already been sent.",
          tokenSubmitted: true,
        },
        { status: 409 },
      );
    }

    // Get form data from request body
    const formData = await request.json();
    console.log("[telegram-intake-form][POST] Received form data");

    // The patient must have agreed to the organization's patient agreement in
    // the confirmation drawer. Checked before anything is saved.
    const consent = parseConsent(formData?.consent);
    if (!consent) {
      return NextResponse.json(
        { error: "Missing agreement", message: "Please agree to the registration terms." },
        { status: 400 },
      );
    }
    const { checkPatientConsent, recordPatientConsent } = await import("@/lib/org/legal");
    const consentProblem = await checkPatientConsent(consent);
    if (consentProblem) {
      return NextResponse.json(
        { error: "Invalid agreement", message: consentProblem },
        { status: 400 },
      );
    }

    // Height and weight as typed, with the unit the patient picked (Q74).
    const measures = readIntakeMeasures(formData);
    if (!measures.ok) {
      return NextResponse.json(
        { error: "Invalid height or weight", message: measures.error },
        { status: 400 },
      );
    }

    // Import here to avoid circular dependencies
    const { markTokenAsSubmitted } = await import("@/lib/telegram-db-helpers");
    const { getActiveIntakeMission } = await import(
      "@/lib/missions/getActiveIntakeMission"
    );

    // Auto-tag with active intake mission + optional default hospital
    const activeMission = await getActiveIntakeMission();
    const missionTag = activeMission
      ? {
          missionId: activeMission.id,
          ...(activeMission.defaultIntakeHospital
            ? { hospital: activeMission.defaultIntakeHospital }
            : {}),
        }
      : {};

    // Update the patient and add their allergies and medicines as list rows
    // (source = patient) in one transaction. Only the fields the intake form
    // collects are accepted: this endpoint is public (token-protected), so
    // spreading the raw body would let a submission overwrite any patient column.
    // The old allergies / current_meds columns are never written here: the list
    // service refreshes them as summaries of the rows.
    const listAnswers = readIntakeListAnswers(formData);
    // The patient wrote these through the web intake form: the change record names them
    // (lib/patient/chartChanges.ts), as it will for the portal.
    const actor = patientActor("web");
    const updatedPatient = await db.transaction(async (tx) => {
      const [updated] = await applyPatientDetails(
        tx,
        patientId,
        {
          ...pickIntakeFields(formData),
          ...measures.value,
          ...missionTag,
          hasSubmittedInfo: true,
          updatedAt: new Date(),
        },
        actor,
      );
      if (!updated) return null;

      const existing = await tx
        .select({
          kind: patientListItems.kind,
          text: patientListItems.text,
          status: patientListItems.status,
          code: patientListItems.code,
          codeSystem: patientListItems.codeSystem,
        })
        .from(patientListItems)
        .where(
          and(
            eq(patientListItems.patientId, patientId),
            inArray(patientListItems.kind, ["allergy", "medication"]),
          ),
        );
      const items = intakeListItems(listAnswers, existing);
      if (items.length > 0) {
        const checked = validateCreateListItems({ items });
        if (!checked.ok) throw new Error(`intake list items: ${checked.errors.join("; ")}`);
        await createListItems(tx, patientId, checked.value.items, { source: "patient", user: null, actor });
      }

      const [fresh] = await tx.select().from(patients).where(eq(patients.id, patientId));
      return fresh ?? null;
    });

    if (!updatedPatient) {
      console.error("[telegram-intake-form][POST] Failed to update patient");
      return NextResponse.json(
        { error: "Failed to update patient" },
        { status: 500 },
      );
    }

    console.log("[telegram-intake-form][POST] Patient updated successfully");

    // Record what the patient agreed to. The registration itself is saved, so
    // a failure here is logged rather than shown to the patient.
    try {
      await recordPatientConsent(patientId, consent, tokenId);
    } catch (consentError) {
      console.error(
        "[telegram-intake-form][POST] Error recording patient consent:",
        consentError,
      );
    }

    // Mark the token as submitted
    await markTokenAsSubmitted(token);
    console.log(`[telegram-intake-form][POST] Token marked as submitted`);

    // Send thank you message to patient via Telegram
    try {
      const { sendPatientRegistrationMessage } = await import(
        "@/utils/telegram/signupConfirmation"
      );
      const { registrationConfirmation } = await import(
        "@/utils/telegram/postRegistrationConfirmation"
      );

      // Get the language from the updated patient data
      const patientLanguage = updatedPatient.language || formData.preferredLanguage || "english";
      const { getOrgDisplayName } = await import("@/lib/org/profile");
      // A patient whose mission uses the patient portal also gets the privacy statement and the
      // portal's buttons (patient portal, Phase 6); everyone else today's message.
      const { portalAccessFor } = await import("@/lib/portal/session/access");
      const access = await portalAccessFor(patientId).catch(() => null);
      const portal = access?.allowed ? (access.channel === "portal" ? "portal" : "chooser") : null;
      const thankYou = registrationConfirmation(patientLanguage, await getOrgDisplayName(), portal);

      await sendPatientRegistrationMessage(telegramChatId, thankYou.text, thankYou.replyMarkup);
      console.log(
        `[telegram-intake-form][POST] Sent registration confirmation to chat ${telegramChatId} in ${patientLanguage}`,
      );
    } catch (telegramError) {
      // Log the error but don't fail the request
      console.error(
        "[telegram-intake-form][POST] Error sending Telegram confirmation:",
        telegramError,
      );
    }

    // Create triage notification using the specialized function
    try {
      const { createTriageNotification } = await import(
        "@/utils/notifications/triageNotification"
      );

      const patientName =
        `${updatedPatient.firstName || ""} ${updatedPatient.lastName || ""}`.trim() ||
        "New patient";

      // Create a triage notification for this patient registration
      const { notification, userNotifications, emailsSent } =
        await createTriageNotification({
          message: `New patient registration: ${patientName} via Telegram`,
          patientId,
          patientName,
          eventType: "registration",
          redirectTo: `/patient/${patientId}`,
        });

      console.log(
        `[telegram-intake-form][POST] Created triage notification for ${userNotifications.length} staff members (${emailsSent} emails)`,
      );
    } catch (notificationError) {
      // Log the error but don't fail the request
      console.error(
        "[telegram-intake-form][POST] Error creating triage notifications:",
        notificationError,
      );
    }

    console.log(
      "[telegram-intake-form][POST] Success - Returning updated patient",
    );

    return NextResponse.json({
      patient: intakeFormPatientView(updatedPatient),
      tokenSubmitted: true,
    });
  } catch (error) {
    console.error("[telegram-intake-form][POST] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", invalidId: true },
      { status: 500 },
    );
  }
}

/** The agreement the patient accepted, as sent by the confirmation drawer. */
function parseConsent(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const versionId =
    typeof c.versionId === "string" && isValidUuid(c.versionId) ? c.versionId : null;
  if (c.versionId != null && versionId === null) return null;
  if (!Array.isArray(c.checked)) return null;
  const checked = c.checked
    .filter((k): k is string => typeof k === "string" && /^[a-z0-9_]{1,40}$/.test(k))
    .slice(0, 20);
  return { versionId, language: toPatientLanguage(c.language), checked };
}

/**
 * Patient-row fields a patient may set through the Telegram intake form.
 * The form sends `preferredLanguage`; the patients table stores it as `language`.
 * Allergies and medicines are list rows (see intakeListItems.ts), not columns.
 */
function pickIntakeFields(formData: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  // Empty strings are skipped: some clients send "" for fields their form
  // doesn't show, which must not wipe a value staff or an earlier form set.
  const text = (key: string, column = key) => {
    const value = formData?.[key];
    if (typeof value === "string" && value.trim() !== "") {
      out[column] = value.trim();
    }
  };

  text("firstName");
  text("lastName");
  text("dob");
  text("city");
  text("country");
  text("genderPreference");
  text("chiefComplaint");
  text("patientRelation");
  text("preferredLanguage", "language");

  // The patients table stores dob as a timestamp.
  if (typeof out.dob === "string") {
    const dob = new Date(out.dob);
    if (Number.isNaN(dob.getTime())) delete out.dob;
    else out.dob = dob;
  }

  const phone = formData?.phone as
    | { countryCode?: unknown; phoneNumber?: unknown }
    | undefined;
  if (
    phone &&
    typeof phone.countryCode === "string" &&
    typeof phone.phoneNumber === "string" &&
    phone.phoneNumber.trim() !== ""
  ) {
    out.phone = {
      countryCode: phone.countryCode.trim(),
      phoneNumber: phone.phoneNumber.trim(),
    };
  }

  if (typeof formData?.isPatient === "boolean") {
    out.isPatient = formData.isPatient;
  }

  return out;
}

export const dynamic = "force-dynamic";
