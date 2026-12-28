// app/api/patient/[id]/medications/rx-order/route.ts

export const dynamic = "force-dynamic";

import { v4 as uuidv4 } from "uuid";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import QRCode from "qrcode";
import sharp from "sharp";
import { db } from "@/db";
import { patients, rxOrders } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  canPrescribe,
  isPrescriptionExpired,
  PRESCRIBING_REFUSED_MESSAGE,
  readValidTill,
  VALID_TILL_PAST_MESSAGE,
  VALID_TILL_REQUIRED_MESSAGE,
  type CreateRxOrderResponse,
} from "@firstline/shared/medications";
import { prescriberFor } from "@/lib/rx/prescriber";
import { storableRxLines, writeRxItems } from "@/lib/rx/items";
import { findLinkableEncounter } from "@/lib/visits/service";

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An optional visit link from a request body: undefined (not sent), null (none), or the id of
 * one of this patient's visits that isn't removed. Anything else is an error message.
 */
async function readEncounterLink(
  patientId: string,
  value: unknown,
): Promise<
  { ok: true; value: string | null | undefined } | { ok: false; error: string }
> {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value !== "string" || !UUID_REGEX.test(value)) {
    return { ok: false, error: "encounterId must be a uuid" };
  }
  const encounter = await findLinkableEncounter(db, patientId, value);
  if (!encounter) {
    return { ok: false, error: "encounterId names no visit of this patient" };
  }
  return { ok: true, value: encounter.id };
}

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    // Support both NextAuth sessions (web) and JWT tokens (mobile)
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = await props.params;
    const patientId = params.id;

    if (!UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Invalid patient ID format" },
        { status: 400 },
      );
    }

    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;

    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    // Select every column: `patientRxUrl` and `pharmacyQrCode` are what the
    // share drawer sends to the patient, so a projection that drops them
    // produces a prescription with no link.
    const patientRxOrders = await db
      .select()
      .from(rxOrders)
      .where(eq(rxOrders.patientId, patientId))
      .orderBy(desc(rxOrders.prescribedDate));

    return NextResponse.json({ rxOrders: patientRxOrders });
  } catch (error) {
    console.error("[Error] Failed to fetch RX orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch RX orders" },
      { status: 500 },
    );
  }
}

export async function POST(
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

    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;

    // Doctors write prescriptions (canPrescribe); the prescriber is the
    // signed-in person, whatever the body says (lib/rx/prescriber.ts).
    if (!canPrescribe(session)) {
      return NextResponse.json(
        { error: PRESCRIBING_REFUSED_MESSAGE, reason: "not-allowed" },
        { status: 403 },
      );
    }

    const requestData = await request.json();
    const {
      doctorSpecialty,
      validTill,
      city,
      prescriptions,
      encounterId: rawEncounterId,
    } = requestData;

    // Empty lines are dropped, as they get no item row (lib/rx/items.ts): a prescription
    // needs at least one line with something in it.
    const lines = storableRxLines<any>(prescriptions);

    // Validate required fields
    if (!doctorSpecialty || lines.length === 0) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    // A prescription without a valid-till date used to get the moment of writing as its
    // valid-till, out of date as soon as it was saved (Q17). Both forms always send one.
    const validTillDate = readValidTill(validTill);
    if (!validTillDate) {
      return NextResponse.json(
        { error: VALID_TILL_REQUIRED_MESSAGE, reason: "valid-till-required" },
        { status: 400 },
      );
    }
    // A date already over is refused too (PR-Q3), by the pharmacy's own rule: the named day
    // counts in full, so today, sent as the prescriber's local midnight, is accepted in every
    // time zone.
    if (isPrescriptionExpired({ validTill: validTillDate }, new Date())) {
      return NextResponse.json(
        { error: VALID_TILL_PAST_MESSAGE, reason: "valid-till-past" },
        { status: 400 },
      );
    }

    // Verify patient exists
    const patient = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json(
        { error: "Failed to update patient record" },
        { status: 500 },
      );
    }

    const encounterLink = await readEncounterLink(patientId, rawEncounterId);
    if (!encounterLink.ok) {
      return NextResponse.json({ error: encounterLink.error }, { status: 400 });
    }

    // Generate URLs. An unset base URL used to interpolate as the literal
    // string "undefined/rx-order/patient/...", which is truthy and was handed
    // to patients as a dead link — refuse to create the order instead.
    const baseUrl = (
      process.env.NODE_ENV === "production"
        ? process.env.NEXT_PUBLIC_API_URL
        : process.env.NEXTAUTH_URL || "http://localhost:3000"
    )?.replace(/\/+$/, "");

    if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
      console.error(
        "[Error] Cannot generate prescription URLs: base URL is not configured.",
        {
          nodeEnv: process.env.NODE_ENV,
          hasApiUrl: !!process.env.NEXT_PUBLIC_API_URL,
          hasNextAuthUrl: !!process.env.NEXTAUTH_URL,
        },
      );
      return NextResponse.json(
        {
          error:
            "Server is missing its public URL configuration, so the prescription link cannot be generated.",
        },
        { status: 500 },
      );
    }

    const uniqueId = uuidv4();
    const patientRxUrl = `${baseUrl}/rx-order/patient/${uniqueId}`;
    const pharmacyQrUrl = `${baseUrl}/rx-order/pharmacy/${uniqueId}`;


    // Create prescriptions array with proper structure
    const formattedPrescriptions = lines.map((p: any) => ({
      diagnosis: p.diagnosis,
      medication: p.medication,
      dosage: p.dosage,
      frequency: p.frequency,
    }));

    // Generate QR code as a data URL
    const qrCodeDataURL = await QRCode.toDataURL(pharmacyQrUrl, {
      errorCorrectionLevel: "L",
    });

    // Extract the base64 part from the data URL
    const base64Data = qrCodeDataURL.split(",")[1];

    // Convert base64 to a buffer
    const qrCodeBuffer = Buffer.from(base64Data, "base64");

    // Compress the QR code using sharp
    const compressedQrCodeBuffer = await sharp(qrCodeBuffer)
      .png({ quality: 70 }) // Compress PNG with quality setting
      .resize(256, 256) // Resize to 256x256
      .toBuffer();

    // Convert buffer to base64 for storage
    const compressedQrCodeBase64 = `data:image/png;base64,${compressedQrCodeBuffer.toString("base64")}`;


    const prescriber = await prescriberFor(session);

    // Create new RX order in database, with one item row per drug in the same transaction
    const newRxOrder = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(rxOrders)
        .values({
          rxOrderId: uniqueId,
          patientId: patientId,
          doctorSpecialty: doctorSpecialty,
          prescribingDr: prescriber.prescribingDr,
          drEmail: prescriber.drEmail,
          drId: prescriber.drId,
          prescribedDate: new Date(),
          validTill: validTillDate,
          city: city,
          prescriptions: formattedPrescriptions,
          patientRxUrl: patientRxUrl,
          pharmacyQrCode: compressedQrCodeBase64,
          pharmacyQrUrl: pharmacyQrUrl,
          rxDispenserName: null,
          rxDispenserContact: null,
          rxStatus: null,
          submitted: false,
          partialRxNotes: null,
          encounterId: encounterLink.value ?? null,
          createdAt: new Date(),
        })
        .returning();
      await writeRxItems(tx, inserted[0]);
      return inserted;
    });


    // Return the persisted row, not just its id. The client puts this straight
    // into its list and shares it, so it needs the generated link and QR code.
    return NextResponse.json(
      {
        message: "RX order added successfully.",
        rxOrder: newRxOrder[0],
      } satisfies CreateRxOrderResponse,
      { status: 201 },
    );
  } catch (error) {
    console.error("[Error] Failed to add RX order:", error);
    return NextResponse.json(
      { error: "Failed to add RX order" },
      { status: 500 },
    );
  }
}
