// apps/web/app/api/auth/2fa/recovery/route.ts
// Second sign-in step with a recovery code (a backup code, or an
// administrator's temporary code) after the password, for web and admin
// sign-in. Answers a 5-minute second-step token that finishes sign-in like a
// passkey token (lib/secondStepToken.ts). Phone sign-in sends the code to
// /api/auth/mobile-login/verify-2fa instead.
import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { redeemRecoveryCode } from "@/lib/recoveryCodes";
import {
  noteSignIn,
  signInAddress,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";
import type { RecoveryCodeVerifyResponse } from "@firstline/shared/2fa";

const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

const RECOVERY_CODE_REFUSED =
  "That code didn't work. Check it, or ask an administrator for a new one.";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      loginToken?: unknown;
      code?: unknown;
    } | null;
    const email = typeof body?.email === "string" ? body.email : "";
    const loginToken = typeof body?.loginToken === "string" ? body.loginToken : "";
    const code = typeof body?.code === "string" ? body.code : "";

    if (!email || !loginToken || !code) {
      return NextResponse.json(
        { error: "Email, code, and loginToken are required" },
        { status: 400 },
      );
    }

    // The password was right in the last 5 minutes.
    let loginData: { userId?: unknown; email?: unknown; purpose?: unknown };
    try {
      loginData = jwt.verify(loginToken, JWT_SECRET, {
        algorithms: ["HS256"],
      }) as typeof loginData;
    } catch {
      return NextResponse.json(
        { error: "Login session expired. Please sign in again." },
        { status: 401 },
      );
    }
    if (
      loginData.purpose !== "2fa_login" ||
      typeof loginData.userId !== "string" ||
      typeof loginData.email !== "string" ||
      loginData.email.toLowerCase() !== email.toLowerCase()
    ) {
      return NextResponse.json({ error: "Invalid login session" }, { status: 401 });
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, loginData.userId),
      columns: { id: true, email: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Invalid login session" }, { status: 401 });
    }

    // The account's one limit on tries (lib/signInLimits.ts).
    const attempt = await startSignInTry({
      account: user.id,
      address: signInAddress(request.headers),
    });
    if (!attempt.allowed) {
      return NextResponse.json({ error: tooManyTriesMessage(attempt, "codes") }, { status: 429 });
    }

    const result = await redeemRecoveryCode(user.id, code);
    if (!result) {
      await noteSignIn(attempt, "failure", { path: "web", factor: "recovery-code" });
      return NextResponse.json({ error: RECOVERY_CODE_REFUSED }, { status: 400 });
    }
    await noteSignIn(attempt, "success", { path: "web", factor: "recovery-code" });

    const token = jwt.sign(
      { userId: user.id, email: user.email, authMethod: "recovery" },
      JWT_SECRET,
      // Its own id, so every proof is a new token (each is accepted once).
      { expiresIn: "5m", jwtid: randomUUID() },
    );

    const answer: RecoveryCodeVerifyResponse = { verified: true, token, ...result };
    return NextResponse.json(answer);
  } catch (error) {
    console.error(
      "Recovery code sign-in error:",
      error instanceof Error ? error.name : "unknown",
    );
    return NextResponse.json({ error: "Failed to check the code" }, { status: 500 });
  }
}
