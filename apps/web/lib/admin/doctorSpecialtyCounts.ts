// apps/web/lib/admin/doctorSpecialtyCounts.ts
//
// How many approved doctors list each specialty, for the admin statistics
// (app/api/admin/GET/doctor-specialty-breakdown and statistics/doctor-specialty-spread).
//
// Which specialties are counted comes from the catalogue (org-modules plan, F21): the names the
// pickers offer, fields in use only, in the catalogue's order. On a surgical organization that
// is the eight orthopedic names, as before; a telehealth organization counts its Medicine and
// mental health names. Names outside that list are not counted, as before.
//
// On a demo each visitor counts the seeded clinic and their own accounts, never other visitors'
// copies (lib/demo/visitorLists.ts, docs/features/demo-per-visitor.md). Off a demo no condition is
// added, so the counts are what they always were.

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { DoctorSpecialties } from "@/data/doctorSpecialty.enum";
import { demoVisitorFilter } from "@/lib/demo/visitorTargets";
import { offeredSpecialtyNames, specialtyNameKey, type SpecialtyHolder } from "@firstline/shared/org";
import { CLINICIAN } from "@firstline/shared/user";
import { personSpecialtyNames } from "@/lib/specialties/read";
import { readSpecialtyFieldsInUse } from "@/lib/specialties/offered";

export interface SpecialtyCount {
  specialty: string;
  count: number;
}

/**
 * Every specialty of `names` with its count, in that order (0 for none). Names are matched as
 * the database matches them (case and outer spaces ignored); a name outside `names` is not
 * counted. `names` defaults to the eight orthopedic names.
 */
export function countSpecialties(
  lists: ReadonlyArray<readonly string[] | null | undefined>,
  names: readonly string[] = DoctorSpecialties,
): SpecialtyCount[] {
  const counts = new Map<string, SpecialtyCount>();
  for (const specialty of names) {
    const key = specialtyNameKey(specialty);
    if (!counts.has(key)) counts.set(key, { specialty, count: 0 });
  }
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const specialty of list) {
      if (typeof specialty !== "string") continue;
      const row = counts.get(specialtyNameKey(specialty));
      if (row) row.count += 1;
    }
  }
  return [...counts.values()];
}

/**
 * The names the statistics count for people or patients: the catalogue's names of the fields in
 * use (the pickers' list). If the catalogue can't be read: the eight orthopedic names.
 */
export async function statisticsSpecialtyNames(holder: SpecialtyHolder): Promise<string[]> {
  try {
    return offeredSpecialtyNames({ specialtyFields: await readSpecialtyFieldsInUse() }, holder);
  } catch (error) {
    console.error("[statistics] could not read the specialty catalogue:", error);
    return [...DoctorSpecialties];
  }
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
  return countSpecialties(
    doctors.map((d) => d.doctorSpecialty),
    await statisticsSpecialtyNames("people"),
  );
}
