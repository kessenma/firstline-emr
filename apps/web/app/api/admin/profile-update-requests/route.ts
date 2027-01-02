// app/api/admin/profile-update-requests/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from "@/lib/org/http";
import { db } from '@/db';
import { userProfileUpdateRequests } from '@/db/schema';
import { and, eq, desc } from 'drizzle-orm';
import { notAnotherVisitorsRow } from '@/lib/demo/visitorLists';
import { isProfileRequestStatus } from '@firstline/shared/user';
import { personSpecialtyNames } from "@/lib/specialties/read";

export const dynamic = 'force-dynamic';

// GET - Get all profile update requests (admin only)
export async function GET(request: NextRequest) {
  try {
    // Verify admin access using DAL (works with both cookies and Bearer tokens)
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    // A demo shows each visitor their own requests and the seeded ones, not other visitors'.
    let whereConditions: any = notAnotherVisitorsRow(userProfileUpdateRequests.userId, session.userId);

    if (isProfileRequestStatus(status)) {
      whereConditions = and(whereConditions, eq(userProfileUpdateRequests.status, status));
    }

    const requests = await db.query.userProfileUpdateRequests.findMany({
      where: whereConditions,
      orderBy: [desc(userProfileUpdateRequests.requestedAt)],
      with: {
        user: {
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            accountType: true,
          },
          extras: (person) => ({ doctorSpecialty: personSpecialtyNames(person).as("specialty_names") }),
        },
      },
    });

    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    console.error('Error fetching profile update requests:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
