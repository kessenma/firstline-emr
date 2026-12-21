// apps/web/app/api/auth/2fa/status/route.ts
// Which second sign-in steps the signed-in account has (profile screens on web
// and phone). Answers only for the account of the session (web cookie or
// Bearer token); an `email` parameter from older clients is ignored. Sign-in
// itself learns the methods from the password step (lib/signInSecondStep.ts).
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { loadSecondStepFacts } from "@/lib/signInSecondStep";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  }

  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { twoFactorStatus: true, twoFactorGraceDeadline: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Sign in first" }, { status: 401 });
    }

    const facts = await loadSecondStepFacts(session.userId);
    return NextResponse.json({
      hasPasskey: facts.hasPasskey,
      hasTotp: facts.hasTotp,
      twoFactorStatus: user.twoFactorStatus || null,
      graceDeadline: user.twoFactorGraceDeadline?.toISOString() || null,
    });
  } catch (error) {
    console.error("2FA status error:", error);
    return NextResponse.json(
      { error: "Failed to get 2FA status" },
      { status: 500 },
    );
  }
}
