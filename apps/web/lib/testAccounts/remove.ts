// apps/web/lib/testAccounts/remove.ts
//
// Takes sets of test accounts away again, with what they made (POST
// /api/cli/test-accounts/remove). Which rows, in which order: removalPlan.ts. One transaction,
// under the same lock as create; a failure leaves everything as it was. Stored files of the
// removed rows are deleted after the transaction has committed, best effort.

import { eq, sql } from "drizzle-orm";
import { TEST_ACCOUNTS_LOG, TEST_ACCOUNT_EMAIL_DOMAIN, type TestAccountsRemoveResponse } from "@firstline/shared/test-accounts";
import { users } from "@/db/schema";
import { dataExchangeLog } from "@/db/schema/dataExchange";
import { lockTestAccounts, madeByTestAccount, TestAccountsRefusal, type Caller, type TestAccountsDb } from "./create";
import { FILE_COLUMNS, REMOVAL_STEPS } from "./removalPlan";

export type RemoveWhich = { label: string } | { expired: true } | { all: true };

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
const countOf = (result: unknown): number => Number((result as { rowCount?: number | null }).rowCount ?? 0);

export interface RemoveOutcome extends Omit<TestAccountsRemoveResponse, "files"> {
  /** Stored values of the removed rows' files (keys or addresses), for the caller to delete. */
  fileKeys: string[];
}

export async function removeTestAccounts(
  database: TestAccountsDb,
  caller: Caller,
  which: RemoveWhich,
  opts: { now?: Date } = {},
): Promise<RemoveOutcome> {
  const now = opts.now ?? new Date();
  return database.transaction(async (tx) => {
    await lockTestAccounts(tx);
    const [owner] = await tx
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, caller.userId))
      .limit(1);
    if (!owner) throw new TestAccountsRefusal(403, "This key's admin no longer exists.");
    const callerIsTest = rowsOf<{ n: number }>(
      await tx.execute(sql`SELECT 1 AS n FROM test_accounts WHERE user_id = ${caller.userId}::uuid`),
    ).length;
    if (callerIsTest) throw new TestAccountsRefusal(403, "A test account can't remove test accounts.");
    if (await madeByTestAccount(tx, caller.userId)) {
      throw new TestAccountsRefusal(403, "An account made by a test account can't remove test accounts.");
    }

    const chosen =
      "label" in which
        ? sql`label = ${which.label}`
        : "expired" in which
          ? sql`expires_at <= ${now.toISOString()}::timestamptz`
          : sql`true`;

    await tx.execute(sql`CREATE TEMP TABLE ta_users (id uuid PRIMARY KEY) ON COMMIT DROP`);
    await tx.execute(sql`CREATE TEMP TABLE ta_patients (id uuid PRIMARY KEY) ON COMMIT DROP`);
    const labels = rowsOf<{ label: string }>(
      await tx.execute(sql`SELECT DISTINCT label FROM test_accounts WHERE ${chosen} ORDER BY label`),
    ).map((r) => r.label);
    let accounts = countOf(await tx.execute(sql`INSERT INTO ta_users SELECT user_id FROM test_accounts WHERE ${chosen}`));
    // --all also takes accounts that carry a test account's e-mail but have no row here (they
    // came back with a restored backup). They can't sign in (gate.ts); this is how they leave.
    if ("all" in which) {
      accounts += countOf(
        await tx.execute(sql`
          INSERT INTO ta_users
          SELECT u.id FROM users u
           WHERE lower(btrim(u.email)) LIKE ${"%@" + TEST_ACCOUNT_EMAIL_DOMAIN}
             AND u.id NOT IN (SELECT id FROM ta_users)`),
      );
    }
    // Nothing to remove: nothing is written, the log included.
    if (accounts === 0) {
      if ("label" in which) throw new TestAccountsRefusal(404, `No set of test accounts is labelled "${which.label}".`);
      return { labels: [], accounts: 0, patients: 0, rows: {}, fileKeys: [] };
    }
    // Accounts a test admin created belong to what the set made. Repeated until none is added.
    for (let round = 0; round < 10; round++) {
      const added = countOf(
        await tx.execute(sql`
          INSERT INTO ta_users
          SELECT u.id FROM users u
           WHERE (u.admin_created_by->>'adminId') IN (SELECT id::text FROM ta_users)
             AND u.id NOT IN (SELECT id FROM ta_users)`),
      );
      if (!added) break;
      accounts += added;
    }
    // The caller's own account must not be among them (it was made by an account being removed).
    const callerGoes = rowsOf<{ n: number }>(await tx.execute(sql`SELECT 1 AS n FROM ta_users WHERE id = ${caller.userId}::uuid`)).length;
    if (callerGoes) {
      throw new TestAccountsRefusal(403, "This key's account was made by a test account and would be removed too. Use another admin's key.");
    }
    const patientCount = countOf(
      await tx.execute(sql`INSERT INTO ta_patients SELECT id FROM patients WHERE created_by_id IN (SELECT id FROM ta_users)`),
    );

    const rows: Record<string, number> = {};
    const fileKeys: string[] = [];
    {
      for (const f of FILE_COLUMNS) {
        const found = rowsOf<{ v: string | null }>(
          await tx.execute(sql.raw(`SELECT "${f.column}" AS v FROM "${f.table}" WHERE ("${f.column}" IS NOT NULL) AND (${f.where})`)),
        );
        for (const r of found) if (r.v) fileKeys.push(r.v);
      }
      // chart_access_log is append-only; its trigger lets a delete through only with this
      // setting, for this transaction (db/migrations/chart_access_log_append_only.sql).
      await tx.execute(sql`SELECT set_config('firstline.chart_access_purge', 'on', true)`);
      for (const step of REMOVAL_STEPS) {
        const n = countOf(await tx.execute(sql.raw(step.sql)));
        if (n) rows[step.table] = (rows[step.table] ?? 0) + n;
        if (step.table === "chart_access_log") {
          await tx.execute(sql`SELECT set_config('firstline.chart_access_purge', 'off', true)`);
        }
      }
    }

    await tx.insert(dataExchangeLog).values({
      action: TEST_ACCOUNTS_LOG.removed,
      outcome: "succeeded",
      userId: caller.userId,
      userName: `${owner.firstName ?? ""} ${owner.lastName ?? ""}`.trim() || null,
      cliKeyId: caller.keyId,
      counts: { accounts, patients: patientCount, sets: labels.length },
      detail: "label" in which ? `label ${which.label}` : "expired" in which ? "expired" : "all",
      createdAt: now,
    });

    return { labels, accounts, patients: patientCount, rows, fileKeys };
  });
}
