// app/api/auth/forgot-password/admin-pw-reset/route.ts

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { newPasswordProblem } from "@firstline/shared/user";
import {
  findUserByResetLink,
  resetPasswordWithLink,
} from "@/lib/auth-db-helpers";
import { errorSummary } from "@/lib/errorSummary";
import { clearSignInLimit } from "@/lib/signInLimits";

const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";

export async function POST(request: NextRequest) {
  try {
    const { code, newPassword } = await request.json();

    if (!code || !newPassword) {
      return NextResponse.json(
        { message: "Reset code and new password are required" },
        { status: 400 },
      );
    }

    // Same rule as the forgot-password reset and the signed-in change
    // (@firstline/shared/user). Checked before the link is used, so the link
    // still works for the next try.
    const passwordProblem =
      typeof newPassword === "string"
        ? newPasswordProblem(newPassword)
        : "Reset code and new password are required";
    if (passwordProblem) {
      return NextResponse.json({ message: passwordProblem }, { status: 400 });
    }

    const resetLink = `${BASE_URL}/reset-password?code=${code}`;

    // Find the user with the reset link and ensure the link has not expired
    const user = await findUserByResetLink(resetLink);

    if (!user) {
      return NextResponse.json(
        { message: "Invalid or expired reset link" },
        { status: 400 },
      );
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password and clear the reset link
    const success = await resetPasswordWithLink(resetLink, hashedPassword);

    if (!success) {
      return NextResponse.json(
        { message: "Failed to reset password" },
        { status: 500 },
      );
    }

    console.log("Password reset by link for user:", user.id);
    // A new password is the way back in: it also clears the account's lock on
    // sign-in tries (lib/signInLimits.ts).
    await clearSignInLimit(user.id);

    return NextResponse.json(
      { message: "Password reset successfully" },
      { status: 200 },
    );
  } catch (error) {
    // The error's text can quote the query (reset link, password hash).
    console.error("Password reset by link failed:", errorSummary(error));
    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 },
    );
  }
}
