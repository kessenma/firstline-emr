// app/api/admin/GET/two-factor/route.ts
//
// An account's second sign-in step as an administrator sees it, for the
// password and sign-in reset section: whether it has an authenticator app,
// passkeys, Telegram sign-in approval, backup codes left, and a temporary
// code waiting, and its wrong sign-in tries (lib/signInLimits.ts). Nothing
// secret is in the answer. Also the organization's
// setting for who may reset it, and under "two_admins" the person's request.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { loadAdminResetFacts } from "@/lib/recoveryCodes";
import { getTwoFactorResetPolicy, latestRequestView } from "@/lib/twoFactorResetPolicy";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import { signInLimitOf } from "@/lib/signInLimits";
import type { AdminTwoFactorPolicySummary, AdminTwoFactorSummary } from "@firstline/shared/2fa";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  const userId = new URL(request.url).searchParams.get("userId") ?? "";
  if (!UUID.test(userId)) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const facts = await loadAdminResetFacts(userId);
    const policy = await getTwoFactorResetPolicy();
    const summary: AdminTwoFactorSummary & AdminTwoFactorPolicySummary = {
      ...facts,
      telegramSignIn: await telegramSignInAvailable(userId),
      isSelf: session.userId === userId,
      // Wrong tries in a row and any wait or lock (lib/signInLimits.ts).
      signInLimit: await signInLimitOf(userId),
      // Who may reset it (organization setting) and a request waiting for a
      // second administrator, if any.
      policy,
      request: policy === "two_admins" ? await latestRequestView(userId, session.userId) : null,
    };
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Two-factor summary error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to read two-factor sign-in" }, { status: 500 });
  }
}
