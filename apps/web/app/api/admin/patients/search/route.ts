// apps/web/app/api/admin/patients/search/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { eq, ilike, desc, sql, and } from "drizzle-orm";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";

export const dynamic = "force-dynamic";

/** Values of the patientType filter. MedEvac is kept so older screens get an answer. */
const PATIENT_TYPES = ["all", "regular", "medevac"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Only admins can use this endpoint (read from the database on each call)
    if (!session.isAdmin) {
      return NextResponse.json(
        { error: "Forbidden - Admin access required" },
        { status: 403 },
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const searchType = searchParams.get("type"); // 'recent', 'phone', 'name', 'id'
    const query = searchParams.get("query");
    const firstName = searchParams.get("firstName");
    const lastName = searchParams.get("lastName");
    // The Clear test data filter. Not sent (the data-exchange patient picker) means all.
    const patientType = searchParams.get("patientType") || "all";
    if (!PATIENT_TYPES.includes(patientType)) {
      return NextResponse.json(
        { error: `patientType must be one of: ${PATIENT_TYPES.join(", ")}`, field: "patientType" },
        { status: 400 },
      );
    }
    // MedEvac records have had no table of their own since migration 0010 removed the MedEvac
    // patients table: every patient is a regular one (each row's type below says so),
    // so a MedEvac search finds nobody.
    if (patientType === "medevac") {
      return NextResponse.json({ patients: [], count: 0 });
    }

    let results: any[] = [];
    // On a demo, a visitor's own copies only (lib/demo/spaceFilter.ts).
    const inSpace = demoSpaceFilter(patients.demoSpace, session);

    // Search by type
    switch (searchType) {
      case "recent":
        // Get last 10 recently created patients
        results = await db
          .select({
            id: patients.id,
            firstName: patients.firstName,
            lastName: patients.lastName,
            email: patients.email,
            phone: patients.phone,
            telegramChatId: patients.telegramChatId,
            createdAt: patients.createdAt,
            status: patients.status,
            type: sql<string>`'regular'`,
          })
          .from(patients)
          .where(inSpace)
          .orderBy(desc(patients.createdAt))
          .limit(10);
        break;

      case "phone":
        if (!query) {
          return NextResponse.json(
            { error: "Phone query required" },
            { status: 400 },
          );
        }

        // Search by phone number (checking phoneNumber field in JSON)
        results = await db
          .select({
            id: patients.id,
            firstName: patients.firstName,
            lastName: patients.lastName,
            email: patients.email,
            phone: patients.phone,
            telegramChatId: patients.telegramChatId,
            createdAt: patients.createdAt,
            status: patients.status,
            type: sql<string>`'regular'`,
          })
          .from(patients)
          .where(and(inSpace, sql`${patients.phone}->>'phoneNumber' ILIKE ${`%${query}%`}`))
          .orderBy(desc(patients.createdAt))
          .limit(20);
        break;

      case "name":
        if (!firstName && !lastName) {
          return NextResponse.json(
            { error: "First name or last name required" },
            { status: 400 },
          );
        }

        let nameConditions: any[] = [];
        if (firstName) {
          nameConditions.push(ilike(patients.firstName, `%${firstName}%`));
        }
        if (lastName) {
          nameConditions.push(ilike(patients.lastName, `%${lastName}%`));
        }

        const nameWhere =
          nameConditions.length > 1
            ? and(...nameConditions)
            : nameConditions[0];

        results = await db
          .select({
            id: patients.id,
            firstName: patients.firstName,
            lastName: patients.lastName,
            email: patients.email,
            phone: patients.phone,
            telegramChatId: patients.telegramChatId,
            createdAt: patients.createdAt,
            status: patients.status,
            type: sql<string>`'regular'`,
          })
          .from(patients)
          .where(and(inSpace, nameWhere))
          .orderBy(desc(patients.createdAt))
          .limit(20);
        break;

      case "id":
        // Search by patient ID
        if (!query) {
          return NextResponse.json(
            { error: "Query parameter is required for ID search" },
            { status: 400 },
          );
        }

        // An id that is not a uuid can match nobody (and the uuid column would refuse it).
        if (!UUID_RE.test(query.trim())) {
          results = [];
          break;
        }

        results = await db
          .select({
            id: patients.id,
            firstName: patients.firstName,
            lastName: patients.lastName,
            email: patients.email,
            phone: patients.phone,
            telegramChatId: patients.telegramChatId,
            createdAt: patients.createdAt,
            status: patients.status,
            type: sql<string>`'regular'`,
          })
          .from(patients)
          .where(and(inSpace, eq(patients.id, query.trim())))
          .limit(1);
        break;

      default:
        return NextResponse.json(
          { error: "Invalid search type" },
          { status: 400 },
        );
    }

    return NextResponse.json({
      patients: results,
      count: results.length,
    });
  } catch (error) {
    console.error("Error searching patients:", error);
    return NextResponse.json(
      { error: "Failed to search patients" },
      { status: 500 },
    );
  }
}
