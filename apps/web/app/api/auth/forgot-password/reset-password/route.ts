// app/api/auth/forgot-password/reset-password/route.ts
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { newPasswordProblem } from "@firstline/shared/user";
import { findUserByEmail, resetPasswordWithCode } from "@/lib/auth-db-helpers";
import {
  RESET_CODE_REFUSED,
  resetAllowed,
  resetDone,
  standInResetCode,
} from "@/lib/passwordResetProof";
import {
  clearSignInLimit,
  noteSignIn,
  signInAddress,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";
import { errorSummary } from "@/lib/errorSummary";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, newPassword, resetToken, tempCode } = body;

    if (!email || !newPassword) {
      return NextResponse.json(
        { message: "Email and new password are required" },
        { status: 400 },
      );
    }

    // Same rule as the web form, the phone and the signed-in change
    // (@firstline/shared/user). Checked before the code, so a refused password
    // leaves the code usable for the next try.
    const passwordProblem =
      typeof newPassword === "string"
        ? newPasswordProblem(newPassword)
        : "Email and new password are required";
    if (passwordProblem) {
      return NextResponse.json({ message: passwordProblem }, { status: 400 });
    }

    // The code from the email must have been entered: the reset token from
    // verify-code, the code itself, or (older phone builds) a code entered on
    // this server in the last 15 minutes (lib/passwordResetProof.ts). Refused
    // tries count per email address, known or not (lib/signInLimits.ts).
    const attempt = await startSignInTry({
      emailedCode: { kind: "reset-code", email: String(email) },
      address: signInAddress(request.headers),
    });
    if (!attempt.allowed) {
      return NextResponse.json(
        { message: tooManyTriesMessage(attempt, "codes") },
        { status: 429 },
      );
    }

    const user = await findUserByEmail(email);
    const storedCode =
      user?.tempPasswordResetCode &&
      user.tempCodeExpiry &&
      new Date() <= user.tempCodeExpiry
        ? user.tempPasswordResetCode
        : null;
    // An unknown address, no code, an expired code and a wrong code get the
    // same answer after the same work.
    const proven = resetAllowed({
      email,
      storedCode: storedCode ?? standInResetCode(),
      resetToken,
      code: tempCode,
    });
    if (!user || !storedCode || !proven) {
      await noteSignIn(attempt, "failure", { path: "password-reset", factor: "emailed-code" });
      return NextResponse.json({ message: RESET_CODE_REFUSED }, { status: 400 });
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password and clear temp code
    const success = await resetPasswordWithCode(email, hashedPassword);

    if (!success) {
      await noteSignIn(attempt, "not-checked", { path: "password-reset", factor: "emailed-code" });
      return NextResponse.json(
        { message: "Failed to reset password" },
        { status: 500 },
      );
    }

    resetDone(email);
    // A new password is the way back in: it also clears the account's lock.
    await noteSignIn(attempt, "success", { path: "password-reset", factor: "emailed-code" });
    await clearSignInLimit(user.id);
    return NextResponse.json(
      { message: "Password reset successfully" },
      { status: 200 },
    );
  } catch (error) {
    console.error("Password reset error:", errorSummary(error));
    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 },
    );
  }
}
