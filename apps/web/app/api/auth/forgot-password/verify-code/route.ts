// app/api/auth/forgot-password/verify-code/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifyResetCode } from "@/lib/auth-db-helpers";
import {
  codeEntered,
  recordWrongCode,
  tooManyWrongCodes,
} from "@/lib/passwordResetProof";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const { email, tempCode } = await request.json();

  if (!email || !tempCode) {
    return NextResponse.json(
      { success: false, error: "Email and verification code are required" },
      { status: 400 },
    );
  }

  if (tooManyWrongCodes(email)) {
    return NextResponse.json(
      { success: false, error: "Too many wrong codes. Wait 15 minutes, then try again." },
      { status: 429 },
    );
  }

  try {
    const result = await verifyResetCode(email, tempCode);

    if (!result.valid) {
      if (result.expired) {
        return NextResponse.json(
          { success: false, error: "Verification code expired" },
          { status: 401 },
        );
      }
      recordWrongCode(email);
      return NextResponse.json(
        { success: false, error: "Invalid verification code" },
        { status: 401 },
      );
    }

    // The reset step needs this token (or the code) to set a new password.
    const resetToken = codeEntered(email, tempCode);
    return NextResponse.json({ success: true, resetToken }, { status: 200 });
  } catch (error) {
    console.error("Error verifying code:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
