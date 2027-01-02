// apps/web/lib/patient/listPage.ts
//
// One page of the patient list for the list routes (active, all, archived,
// unassigned specialty): the shared list fields only (listFields.ts), newest
// first, cursor = the last row's createdAt. On a demo, a visitor's own copies only
// (demoSpaceFilter), without the surgical seed copies for a telehealth visitor
// (setupPatientFilter); everyone else the patients without a space.

import { NextResponse } from "next/server";
import { and, desc, eq, lt, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { patients, users } from "@/db/schema";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { setupPatientFilter } from "@/lib/demo/setupPatients";
import { patientListSelectWithCoordinator } from "./listFields";

/** Reads `cursor` and `limit` from a list route's query (`fields` is ignored). */
export function listPageParams(url: string): { cursor: string | null; limit: number } {
  const { searchParams } = new URL(url);
  const parsed = parseInt(searchParams.get("limit") || "20", 10);
  const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 500) : 20;
  return { cursor: searchParams.get("cursor"), limit };
}

export async function patientListPage(
  viewer: { demoSpace?: string | null },
  where: SQL | undefined,
  cursor: string | null,
  limit: number,
) {
  const scoped = and(demoSpaceFilter(patients.demoSpace, viewer), await setupPatientFilter(viewer), where);
  const conditions = cursor ? and(scoped, lt(patients.createdAt, new Date(cursor))) : scoped;
  const rows = await db
    .select(patientListSelectWithCoordinator)
    .from(patients)
    .leftJoin(users, eq(patients.coordinatorId, users.id))
    .where(conditions)
    .orderBy(desc(patients.createdAt))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = (hasMore ? rows.slice(0, limit) : rows).map((patient) => ({
    ...patient,
    // JSON columns may come back as strings instead of arrays.
    careTeam: Array.isArray(patient.careTeam) ? patient.careTeam : [],
  }));
  const nextCursor =
    hasMore && page.length > 0 ? (page[page.length - 1].createdAt?.toISOString() ?? null) : null;
  return { data: page, pagination: { nextCursor, hasMore, limit } };
}

/** The list route's reply for one page. */
export async function patientListResponse(
  url: string,
  viewer: { demoSpace?: string | null },
  where: SQL | undefined,
) {
  const { cursor, limit } = listPageParams(url);
  return NextResponse.json(await patientListPage(viewer, where, cursor, limit), { status: 200 });
}
