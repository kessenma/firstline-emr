// app/api/admin/POST/send-password-reset-email/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { randomDigits } from "@/lib/randomCodes";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { sendVerificationEmail } from "@/utils/emails/forgot-password";
import { describeLinkedTelegram } from "@/lib/staff-bot/linking";
import { sendAccountNotice } from "@/lib/staff-bot/accountNotices";

export async function POST(request: NextRequest) {
  try {
    console.log("Received request to send password reset email.");

    // Verify admin access
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    // Parse request body
    const { userId } = await request.json();
    console.log("User ID from request body:", userId);

    if (!userId) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    // Find the user by ID
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      console.error("User not found for ID:", userId);
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    console.log("User found:", user.id);

    // A 6-digit code, 100000 to 999999 as it has always been shown.
    const verificationCode = randomDigits(6, { leadingZero: false });

    // Save the verification code and expiration to the database
    const expirationDate = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
    await db
      .update(users)
      .set({
        verificationCode: verificationCode,
        verificationCodeExpiry: expirationDate,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    console.log("Verification code and expiration saved to database.");

    // Send the verification email
    console.log("Sending verification email to user:", user.id);
    await sendVerificationEmail(user.email, verificationCode, await describeLinkedTelegram(user.id));
    console.log("Verification email sent successfully.");
    // In Telegram too, when linked; never fails the reset.
    await sendAccountNotice(user.id, "password_reset_email");

    return NextResponse.json({
      message: "Password reset email sent successfully.",
    });
  } catch (error) {
    if (error instanceof Error) {
      console.error("Error occurred while sending password reset email:", {
        message: error.message,
        stack: error.stack,
        details: error,
      });
    } else {
      console.error("Unknown error occurred:", error);
    }

    return NextResponse.json(
      { error: "Failed to send email." },
      { status: 500 },
    );
  }
}
