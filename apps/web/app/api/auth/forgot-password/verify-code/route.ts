// app/api/auth/forgot-password/verify-code/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifyResetCode } from "@/lib/auth-db-helpers";
import { RESET_CODE_REFUSED, codeEntered } from "@/lib/passwordResetProof";
import {
  noteSignIn,
  signInAddress,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";
import { errorSummary } from "@/lib/errorSummary";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { email, tempCode } = await request.json();

  if (!email || !tempCode) {
    return NextResponse.json(
      { success: false, error: "Email and verification code are required" },
      { status: 400 },
    );
  }

  try {
    // Wrong codes count per email address, known or not (lib/signInLimits.ts).
    const attempt = await startSignInTry({
      emailedCode: { kind: "reset-code", email: String(email) },
      address: signInAddress(request.headers),
    });
    if (!attempt.allowed) {
      return NextResponse.json(
        { success: false, error: tooManyTriesMessage(attempt, "codes") },
        { status: 429 },
      );
    }

    const result = await verifyResetCode(email, tempCode);

    if (!result.valid) {
      // Wrong, expired or no account: one answer (lib/passwordResetProof.ts).
      await noteSignIn(attempt, "failure", { path: "password-reset", factor: "emailed-code" });
      return NextResponse.json(
        { success: false, error: RESET_CODE_REFUSED },
        { status: 401 },
      );
    }
    await noteSignIn(attempt, "success", { path: "password-reset", factor: "emailed-code" });

    // The reset step needs this token (or the code) to set a new password.
    const resetToken = codeEntered(email, tempCode);
    return NextResponse.json({ success: true, resetToken }, { status: 200 });
  } catch (error) {
    console.error("Error verifying code:", errorSummary(error));
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
