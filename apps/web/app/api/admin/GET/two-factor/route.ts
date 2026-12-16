// app/api/admin/GET/two-factor/route.ts
//
// An account's second sign-in step as an administrator sees it, for the
// password and sign-in reset section: whether it has an authenticator app,
// passkeys, Telegram sign-in approval, backup codes left, and a temporary
// code waiting. Nothing secret is in the answer.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { loadAdminResetFacts } from "@/lib/recoveryCodes";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import type { AdminTwoFactorSummary } from "@firstline/shared/2fa";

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
    const summary: AdminTwoFactorSummary = {
      ...facts,
      telegramSignIn: await telegramSignInAvailable(userId),
      isSelf: session.userId === userId,
    };
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Two-factor summary error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to read two-factor sign-in" }, { status: 500 });
  }
}
