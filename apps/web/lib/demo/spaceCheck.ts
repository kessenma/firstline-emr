// apps/web/lib/demo/spaceCheck.ts
//
// Demo servers only (docs/features/demo-per-visitor.md, step B): the space check for routes that
// know the account but not its session (data exchange's admin wrapper). Lists use
// demoSpaceFilter (./spaceFilter.ts); chart routes the chart rule (lib/patient/chartAccessDb.ts).

import { sql } from "drizzle-orm";
import { db } from "@/db/connection";

/**
 * For routes that know only the account (not its session): is the patient in the account's own
 * space? Always true on an organization's server (both null), false for a missing patient.
 */
export async function patientInAccountsSpace(userId: string, patientId: string): Promise<boolean> {
  const result = await db.execute(sql`
    select p.demo_space is not distinct from (select u.demo_space from users u where u.id = ${userId}::uuid) as ok
      from patients p where p.id = ${patientId}::uuid`);
  const [row] = (result as unknown as { rows: { ok: boolean }[] }).rows;
  return row?.ok === true;
}
