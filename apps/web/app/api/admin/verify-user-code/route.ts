// app/api/admin/verify-user-code/route.ts
//
// The verification step of an admin-created account's invitation: the email
// plus the six-character code from the invitation email. There is no session
// yet, so the route is listed as public in proxy.ts; wrong codes count per
// email address on the one limit on tries (lib/signInLimits.ts).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { verificationCodeMatches } from "@/lib/verificationCodeLimit";
import {
  noteSignIn,
  signInAddress,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { email, verificationCode } = await request.json();

  if (
    !email ||
    !verificationCode ||
    typeof email !== "string" ||
    typeof verificationCode !== "string"
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Email and verification code are required",
      },
      { status: 400 },
    );
  }

  try {
    // While an email address waits after too many wrong codes, no code is
    // looked at.
    const attempt = await startSignInTry({
      emailedCode: { kind: "invite-code", email },
      address: signInAddress(request.headers),
    });
    if (!attempt.allowed) {
      return NextResponse.json(
        { success: false, error: tooManyTriesMessage(attempt, "codes") },
        { status: 429 },
      );
    }
    const note = { path: "invitation", factor: "emailed-code" } as const;

    // Find the user by email
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Until the code is right, every address gets the answer of a wrong code:
    // with an invitation or without one, used or not, expired or not.
    if (!user || !verificationCodeMatches(user.verificationCode, verificationCode)) {
      await noteSignIn(attempt, "failure", note);
      return NextResponse.json(
        { success: false, error: "Invalid verification code" },
        { status: 401 },
      );
    }

    // The code was right: now the invitation's state may be told. The try is
    // given back.
    // Check if the account has already been confirmed (token already used)
    if (user.accountConfirmed) {
      await noteSignIn(attempt, "refused", note);
      return NextResponse.json(
        {
          success: false,
          error:
            "This verification link has already been used. Please request a new signup email from your administrator.",
        },
        { status: 401 },
      );
    }

    // Check if the code has expired
    if (
      !user.verificationCodeExpiry ||
      Date.now() > user.verificationCodeExpiry.getTime()
    ) {
      await noteSignIn(attempt, "refused", note);
      return NextResponse.json(
        {
          success: false,
          error:
            "Verification code expired. Please request a new signup email from your administrator.",
        },
        { status: 401 },
      );
    }
    await noteSignIn(attempt, "success", note);

    // Set session expiry (30 minutes to complete the form after verification)
    const sessionExpiry = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes from now

    // Clear the verification code and set session expiry
    await db
      .update(users)
      .set({
        verificationCode: null,
        verificationCodeExpiry: null,
        tokenSessionExpiry: sessionExpiry,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    return NextResponse.json(
      {
        success: true,
        confirmationToken: user.confirmationToken,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error verifying user code:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
