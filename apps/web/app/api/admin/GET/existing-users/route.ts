// app/api/admin/GET/existing-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, or, ilike, desc, and } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { notAnotherVisitor } from "@/lib/demo/visitorLists";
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
    const search = searchParams.get("search") || "";

    // Build the where conditions
    // A demo shows each visitor the seeded clinic, not other visitors' own accounts.
    const whereConditions = search
      ? and(
          eq(users.authorized, true),
          notAnotherVisitor(session.userId),
          or(
            ilike(users.lastName, `%${search}%`),
            ilike(users.email, `%${search}%`),
          ),
        )
      : and(eq(users.authorized, true), notAnotherVisitor(session.userId));

    // Execute query with sorting
    const existingUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        doctorSpecialty: personSpecialtyNames(),
        email: users.email,
        accountType: users.accountType,
        countries: users.countries,
        approvalDate: users.approvalDate,
        authorized: users.authorized,
      })
      .from(users)
      .where(whereConditions)
      .orderBy(desc(users.approvalDate));

    return NextResponse.json({ users: existingUsers });
  } catch (error) {
    console.error("Error fetching existing users:", error);
    return NextResponse.json(
      { error: "Failed to fetch existing users" },
      { status: 500 },
    );
  }
}
