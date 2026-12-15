// app/api/auth/forgot-password/reset-password/route.ts
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { newPasswordProblem } from "@firstline/shared/user";
import { findUserByEmail, resetPasswordWithCode } from "@/lib/auth-db-helpers";
import {
  recordWrongCode,
  resetAllowed,
  resetDone,
  tooManyWrongCodes,
} from "@/lib/passwordResetProof";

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

    // Find the user
    const user = await findUserByEmail(email);

    if (!user) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    // Check if verification code exists
    if (!user.tempPasswordResetCode) {
      return NextResponse.json(
        { message: "Invalid request or verification not completed" },
        { status: 400 },
      );
    }

    // Check if code is expired
    if (!user.tempCodeExpiry || new Date() > user.tempCodeExpiry) {
      return NextResponse.json(
        { message: "Verification code expired. Please request a new one." },
        { status: 400 },
      );
    }

    // The code from the email must have been entered: the reset token from
    // verify-code, the code itself, or (older phone builds) a code entered on
    // this server in the last 15 minutes (lib/passwordResetProof.ts).
    if (tooManyWrongCodes(email)) {
      return NextResponse.json(
        { message: "Too many wrong codes. Wait 15 minutes, then try again." },
        { status: 429 },
      );
    }
    if (
      !resetAllowed({
        email,
        storedCode: user.tempPasswordResetCode,
        resetToken,
        code: tempCode,
      })
    ) {
      if (typeof tempCode === "string" && tempCode) recordWrongCode(email);
      return NextResponse.json(
        { message: "Enter the code from the email first." },
        { status: 400 },
      );
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password and clear temp code
    const success = await resetPasswordWithCode(email, hashedPassword);

    if (!success) {
      return NextResponse.json(
        { message: "Failed to reset password" },
        { status: 500 },
      );
    }

    resetDone(email);
    return NextResponse.json(
      { message: "Password reset successfully" },
      { status: 200 },
    );
  } catch (error) {
    console.error("Password reset error:", error);
    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 },
    );
  }
}
