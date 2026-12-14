// app/api/patient/[id]/export/route.ts

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import {
  patients,
  medOrders,
  rxOrders,
  telegramThreads,
  notes,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { buildExportPayload } from "@/lib/export/chartPdf";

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
    const modeParam = request.nextUrl.searchParams.get("mode");
    const mode = modeParam === "anon" ? "anon" : "full";

    // Validate UUID format
    if (!UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Invalid patient ID format" },
        { status: 400 },
      );
    }

    // Fetch patient
    const patientDoc = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patientDoc || patientDoc.length === 0) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    const patient = patientDoc[0];

    // Fetch Med Orders
    const patientMedOrders = await db
      .select()
      .from(medOrders)
      .where(eq(medOrders.patientId, patientId));

    // Fetch RX Orders
    const patientRxOrders = await db
      .select()
      .from(rxOrders)
      .where(eq(rxOrders.patientId, patientId));

    // Fetch Notes
    const patientNotes = await db
      .select()
      .from(notes)
      .where(eq(notes.patientId, patientId));

    // Fetch Telegram thread
    let telegramThread: any | null = null;

    // Try to find by chatId first
    if (patient.telegramChatId) {
      const threadByChatId = await db
        .select()
        .from(telegramThreads)
        .where(eq(telegramThreads.chatId, patient.telegramChatId))
        .limit(1);

      if (threadByChatId && threadByChatId.length > 0) {
        telegramThread = threadByChatId[0];
      }
    }

    // If not found by chatId, try by patientId
    if (!telegramThread) {
      const threadByPatientId = await db
        .select()
        .from(telegramThreads)
        .where(eq(telegramThreads.patientId, patientId))
        .limit(1);

      if (threadByPatientId && threadByPatientId.length > 0) {
        telegramThread = threadByPatientId[0];
      }
    }

    // Anonymous leaves out names, contact details, staff and message text
    // (lib/export/chartPdf.ts).
    const payload = buildExportPayload(
      {
        patient,
        medOrders: patientMedOrders,
        rxOrders: patientRxOrders,
        notes: patientNotes,
        telegramThread,
      },
      mode,
    );

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    console.error("[Error] Failed to export patient data:", error);
    return NextResponse.json(
      { error: "Failed to export patient data" },
      { status: 500 },
    );
  }
}
