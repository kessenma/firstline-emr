// app/api/admin/POST/two-factor-reset-requests/route.ts
//
// Under the organization setting "two_admins", an administrator who confirmed
// who the person is asks for their two-factor reset; every other
// administrator is told (in the app, and in the staff bot when linked) and one
// of them approves or declines (./decide). See lib/twoFactorResetPolicy.ts.
// Body `{ userId, identityConfirmed: true }`.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { askForReset } from "@/lib/twoFactorResetPolicy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as
    | { userId?: unknown; identityConfirmed?: unknown }
    | null;
  const userId = body?.userId;
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }
  if (body?.identityConfirmed !== true) {
    return NextResponse.json(
      { error: "Confirm who this person is before asking." },
      { status: 400 },
    );
  }

  try {
    const result = await askForReset({ adminId: session.userId, userId });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.value);
  } catch (error) {
    console.error("Two-factor reset request error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to ask for the reset" }, { status: 500 });
  }
}
