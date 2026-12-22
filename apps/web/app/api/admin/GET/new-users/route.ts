// app/api/admin/GET/new-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, staffBotLinks } from "@/db/schema";
import { isNull, desc, count, or, eq } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { personSpecialtyNames } from "@/lib/specialties/read";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const offset = (page - 1) * limit;

    // Query for new users: authorized is null or false (not yet approved)
    const filter = or(isNull(users.authorized), eq(users.authorized, false));

    // Get total count of new users for pagination
    const [{ value: totalUsers }] = await db
      .select({ value: count() })
      .from(users)
      .where(filter);

    // Fetch new/pending users with specified filter and pagination
    const pendingUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        doctorSpecialty: personSpecialtyNames(),
        accountType: users.accountType,
        countries: users.countries,
        createdAt: users.createdAt,
        // The Telegram account connected to the staff bot, if any: helps an
        // admin recognise the person (organization sign-in plan, D8).
        telegramUsername: staffBotLinks.telegramUsername,
        telegramFirstName: staffBotLinks.telegramFirstName,
        telegramLinked: staffBotLinks.id,
      })
      .from(users)
      .leftJoin(staffBotLinks, eq(staffBotLinks.userId, users.id))
      .where(filter)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset);

    console.log(`Found ${pendingUsers.length} pending users`);
    pendingUsers.forEach((user) => {
      console.log(
        `User ID: ${user.id}, accountType: ${user.accountType}`,
      );
    });

    return NextResponse.json({
      users: pendingUsers,
      totalPages: Math.ceil(totalUsers / limit),
      currentPage: page,
    });
  } catch (error) {
    console.error("Error fetching pending users:", error);
    return NextResponse.json(
      { error: "Failed to fetch new users" },
      { status: 500 },
    );
  }
}
