// apps/web/lib/testAccounts/rotate.ts
//
// New passwords for a set's accounts (POST /api/cli/test-accounts/rotate), so a bot's password
// can be changed without making the set again. Mostly for kept sets.
//
// What ends with the old password, and how:
//   - the password itself: replaced by a new hash;
//   - phone sessions: `users.token_version` is raised, as a password change does
//     (lib/sessionTokenAccount.ts), so every session token signed before is refused;
//   - web sessions: `users.web_session_version` is raised (lib/webSessions.ts);
//   - sync tokens: none is handed out any more for the old sessions. One that a phone already
//     holds can't be taken back (the sync service checks its signature and its end, nothing
//     else), so it runs until its end: at most TEST_ACCOUNT_LIMITS.keptSyncTokenSeconds for a
//     kept account, and at most until the set's end otherwise (gate.ts).
// Command-line keys of a test admin are not touched: revoke those in Data exchange.
//
// Whose set it is decides as for removal (remove.ts): one's own set, or `others` and a log row
// that names the maker. Passwords are generated here and handed back once; the log row holds
// the label and a count.

import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { TEST_ACCOUNTS_LOG } from "@firstline/shared/test-accounts";
import { users } from "@/db/schema";
import { dataExchangeLog } from "@/db/schema/dataExchange";
import { nextTokenVersion } from "@/lib/sessionTokenAccount";
import { nextWebSessionVersion } from "@/lib/webSessions";
import { lockTestAccounts, madeByTestAccount, personName, TestAccountsRefusal, type Caller, type TestAccountsDb } from "./create";
import { generatePassword } from "./recipe";
import { matchedSets } from "./remove";

export interface RotateWhich {
  label: string;
  /** Only these accounts of the set. */
  emails?: string[];
  others?: boolean;
}

export interface RotateOutcome {
  label: string;
  accounts: Array<{ id: string; email: string; password: string }>;
}

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

export async function rotateTestAccounts(
  database: TestAccountsDb,
  caller: Caller,
  which: RotateWhich,
  opts: { now?: Date; pick?: (below: number) => number; hashRounds?: number } = {},
): Promise<RotateOutcome> {
  const now = opts.now ?? new Date();
  const pick = opts.pick ?? ((below: number) => randomInt(below));
  const wanted = which.emails?.length ? new Set(which.emails.map((e) => e.trim().toLowerCase())) : null;

  // Hashed before the transaction opens, so the lock is held for the writes only: one new
  // password for every account the set can hold at most.
  const size = Number(
    rowsOf<{ n: string | number }>(await database.execute(sql`SELECT count(*) AS n FROM test_accounts WHERE label = ${which.label}`))[0]?.n ?? 0,
  );
  const secrets: Array<{ password: string; hash: string }> = [];
  for (let i = 0; i < (wanted ? Math.min(wanted.size, size) : size); i++) {
    const password = generatePassword(pick);
    secrets.push({ password, hash: await bcrypt.hash(password, opts.hashRounds ?? 10) });
  }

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
    if (callerIsTest) throw new TestAccountsRefusal(403, "A test account can't change test accounts' passwords.");
    if (await madeByTestAccount(tx, caller.userId)) {
      throw new TestAccountsRefusal(403, "An account made by a test account can't change test accounts' passwords.");
    }

    const { mine, theirs } = await matchedSets(tx, sql`label = ${which.label}`, caller.userId);
    const set = mine[0] ?? theirs[0];
    if (!set) throw new TestAccountsRefusal(404, `No set of test accounts is labelled "${which.label}".`);
    const own = mine.length > 0;
    if (!own && !which.others) {
      throw new TestAccountsRefusal(
        403,
        `The set "${which.label}" was made by ${set.madeBy}, not by you. Ask them first, or change its passwords anyway with --others.`,
      );
    }

    const accounts = rowsOf<{ id: string; email: string; ended: boolean }>(
      await tx.execute(sql`
        SELECT u.id::text AS id, u.email, (t.expires_at IS NOT NULL AND t.expires_at <= ${now.toISOString()}::timestamptz) AS ended
          FROM test_accounts t JOIN users u ON u.id = t.user_id
         WHERE t.label = ${which.label} ORDER BY u.email`),
    );
    if (accounts.some((a) => a.ended)) {
      throw new TestAccountsRefusal(409, `The set "${which.label}" has ended. Remove it and make a new one.`);
    }
    const chosen = wanted ? accounts.filter((a) => wanted.has(a.email.trim().toLowerCase())) : accounts;
    if (wanted && chosen.length !== wanted.size) {
      const known = new Set(chosen.map((a) => a.email.trim().toLowerCase()));
      const missing = [...wanted].filter((e) => !known.has(e));
      throw new TestAccountsRefusal(404, `The set "${which.label}" has no account ${missing.join(", ")}.`);
    }
    if (chosen.length > secrets.length) throw new TestAccountsRefusal(409, "The set changed while this ran. Try again.");

    const out: RotateOutcome["accounts"] = [];
    for (let i = 0; i < chosen.length; i++) {
      await tx
        .update(users)
        .set({ password: secrets[i].hash, tokenVersion: nextTokenVersion(), webSessionVersion: nextWebSessionVersion(), updatedAt: now })
        .where(eq(users.id, chosen[i].id));
      out.push({ id: chosen[i].id, email: chosen[i].email, password: secrets[i].password });
    }

    await tx.insert(dataExchangeLog).values({
      action: TEST_ACCOUNTS_LOG.rotated,
      outcome: "succeeded",
      userId: caller.userId,
      userName: personName(owner),
      cliKeyId: caller.keyId,
      counts: { accounts: out.length },
      detail: own ? `label ${which.label}` : `label ${which.label}; made by ${set.madeBy}`,
      createdAt: now,
    });
    return { label: which.label, accounts: out };
  });
}
