// apps/web/lib/testAccounts/list.ts
//
// The sets of test accounts on this server (GET /api/cli/test-accounts, and the admin's Testing
// section): who is in each, whose it is, when it runs out or that it is kept, and when it was
// last used. No passwords: those leave the server when a set is made or its passwords are
// changed, and at no other time.

import { asc, eq, sql } from "drizzle-orm";
import { isClinician } from "@firstline/shared/user";
import type { TestAccountSetView, TestAccountView } from "@firstline/shared/test-accounts";
import { admins, testAccounts, users } from "@/db/schema";
import { personSpecialtyNames } from "@/lib/specialties/read";
import type { TestAccountsDb } from "./create";

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** The later of two moments; null when there is neither. */
function later(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

/**
 * `viewerUserId`: the admin who asks. A set is theirs (`mine`) when they made it, with whichever
 * of their keys. A set whose maker is gone is nobody's.
 */
export async function listTestAccounts(
  database: Pick<TestAccountsDb, "select" | "execute">,
  now: Date = new Date(),
  viewerUserId: string | null = null,
): Promise<TestAccountSetView[]> {
  const rows = await database
    .select({
      id: users.id,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      accountType: users.accountType,
      authorized: users.authorized,
      lastLogin: users.lastLogin,
      specialties: personSpecialtyNames(),
      adminId: admins.id,
      label: testAccounts.label,
      expiresAt: testAccounts.expiresAt,
      createdAt: testAccounts.createdAt,
      createdBy: testAccounts.createdBy,
      createdByName: testAccounts.createdByName,
      createdByKeyName: testAccounts.createdByKeyName,
      lastUsedAt: testAccounts.lastUsedAt,
    })
    .from(testAccounts)
    .innerJoin(users, eq(users.id, testAccounts.userId))
    .leftJoin(admins, eq(admins.userId, users.id))
    .orderBy(asc(testAccounts.createdAt), asc(testAccounts.label), asc(users.email));

  const patientCounts = rowsOf<{ label: string; n: string | number }>(
    await database.execute(sql`
      SELECT t.label, count(DISTINCT p.id) AS n
        FROM test_accounts t JOIN patients p ON p.created_by_id = t.user_id
       GROUP BY t.label`),
  );
  const patientsOf = new Map(patientCounts.map((r) => [r.label, Number(r.n)]));

  const sets = new Map<string, TestAccountSetView>();
  const usedOf = new Map<string, Date | null>();
  for (const r of rows) {
    // A sign-in (users.last_login) or an accepted request (use.ts), whichever is later.
    const used = later(r.lastLogin, r.lastUsedAt);
    const account: TestAccountView = {
      id: r.id,
      email: r.email,
      firstName: r.firstName,
      lastName: r.lastName,
      kind: isClinician(r.accountType) ? "clinician" : "triage",
      admin: !!r.adminId,
      state: r.authorized === true ? "approved" : r.authorized === false ? "denied" : "pending",
      specialties: Array.isArray(r.specialties) ? r.specialties : [],
      lastUsedAt: used ? used.toISOString() : null,
    };
    const set = sets.get(r.label);
    if (set) {
      set.accounts.push(account);
      usedOf.set(r.label, later(usedOf.get(r.label) ?? null, used));
      continue;
    }
    usedOf.set(r.label, used);
    sets.set(r.label, {
      label: r.label,
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      kept: r.expiresAt === null,
      expired: r.expiresAt !== null && r.expiresAt.getTime() <= now.getTime(),
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdByName,
      createdByKey: r.createdByKeyName,
      mine: !!viewerUserId && r.createdBy === viewerUserId,
      lastUsedAt: null,
      accounts: [account],
      patientCount: patientsOf.get(r.label) ?? 0,
    });
  }
  for (const set of sets.values()) set.lastUsedAt = usedOf.get(set.label)?.toISOString() ?? null;
  return [...sets.values()];
}
