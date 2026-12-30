export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema/users";
import { verifySessionFromRequest } from "@/lib/dal";
import { isMissionMember, memberOfMissionSql } from "@/lib/missions/membership";
import { demoVisitorFilter } from "@/lib/demo/visitorTargets";
import { and } from "drizzle-orm";
import { personSpecialtyNames } from "@/lib/specialties/read";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ missionId: string }> },
) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { missionId } = await params;

    if (!missionId) {
      return NextResponse.json(
        { message: "Mission ID is required" },
        { status: 400 },
      );
    }

    // Verify the requesting user is a member of this mission (lib/missions/membership.ts)
    if (!session.isAdmin && !(await isMissionMember(db, session.userId, missionId))) {
      return NextResponse.json(
        { message: "You are not a member of this mission" },
        { status: 403 },
      );
    }

    const members = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        image: users.image,
        accountType: users.accountType,
        doctorSpecialty: personSpecialtyNames(),
      })
      .from(users)
      // A demo shows each visitor the seeded clinic and their own accounts: not other visitors'
      // copies, and not the seeded account their own was copied from (Amira is a member of both
      // seeded missions, so without it the visitor's own account showed twice).
      .where(and(memberOfMissionSql(users.id, missionId), await demoVisitorFilter(session.userId)));

    return NextResponse.json({ members }, { status: 200 });
  } catch (error) {
    console.error("Error fetching mission members:", error);
    return NextResponse.json(
      { message: "Failed to fetch mission members" },
      { status: 500 },
    );
  }
}
