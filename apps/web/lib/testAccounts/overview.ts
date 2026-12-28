// apps/web/lib/testAccounts/overview.ts
//
// What a server with test accounts switched on says about them, for `firstline test-accounts
// status` and the admin dashboard's Testing section: the address it compares, counts, the kept
// set that has gone unused for longest, and one warning sign.
//
// The warning sign. A server can't know that it is "production". What it can count cheaply is
// patient records made by an account that is neither a test account nor one of the seed's
// (lib/demo/seed.ts). On a test server that number is normally small and known to its
// operator; a backup of real data restored here makes it large. It is a warning only: nothing
// is refused on it. What it misses: patients that name no maker (the intake form and bot, and
// the seed's own), and whether a record is made up or a real person's.

import { sql } from "drizzle-orm";
import {
  TEST_ACCOUNT_EMAIL_DOMAIN,
  TEST_ACCOUNT_LIMITS,
  isStaleSet,
  type TestAccountSetView,
  type TestAccountsStatusResponse,
} from "@firstline/shared/test-accounts";
import { cliServerUrl } from "@/lib/cli/serverAddress";
import type { TestAccountsDb } from "./create";
import { listTestAccounts } from "./list";
import { originOf } from "./switch";

/** The seed's accounts' e-mail domain (lib/demo/seed.ts DEMO_DOMAIN; overview.test.ts keeps them equal). */
export const SEED_EMAIL_DOMAIN = "demo.firstline.local";

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** Patient records made by an account that is neither a test account nor one of the seed's. */
export async function patientsMadeByOthers(database: Pick<TestAccountsDb, "execute">): Promise<number> {
  const [row] = rowsOf<{ n: string | number }>(
    await database.execute(sql`
      SELECT count(*) AS n
        FROM patients p JOIN users u ON u.id = p.created_by_id
       WHERE NOT EXISTS (SELECT 1 FROM test_accounts t WHERE t.user_id = u.id)
         AND lower(u.email) NOT LIKE ${`%@${TEST_ACCOUNT_EMAIL_DOMAIN}`}
         AND lower(u.email) NOT LIKE ${`%@${SEED_EMAIL_DOMAIN}`}`),
  );
  return Number(row?.n ?? 0);
}

export function otherPatientsWarning(count: number): string | null {
  if (count <= 0) return null;
  const records = count === 1 ? "1 patient record here was" : `${count} patient records here were`;
  return `${records} made by accounts that are neither test accounts nor the seed's. If any belongs to a real person, remove the test accounts and switch them off.`;
}

export function statusOf(
  sets: readonly TestAccountSetView[],
  now: Date,
  otherPatients: number,
  env: { server: string; address: string },
): TestAccountsStatusResponse {
  const kept = sets.filter((set) => set.kept);
  const accountsIn = (list: readonly TestAccountSetView[]) => list.reduce((n, set) => n + set.accounts.length, 0);
  const unusedSince = (set: TestAccountSetView) => set.lastUsedAt ?? set.createdAt;
  const oldest = [...kept].sort((a, b) => unusedSince(a).localeCompare(unusedSince(b)))[0];
  const warning = otherPatientsWarning(otherPatients);
  return {
    server: env.server,
    on: true,
    address: env.address,
    sets: {
      total: sets.length,
      mine: sets.filter((set) => set.mine).length,
      kept: kept.length,
      expired: sets.filter((set) => set.expired).length,
      stale: sets.filter((set) => isStaleSet(set, now)).length,
    },
    accounts: { total: accountsIn(sets), limit: TEST_ACCOUNT_LIMITS.perServer, kept: accountsIn(kept), keptLimit: TEST_ACCOUNT_LIMITS.keptPerServer },
    staleAfterDays: TEST_ACCOUNT_LIMITS.staleDays,
    oldestUnusedKept: oldest ? { label: oldest.label, since: unusedSince(oldest) } : null,
    warnings: warning ? [warning] : [],
  };
}

export async function testAccountsOverview(
  database: TestAccountsDb,
  now: Date,
  viewerUserId: string | null,
): Promise<{ sets: TestAccountSetView[]; status: TestAccountsStatusResponse }> {
  const sets = await listTestAccounts(database, now, viewerUserId);
  const server = cliServerUrl();
  const status = statusOf(sets, now, await patientsMadeByOthers(database), { server, address: originOf(process.env.NEXTAUTH_URL) ?? server });
  return { sets, status };
}
