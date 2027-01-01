// app/api/admin-signup/send-follow-up/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, userFollowUpEmails } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { randomHex, randomHexCode } from "@/lib/randomCodes";
import { sendNewUserEmail } from "@/utils/emails/new-user-admin-email";

export async function POST(request: NextRequest) {
  try {
    // Admin rights from the database (lib/dal.ts), for web and phone alike.
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.isAdmin) {
      return NextResponse.json(
        { error: "Unauthorized - Admin access required" },
        { status: 403 },
      );
    }

    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    // Find the user
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user || !user.isAdminCreated || user.accountConfirmed) {
      return NextResponse.json(
        { error: "User not found or already confirmed" },
        { status: 400 },
      );
    }

    // Find the admin user to get proper name information
    const [adminUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!adminUser) {
      return NextResponse.json(
        { error: "Admin user not found" },
        { status: 400 },
      );
    }

    // Generate new confirmation token and verification code with 24-hour expiry
    const confirmationToken = randomHex(16);
    const verificationCode = randomHexCode(3);
    const tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours from now

    // Store the new link and code first: the email carries them, so they must work once it lands.
    await db
      .update(users)
      .set({
        confirmationToken,
        confirmationTokenExpiry: tokenExpiry,
        verificationCode,
        verificationCodeExpiry: tokenExpiry,
        tokenSessionExpiry: null, // Reset session expiry
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    // Send email with verification code
    try {
      await sendNewUserEmail({
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        confirmationToken,
        accountType: user.accountType,
        verificationCode: verificationCode, // Use the newly generated code
        adminSender: {
          firstName: adminUser.firstName,
          lastName: adminUser.lastName,
          email: adminUser.email,
        },
      });
    } catch (sendError) {
      // Nothing went out: put the earlier link and code back, so the email the person already
      // has keeps working, and count no follow-up.
      await db
        .update(users)
        .set({
          confirmationToken: user.confirmationToken,
          confirmationTokenExpiry: user.confirmationTokenExpiry,
          verificationCode: user.verificationCode,
          verificationCodeExpiry: user.verificationCodeExpiry,
          tokenSessionExpiry: user.tokenSessionExpiry,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
      throw sendError;
    }

    // Only a sent email counts: "Email sent" moves and the follow-up is recorded.
    const sentAt = new Date();
    await db
      .update(users)
      .set({ emailSentDate: sentAt, updatedAt: sentAt })
      .where(eq(users.id, userId));
    await db.insert(userFollowUpEmails).values({
      userId: user.id,
      sentByAdminId: adminUser.id,
      sentByAdminEmail: adminUser.email,
      sentByAdminName: `${adminUser.firstName} ${adminUser.lastName}`,
      sentAt,
      emailType: "follow-up",
    });

    return NextResponse.json({
      success: true,
      message: "Follow-up email sent successfully",
      followUpEmailSent: {
        sentBy: `${adminUser.firstName} ${adminUser.lastName}`,
        sentAt: new Date(),
      },
    });
  } catch (error) {
    console.error("Send follow-up email error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
