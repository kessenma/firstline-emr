// app/api/user/recovery-codes/route.ts
//
// A signed-in person's backup codes (lib/recoveryCodes.ts).
// - GET: how many are left, when the set was made, and after a sign-in with a
//   backup code until when to set up the authenticator again (`setUpAgain`,
//   lib/setUpAgain.ts; reading it also sends the reminder near the end).
// - POST { password }: make a new set of ten (the old set stops working). The
//   password is asked again so a phone or browser left signed in can't be
//   used to make codes; wrong ones count like on change-password
//   (lib/passwordChangeLimit.ts). The codes are in the answer once.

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
import {
  clearWrongCurrentPasswords,
  recordWrongCurrentPassword,
  tooManyWrongCurrentPasswords,
} from "@/lib/passwordChangeLimit";
import { CHANGE_PASSWORD_WAIT_MINUTES } from "@firstline/shared/user";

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

  if (tooManyWrongCurrentPasswords(userId)) {
    return NextResponse.json(
      {
        error: `Too many wrong passwords. Wait ${CHANGE_PASSWORD_WAIT_MINUTES} minutes, then try again.`,
      },
      { status: 429 },
    );
  }

  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true, password: true },
    });
    if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
    if (!user.password) {
      return NextResponse.json(
        { error: "This account has no password yet. Use Forgot password to set one." },
        { status: 400 },
      );
    }
    if (!(await bcrypt.compare(password, user.password))) {
      recordWrongCurrentPassword(userId);
      return NextResponse.json({ error: "Your password is not right" }, { status: 400 });
    }
    clearWrongCurrentPasswords(userId);

    return NextResponse.json(await createBackupCodes(userId));
  } catch (error) {
    console.error("Backup code error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to make backup codes" }, { status: 500 });
  }
}
