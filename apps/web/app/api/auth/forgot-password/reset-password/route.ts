// app/api/auth/forgot-password/reset-password/route.ts
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { newPasswordProblem } from "@firstline/shared/user";
import { findUserByEmail, resetPasswordWithCode } from "@/lib/auth-db-helpers";
import {
  RESET_CODE_REFUSED,
  recordWrongCode,
  resetAllowed,
  resetDone,
  standInResetCode,
  tooManyWrongCodes,
} from "@/lib/passwordResetProof";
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
    // this server in the last 15 minutes (lib/passwordResetProof.ts).
    if (tooManyWrongCodes(email)) {
      return NextResponse.json(
        { message: "Too many wrong codes. Wait 15 minutes, then try again." },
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
    if (!storedCode || !proven) {
      if (typeof tempCode === "string" && tempCode) recordWrongCode(email);
      return NextResponse.json({ message: RESET_CODE_REFUSED }, { status: 400 });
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
    console.error("Password reset error:", errorSummary(error));
    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 },
    );
  }
}
