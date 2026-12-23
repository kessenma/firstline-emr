// apps/web/lib/testAccounts/list.ts
//
// The sets of test accounts on this server (GET /api/cli/test-accounts): who is in each, when
// it runs out, who made it. No passwords: those leave the server once, when a set is made.

import { asc, eq, sql } from "drizzle-orm";
import { isClinician } from "@firstline/shared/user";
import type { TestAccountSetView, TestAccountView } from "@firstline/shared/test-accounts";
import { admins, testAccounts, users } from "@/db/schema";
import { personSpecialtyNames } from "@/lib/specialties/read";
import type { TestAccountsDb } from "./create";

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

export async function listTestAccounts(database: Pick<TestAccountsDb, "select" | "execute">, now: Date = new Date()): Promise<TestAccountSetView[]> {
  const rows = await database
    .select({
      id: users.id,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      accountType: users.accountType,
      authorized: users.authorized,
      specialties: personSpecialtyNames(),
      adminId: admins.id,
      label: testAccounts.label,
      expiresAt: testAccounts.expiresAt,
      createdAt: testAccounts.createdAt,
      createdBy: testAccounts.createdBy,
    })
    .from(testAccounts)
    .innerJoin(users, eq(users.id, testAccounts.userId))
    .leftJoin(admins, eq(admins.userId, users.id))
    .orderBy(asc(testAccounts.createdAt), asc(testAccounts.label), asc(users.email));

  const makers = rowsOf<{ id: string; name: string }>(
    await database.execute(sql`
      SELECT u.id::text AS id, btrim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')) AS name
        FROM users u WHERE u.id IN (SELECT created_by FROM test_accounts)`),
  );
  const makerName = new Map(makers.map((m) => [m.id, m.name]));
  const patientCounts = rowsOf<{ label: string; n: string | number }>(
    await database.execute(sql`
      SELECT t.label, count(DISTINCT p.id) AS n
        FROM test_accounts t JOIN patients p ON p.created_by_id = t.user_id
       GROUP BY t.label`),
  );
  const patientsOf = new Map(patientCounts.map((r) => [r.label, Number(r.n)]));

  const sets = new Map<string, TestAccountSetView>();
  for (const r of rows) {
    const account: TestAccountView = {
      id: r.id,
      email: r.email,
      firstName: r.firstName,
      lastName: r.lastName,
      kind: isClinician(r.accountType) ? "clinician" : "triage",
      admin: !!r.adminId,
      state: r.authorized === true ? "approved" : r.authorized === false ? "denied" : "pending",
      specialties: Array.isArray(r.specialties) ? r.specialties : [],
    };
    const set = sets.get(r.label);
    if (set) {
      set.accounts.push(account);
      continue;
    }
    sets.set(r.label, {
      label: r.label,
      expiresAt: r.expiresAt.toISOString(),
      expired: r.expiresAt.getTime() <= now.getTime(),
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdBy ? (makerName.get(r.createdBy) ?? null) : null,
      accounts: [account],
      patientCount: patientsOf.get(r.label) ?? 0,
    });
  }
  return [...sets.values()];
}
