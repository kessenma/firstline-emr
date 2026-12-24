// app/api/admin/GET/two-factor-reset-requests/route.ts
//
// Two-factor resets waiting for a second administrator, or approved and the
// code not made yet (organization setting "two_admins"), for the list at the
// top of Password & 2FA Reset. Each says whether the administrator reading it
// may approve or make the code. Nothing secret is in the answer.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getTwoFactorResetPolicy, openRequests } from "@/lib/twoFactorResetPolicy";
import type { TwoFactorResetRequestList } from "@firstline/shared/2fa";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  try {
    const policy = await getTwoFactorResetPolicy();
    const list: TwoFactorResetRequestList = {
      policy,
      requests: policy === "two_admins" ? await openRequests(session.userId) : [],
    };
    return NextResponse.json(list);
  } catch (error) {
    console.error("Two-factor reset requests error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to read the requests" }, { status: 500 });
  }
}
