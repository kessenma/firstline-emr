export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { missions } from "@/db/schema/missions";
import { users } from "@/db/schema/users";
import { desc, sql } from "drizzle-orm";
import { memberOfMissionSql } from "@/lib/missions/membership";
import { setupMissionFilter } from "@/lib/demo/setupMissions";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Fetch all missions ordered by created_at desc
    const allMissions = await db
      .select()
      .from(missions)
      // A telehealth demo visitor's lists leave the seeded surgical missions out (lib/demo/setupMissions.ts).
      .where(await setupMissionFilter(session))
      .orderBy(desc(missions.createdAt));

    // For each mission, count members (users whose missions array contains the mission ID)
    const missionsWithCounts = await Promise.all(
      allMissions.map(async (mission) => {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(memberOfMissionSql(users.id, mission.id));

        return {
          ...mission,
          memberCount: count,
        };
      }),
    );

    return NextResponse.json({ missions: missionsWithCounts }, { status: 200 });
  } catch (error) {
    console.error("Error fetching missions:", error);
    return NextResponse.json(
      { message: "Failed to fetch missions" },
      { status: 500 },
    );
  }
}
