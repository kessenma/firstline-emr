// app/api/patient/[id]/access-record/route.ts
//
// POST /api/patient/{id}/access-record: the phone records that its chart screen opened this
// patient's chart (the phone reads charts from its own database, so the server sees no GET).
// Sent at once when online, or later from the phone's queue with the time the chart was opened.
//
// Body: { action: "open", occurredAt?: ISO time, clientEventId?: string }. Only opens come from
// clients; exports, 24-hour looks and deletes are recorded by their own routes. Recorded
// whether or not the chart rule lets this person open the chart now (an open is a fact either
// way). A resend with the same clientEventId is recorded once.

export const dynamic = "force-dynamic";

import { type NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { recordChartAccess, requestSource } from "@/lib/patient/chartAccessRecord";
import { clientOccurredAt } from "@firstline/shared/care-team";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_ID = /^[A-Za-z0-9_-]{8,64}$/;

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: patientId } = await props.params;
  if (!UUID.test(patientId)) {
    return NextResponse.json({ error: "Invalid patient ID format" }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    occurredAt?: unknown;
    clientEventId?: unknown;
  } | null;
  if (!body || body.action !== "open") {
    return NextResponse.json({ error: "Only chart opens are recorded here" }, { status: 400 });
  }
  const clientEventId =
    typeof body.clientEventId === "string" && EVENT_ID.test(body.clientEventId)
      ? body.clientEventId
      : null;

  const [patient] = await db
    .select({ id: patients.id })
    .from(patients)
    // On a demo, a visitor's own copies only (lib/demo/spaceFilter.ts).
    .where(and(eq(patients.id, patientId), demoSpaceFilter(patients.demoSpace, session)))
    .limit(1);
  if (!patient) return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });

  const outcome = await recordChartAccess({
    userId: session.userId,
    patientId,
    action: "open",
    source: requestSource(request),
    occurredAt: clientOccurredAt(body.occurredAt, new Date()),
    clientEventId,
  });
  if (outcome === "failed") {
    // The phone keeps the open queued and sends it again later.
    return NextResponse.json({ error: "Could not record the open, try again later" }, { status: 503 });
  }
  return NextResponse.json({ recorded: outcome === "recorded" }, { status: 201 });
}
