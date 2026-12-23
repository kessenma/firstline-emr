// apps/web/lib/testAccounts/remove.ts
//
// Takes sets of test accounts away again, with what they made (POST
// /api/cli/test-accounts/remove, and the Remove button of the admin's Testing section). Which
// rows, in which order: removalPlan.ts. One transaction, under the same lock as create; a
// failure leaves everything as it was. Stored files of the removed rows are deleted after the
// transaction has committed, best effort.
//
// Whose set it is decides what is taken. A set belongs to the admin who made it (with whichever
// of their keys). Label, expired and all take the asking admin's own sets. Someone else's set
// is taken only when the request says `others`, and that removal is logged under its own action
// with the maker's name. This is a soft block on purpose: a set whose maker has left, or whose
// key is gone, must stay removable by someone.

import { eq, sql } from "drizzle-orm";
import { TEST_ACCOUNTS_LOG, TEST_ACCOUNT_EMAIL_DOMAIN, madeByText, type TestAccountsRemoveResponse } from "@firstline/shared/test-accounts";
import { users } from "@/db/schema";
import { dataExchangeLog } from "@/db/schema/dataExchange";
import { lockTestAccounts, madeByTestAccount, personName, TestAccountsRefusal, type Caller, type TestAccountsDb } from "./create";
import { FILE_COLUMNS, REMOVAL_STEPS } from "./removalPlan";

export type RemoveWhich = ({ label: string } | { expired: true } | { all: true }) & {
  /** Also sets other people made (and, with all, accounts that lost their row). */
  others?: boolean;
};

/** Said when a label names someone else's set and `others` was not sent. */
export function notYoursMessage(label: string, madeBy: string): string {
  return `The set "${label}" was made by ${madeBy}, not by you. Ask them first, or remove it anyway with --others.`;
}

/** A set that matched the request, with whose it is. */
export interface MatchedSet {
  label: string;
  createdBy: string | null;
  madeBy: string;
  accounts: number;
}

/**
 * The sets a request names, split into the caller's own and other people's. Used by remove and
 * by rotate (rotate.ts), so both follow one rule.
 */
export async function matchedSets(
  tx: { execute: TestAccountsDb["execute"] },
  chosen: ReturnType<typeof sql>,
  callerUserId: string,
): Promise<{ mine: MatchedSet[]; theirs: MatchedSet[] }> {
  const found = rowsOf<{ label: string; created_by: string | null; name: string | null; key_name: string | null; accounts: string | number }>(
    await tx.execute(sql`
      SELECT label, min(created_by::text) AS created_by, min(created_by_name) AS name,
             min(created_by_key_name) AS key_name, count(*) AS accounts
        FROM test_accounts WHERE ${chosen} GROUP BY label ORDER BY label`),
  ).map((r) => ({
    label: r.label,
    createdBy: r.created_by,
    madeBy: madeByText({ createdBy: r.name, createdByKey: r.key_name }),
    accounts: Number(r.accounts),
  }));
  return { mine: found.filter((m) => m.createdBy === callerUserId), theirs: found.filter((m) => m.createdBy !== callerUserId) };
}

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

    const { mine, theirs } = await matchedSets(tx, chosen, caller.userId);
    if ("label" in which) {
      if (!mine.length && !theirs.length) throw new TestAccountsRefusal(404, `No set of test accounts is labelled "${which.label}".`);
      if (theirs.length && !which.others) throw new TestAccountsRefusal(403, notYoursMessage(which.label, theirs[0].madeBy));
    }
    const taken = which.others ? [...mine, ...theirs] : mine;
    const skipped = which.others ? [] : theirs.map((m) => ({ label: m.label, madeBy: m.madeBy }));
    const labels = taken.map((m) => m.label).sort();

    await tx.execute(sql`CREATE TEMP TABLE ta_users (id uuid PRIMARY KEY) ON COMMIT DROP`);
    await tx.execute(sql`CREATE TEMP TABLE ta_patients (id uuid PRIMARY KEY) ON COMMIT DROP`);
    let accounts = 0;
    if (labels.length) {
      const list = sql.join(labels.map((label) => sql`${label}`), sql`, `);
      accounts = countOf(await tx.execute(sql`INSERT INTO ta_users SELECT user_id FROM test_accounts WHERE label IN (${list})`));
    }
    // All, with others: also accounts that carry a test account's e-mail but have no row here
    // (they came back with a restored backup). They can't sign in (gate.ts) and are nobody's;
    // this is how they leave.
    let withoutSet = 0;
    if ("all" in which && which.others) {
      withoutSet = countOf(
        await tx.execute(sql`
          INSERT INTO ta_users
          SELECT u.id FROM users u
           WHERE lower(btrim(u.email)) LIKE ${"%@" + TEST_ACCOUNT_EMAIL_DOMAIN}
             AND u.id NOT IN (SELECT user_id FROM test_accounts)
             AND u.id NOT IN (SELECT id FROM ta_users)`),
      );
      accounts += withoutSet;
    }
    // Nothing to remove: nothing is written, the log included.
    if (accounts === 0) return { labels: [], skipped, accounts: 0, patients: 0, rows: {}, fileKeys: [] };
    const patientsOfSet = new Map(
      rowsOf<{ label: string; n: string | number }>(
        await tx.execute(sql`
          SELECT t.label, count(DISTINCT p.id) AS n
            FROM test_accounts t JOIN patients p ON p.created_by_id = t.user_id
           WHERE t.user_id IN (SELECT id FROM ta_users) GROUP BY t.label`),
      ).map((r) => [r.label, Number(r.n)]),
    );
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

    // One log row per set. Someone else's set is logged under its own action, with whose it was.
    const userName = personName(owner);
    const mineLabels = new Set(mine.map((m) => m.label));
    for (const set of taken) {
      const own = mineLabels.has(set.label);
      await tx.insert(dataExchangeLog).values({
        action: own ? TEST_ACCOUNTS_LOG.removed : TEST_ACCOUNTS_LOG.removedOther,
        outcome: "succeeded",
        userId: caller.userId,
        userName,
        cliKeyId: caller.keyId,
        counts: { accounts: set.accounts, patients: patientsOfSet.get(set.label) ?? 0 },
        detail: own ? `label ${set.label}` : `label ${set.label}; made by ${set.madeBy}`,
        createdAt: now,
      });
    }
    if (withoutSet) {
      await tx.insert(dataExchangeLog).values({
        action: TEST_ACCOUNTS_LOG.removedOther,
        outcome: "succeeded",
        userId: caller.userId,
        userName,
        cliKeyId: caller.keyId,
        counts: { accounts: withoutSet },
        detail: "accounts without a set",
        createdAt: now,
      });
    }

    return { labels, skipped, accounts, patients: patientCount, rows, fileKeys };
  });
}
