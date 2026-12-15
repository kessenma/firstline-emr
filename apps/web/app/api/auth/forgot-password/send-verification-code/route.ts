// app/api/auth/forgot-password/send-verification-code/route.ts

import { NextResponse } from "next/server";
import { sendVerificationEmail } from "@/utils/emails/forgot-password";
import { describeLinkedTelegram } from "@/lib/staff-bot/linking";
import {
  findUserByEmail,
  setVerificationCode,
  checkRateLimit,
} from "@/lib/auth-db-helpers";
import { errorSummary } from "@/lib/errorSummary";
import CryptoJS from "crypto-js";

/** The answer for every address, with an account or without. */
const CODE_REQUESTED_MESSAGE =
  "If the email exists, a verification code has been sent.";

/**
 * Send the code. Runs after the answer: how long the mail service takes, and
 * whether it fails, must not change the answer, which is the same for every
 * address. A failure is logged here.
 */
async function sendCode(user: { id: string; email: string }, code: string) {
  try {
    await sendVerificationEmail(user.email, code, await describeLinkedTelegram(user.id));
  } catch (error) {
    console.error(
      `Forgot password: the verification email to user ${user.id} failed:`,
      errorSummary(error),
    );
  }
}

export async function POST(request: Request) {
  try {
    // Extract the user's IP address from the headers
    const ip = request.headers.get("x-forwarded-for") || "unknown";

    // Apply custom rate limiting
    if (!checkRateLimit(ip, 5, 60 * 60 * 1000)) {
      return NextResponse.json(
        { message: "Too many requests, please try again later." },
        { status: 429 },
      );
    }

    const { email } = await request.json();

    if (!email || typeof email !== "string") {
      console.log("Forgot password: Email not provided");
      return NextResponse.json(
        { message: "Email is required" },
        { status: 400 },
      );
    }

    const user = await findUserByEmail(email);
    if (user) {
      // Generate a 6-character hex code
      const tempCode = CryptoJS.lib.WordArray.random(3)
        .toString(CryptoJS.enc.Hex)
        .toUpperCase();

      // Save the code with 30-minute expiry
      await setVerificationCode(email, tempCode, 30);

      void sendCode(user, tempCode);
    }

    return NextResponse.json({ message: CODE_REQUESTED_MESSAGE }, { status: 200 });
  } catch (error) {
    console.error("Forgot password: Unexpected error:", errorSummary(error));
    return NextResponse.json(
      { message: "An unexpected error occurred" },
      { status: 500 },
    );
  }
}
