// app/api/admin-signup/pending-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userFollowUpEmails, users } from "@/db/schema";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { personSpecialtyNames } from "@/lib/specialties/read";

export async function GET(request: NextRequest) {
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

    // Find all admin-created users who haven't confirmed their accounts
    const pendingUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        accountType: users.accountType,
        doctorSpecialty: personSpecialtyNames(),
        emailSentDate: users.emailSentDate,
        confirmationTokenExpiry: users.confirmationTokenExpiry,
        adminCreatedBy: users.adminCreatedBy,
        adminCreatedDate: users.adminCreatedDate,
      })
      .from(users)
      .where(
        and(eq(users.isAdminCreated, true), eq(users.accountConfirmed, false)),
      )
      .orderBy(desc(users.emailSentDate));

    // The follow-up emails already sent to each of them (send-follow-up records every one),
    // oldest first, for the admin-created users table's "Follow-up Emails" column.
    const ids = pendingUsers.map((u) => u.id);
    const sent = ids.length
      ? await db
          .select({
            userId: userFollowUpEmails.userId,
            sentByAdminId: userFollowUpEmails.sentByAdminId,
            sentByAdminEmail: userFollowUpEmails.sentByAdminEmail,
            sentByAdminName: userFollowUpEmails.sentByAdminName,
            sentAt: userFollowUpEmails.sentAt,
            emailType: userFollowUpEmails.emailType,
          })
          .from(userFollowUpEmails)
          .where(inArray(userFollowUpEmails.userId, ids))
          .orderBy(asc(userFollowUpEmails.sentAt))
      : [];
    const followUpsOf = new Map<string, unknown[]>();
    for (const row of sent) {
      const list = followUpsOf.get(row.userId) ?? [];
      list.push({
        sentBy: {
          adminId: row.sentByAdminId,
          adminEmail: row.sentByAdminEmail,
          adminName: row.sentByAdminName,
        },
        sentAt: row.sentAt,
        emailType: row.emailType,
      });
      followUpsOf.set(row.userId, list);
    }

    return NextResponse.json({
      success: true,
      pendingUsers: pendingUsers.map((u) => ({
        ...u,
        followUpEmails: followUpsOf.get(u.id) ?? [],
      })),
    });
  } catch (error) {
    console.error("Fetch pending users error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
