// app/api/admin/GET/existing-admins/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { admins, users } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { demoVisitorFilter } from "@/lib/demo/visitorTargets";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access using DAL
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    console.log("Authorized admin session:", session.userId);

    // A demo shows each visitor the seeded clinic, not other visitors' own accounts.
    const visible = await demoVisitorFilter(session.userId);

    // Fetch admins with user data using JOIN
    const adminsList = await db
      .select({
        id: admins.id,
        userId: admins.userId,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        adminStartDate: admins.adminStartDate,
      })
      .from(admins)
      .innerJoin(users, eq(admins.userId, users.id))
      .where(visible)
      .orderBy(desc(admins.adminStartDate));

    console.log(`Fetched ${adminsList.length} admins`);

    return NextResponse.json({ admins: adminsList }, { status: 200 });
  } catch (error) {
    console.error("Error fetching admins:", error);
    return NextResponse.json(
      { message: "Failed to fetch admins" },
      { status: 500 },
    );
  }
}
