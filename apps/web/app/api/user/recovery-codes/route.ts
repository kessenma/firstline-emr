// app/api/user/recovery-codes/route.ts
//
// A signed-in person's backup codes (lib/recoveryCodes.ts).
// - GET: how many are left, when the set was made, and after a sign-in with a
//   backup code until when to set up the authenticator again (`setUpAgain`,
//   lib/setUpAgain.ts; reading it also sends the reminder near the end).
// - POST { password }: make a new set of ten (the old set stops working). The
//   password is asked again so a phone or browser left signed in can't be
//   used to make codes; wrong ones count on the account's one limit on tries
//   (lib/signInLimits.ts). The codes are in the answer once.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { backupCodesStatus, createBackupCodes } from "@/lib/recoveryCodes";
import { loadSetUpAgainWindow, remindToSetUpAgain } from "@/lib/setUpAgain";
import { setUpAgainStatusOf, type RecoveryCodesStatus } from "@firstline/shared/2fa";
import { noteSignIn, startSignInTry, tooManyTriesMessage } from "@/lib/signInLimits";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    // After a sign-in with a backup code: until when to set up the
    // authenticator again, and the reminder near the end (lib/setUpAgain.ts).
    const window = await loadSetUpAgainWindow(session.userId);
    await remindToSetUpAgain(session.userId, window);
    const answer: RecoveryCodesStatus = {
      ...(await backupCodesStatus(session.userId)),
      setUpAgain: setUpAgainStatusOf(window),
    };
    return NextResponse.json(answer);
  } catch (error) {
    console.error("Backup code status error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to read your backup codes" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const userId = session.userId;

  let password: unknown;
  try {
    ({ password } = await request.json());
  } catch {
    password = undefined;
  }
  if (typeof password !== "string" || !password) {
    return NextResponse.json({ error: "Enter your password" }, { status: 400 });
  }

  try {
    const attempt = await startSignInTry({ account: userId });
    if (!attempt.allowed) {
      return NextResponse.json(
        { error: tooManyTriesMessage(attempt, "passwords") },
        { status: 429 },
      );
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true, password: true },
    });
    if (!user || !user.password) {
      await noteSignIn(attempt, "not-checked", { path: "account", factor: "password" });
      if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
      return NextResponse.json(
        { error: "This account has no password yet. Use Forgot password to set one." },
        { status: 400 },
      );
    }
    if (!(await bcrypt.compare(password, user.password))) {
      await noteSignIn(attempt, "failure", { path: "account", factor: "password" });
      return NextResponse.json({ error: "Your password is not right" }, { status: 400 });
    }
    await noteSignIn(attempt, "success", { path: "account", factor: "password" });

    return NextResponse.json(await createBackupCodes(userId));
  } catch (error) {
    console.error("Backup code error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to make backup codes" }, { status: 500 });
  }
}
