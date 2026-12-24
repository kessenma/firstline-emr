// app/api/admin/POST/two-factor-reset-requests/decide/route.ts
//
// A second administrator approves or declines a two-factor reset another
// administrator asked for (organization setting "two_admins"). Neither the
// administrator who asked nor the person can decide. On approval the reset
// happens at once; the code is made afterwards (../code). Body
// `{ requestId, decision: "approve" | "decline" }`. See
// lib/twoFactorResetPolicy.ts.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { decideRequest } from "@/lib/twoFactorResetPolicy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | { requestId?: unknown; decision?: unknown }
    | null;
  const requestId = body?.requestId;
  if (typeof requestId !== "string" || !UUID.test(requestId)) {
    return NextResponse.json({ error: "Request ID is required" }, { status: 400 });
  }
  if (body?.decision !== "approve" && body?.decision !== "decline") {
    return NextResponse.json({ error: "Choose approve or decline." }, { status: 400 });
  }

  try {
    const result = await decideRequest({
      adminId: session.userId,
      requestId,
      approve: body.decision === "approve",
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ request: result.value });
  } catch (error) {
    console.error("Two-factor reset decision error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to answer the request" }, { status: 500 });
  }
}
