// app/api/admin/GET/denied-users/route.ts
//
// One page of denied accounts (authorized = false with a denial date), newest denial first.
// `kind` (all, clinicians, triage) narrows the page to one account-type tab; `counts` always
// holds every tab's total, so the tabs above the list can show them while it pages
// (lib/admin/accountTabs.ts).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { users } from "@/db/schema";
import { and, eq, isNotNull, desc, count } from "drizzle-orm";
import { personSpecialtyNames } from "@/lib/specialties/read";
import { countFromGroups, parseAccountTab, storedWordFor } from "@/lib/admin/accountTabs";
import { notAnotherVisitor } from "@/lib/demo/visitorLists";

export async function GET(request: NextRequest) {
  try {
    // Verify admin access
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    let page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "20", 10);
    const tab = parseAccountTab(searchParams.get("kind"));

    // Ensure page is at least 1 to avoid negative skip values
    page = Math.max(1, page);
    const offset = (page - 1) * limit;

    // Build filter: authorized false and denialDate exists (not null). A demo shows each
    // visitor the seeded clinic and their own accounts, as Existing users does.
    const denied = and(
      eq(users.authorized, false),
      isNotNull(users.denialDate),
      notAnotherVisitor(session.userId),
    );
    const word = storedWordFor(tab);
    const filter = word ? and(denied, eq(users.accountType, word)) : denied;

    // Denied accounts per account type: every tab's count, and this tab's page count.
    const groups = await db
      .select({ accountType: users.accountType, count: count() })
      .from(users)
      .where(denied)
      .groupBy(users.accountType);
    const counts = countFromGroups(groups);
    const totalUsers = counts[tab];

    // Fetch denied users with specified filter and pagination
    const deniedUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        doctorSpecialty: personSpecialtyNames(),
        email: users.email,
        accountType: users.accountType,
        countries: users.countries,
        denialDate: users.denialDate,
      })
      .from(users)
      .where(filter)
      .orderBy(desc(users.denialDate))
      .limit(limit)
      .offset(offset);

    return NextResponse.json({
      users: deniedUsers,
      totalPages: Math.ceil(totalUsers / limit),
      currentPage: page,
      counts,
    });
  } catch (error) {
    console.error("Error fetching denied users:", error);
    return NextResponse.json(
      { error: "Failed to fetch denied users" },
      { status: 500 },
    );
  }
}
