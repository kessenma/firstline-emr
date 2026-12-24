// app/api/admin/POST/two-factor-reset-requests/code/route.ts
//
// After a second administrator approved a two-factor reset, the administrator
// who asked (or the one who approved) makes the temporary code to give the
// person. Works once, while the reset's code is still waiting (24 hours from
// approval); the code is shown only in this answer. Body `{ requestId }`.
// See lib/twoFactorResetPolicy.ts.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { makeResetCode } from "@/lib/twoFactorResetPolicy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { requestId?: unknown } | null;
  const requestId = body?.requestId;
  if (typeof requestId !== "string" || !UUID.test(requestId)) {
    return NextResponse.json({ error: "Request ID is required" }, { status: 400 });
  }

  try {
    const result = await makeResetCode({ adminId: session.userId, requestId });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.value);
  } catch (error) {
    console.error("Two-factor reset code error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to make the code" }, { status: 500 });
  }
}
