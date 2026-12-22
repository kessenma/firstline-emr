// apps/web/lib/admin/doctorSpecialtyCounts.ts
//
// How many approved doctors list each specialty, for the admin statistics
// (app/api/admin/GET/doctor-specialty-breakdown and statistics/doctor-specialty-spread).
//
// On a demo each visitor counts the seeded clinic and their own accounts, never other visitors'
// copies (lib/demo/visitorLists.ts, docs/features/demo-per-visitor.md). Off a demo no condition is
// added, so the counts are what they always were.

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";
import { demoVisitorFilter } from "@/lib/demo/visitorTargets";
import { CLINICIAN } from "@firstline/shared/user";
import { personSpecialtyNames } from "@/lib/specialties/read";

export interface SpecialtyCount {
  specialty: string;
  count: number;
}

/** Every known specialty with its count, in the list's own order (0 for none). */
export function countSpecialties(lists: ReadonlyArray<readonly string[] | null | undefined>): SpecialtyCount[] {
  const counts = new Map<string, number>(Object.values(DoctorSpecialtyList).map((s) => [s, 0]));
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const specialty of list) {
      const n = counts.get(specialty);
      if (n !== undefined) counts.set(specialty, n + 1);
    }
  }
  return [...counts].map(([specialty, count]) => ({ specialty, count }));
}

/** The approved doctors' specialties the viewer may count. */
export async function readDoctorSpecialtyCounts(viewerId: string): Promise<SpecialtyCount[]> {
  const doctors = await db
    .select({ doctorSpecialty: personSpecialtyNames() })
    .from(users)
    .where(
      and(
        eq(users.accountType, CLINICIAN),
        eq(users.authorized, true),
        await demoVisitorFilter(viewerId),
      ),
    );
  return countSpecialties(doctors.map((d) => d.doctorSpecialty));
}
