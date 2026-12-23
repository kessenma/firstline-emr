// apps/web/lib/demo/reset.ts
//
// Putting a demo server back to its seed, and making an empty database a demo
// in the first place (docs/features/demo-mode-plan.md, D2, D4, D7).
//
//   bootstrap  DEMO_MODE on, no demo_state row, every wiped table empty:
//              seed and write the marker. This is the only place the app
//              itself ever writes the marker. With data present and no
//              marker it refuses and changes nothing (a real server with the
//              switch set by mistake).
//   reset      marker present: one transaction that empties the wiped tables
//              (resetPlan.ts), seeds again with the same ids and updates the
//              marker. If anything fails the old data stays. Visitors' own
//              accounts and patients (spaces) used in the last day are kept and
//              linked again; every other copy goes (lib/demo/visitors.ts,
//              lib/demo/spaces.ts).
//
// Both hold a transaction-level advisory lock, so a second call at the same
// moment does nothing and says so.
//
// Rows are removed with DELETE, never TRUNCATE, and no table is dropped: the
// database may be replicated to phones (logical replication), and a reset has
// to arrive there as ordinary row changes. A reset deletes every row of the
// wiped tables and inserts the seed again (about 140 rows each way, plus
// whatever visitors added). Seeded dates are relative to "now", so nearly
// every seeded row differs from one reset to the next anyway, and comparing
// row by row would save little.
//
// What is saved instead is the whole reset when there is nothing to undo:
// every reset is replayed to syncing phones and adds to what a newly
// installed phone downloads. A reset runs only when visitors changed
// something, the seed changed, or the data is most of a day old
// (resetReason in resetPlan.ts); otherwise the call answers "clean".

import { sql } from "drizzle-orm";
import { db } from "@/db/connection";
import { demoState } from "@/db/schema/demoState";
import { invalidateOrgProfile } from "@/lib/org/profile";
import { forgetUnheldUnsortedSpecialties, rebuildSpecialtyHoldings } from "@/lib/specialties/copy";
import { clearDemoCache, demoEnvOn, demoReviewerPassword, isDemo } from "./config";
import { forgetActivityTouch } from "./activity";
import {
  KEEP_TABLES,
  WIPE_TABLES,
  entryDay,
  entryResetReason,
  planWipeOrder,
  resetReason,
  type DemoStateFacts,
  type ForeignKeyEdge,
  type ResetReason,
} from "./resetPlan";
import { SEED_VERSION, seedDemo, type SeedTx } from "./seed";
import { putBackSpaces, setAsideSpaces, withChartAccessDeferred } from "./spaces";
import {
  addressKey,
  countExpiredVisitors,
  giveSpacesToLiveCopies,
  relinkLiveVisitors,
  visitorAwareDeletes,
} from "./visitors";

/** pg_try_advisory_xact_lock key: one number for "the demo reset". */
const RESET_LOCK_KEY = 4_151_126;

export type DemoResetResult =
  /**
   * The data is back at the seed. `bootstrapped`: this call made the server a demo.
   * `visitorsKept`: visitors' own accounts still in use, linked again.
   */
  | { outcome: "reset"; bootstrapped: boolean; visitorsKept?: number }
  /** Another reset is running right now. */
  | { outcome: "locked" }
  /** resetDemo only: the data is the seed and fresh enough. Nothing was written. */
  | { outcome: "clean" }
  /** resetDemoIfDue only: nothing to do. */
  | { outcome: "not_due" }
  /** DEMO_MODE is not on. Nothing was read or written. */
  | { outcome: "not_demo" }
  /** No marker, and the database holds data: not ours to touch. */
  | { outcome: "refused"; message: string };

const rowsOf = <T>(result: unknown): T[] => (result as { rows: T[] }).rows;

async function readState(
  tx: Pick<SeedTx, "select" | "execute">,
  now: Date,
): Promise<DemoStateFacts | null> {
  const [row] = await tx.select().from(demoState).limit(1);
  return row
    ? {
        seedVersion: row.seedVersion,
        lastResetAt: row.lastResetAt,
        lastActivityAt: row.lastActivityAt,
        lastWriteAt: row.lastWriteAt,
        expiredVisitors: await countExpiredVisitors(tx as SeedTx, now),
      }
    : null;
}

/**
 * Rows a fresh install writes itself (a migration, not a person): they don't make a database
 * "hold data". The patient portal's organization settings row (db/migrations/patient_portal.sql).
 */
const BUILT_IN_ROWS: Readonly<Record<string, string>> = {
  portal_settings: "id = 'org'",
};

/** Wiped tables that hold at least one row (other than BUILT_IN_ROWS). */
async function tablesWithRows(tx: SeedTx): Promise<string[]> {
  const parts = WIPE_TABLES.map((table) => {
    const builtIn = BUILT_IN_ROWS[table];
    const where = builtIn ? ` where not (${builtIn})` : "";
    return `select '${table}' as name where exists (select 1 from "${table}"${where})`;
  });
  const result = await tx.execute(sql.raw(parts.join(" union all ")));
  return rowsOf<{ name: string }>(result).map((r) => r.name);
}

/** The foreign keys the database really has (hand-written migrations included). */
async function foreignKeys(tx: SeedTx): Promise<ForeignKeyEdge[]> {
  const result = await tx.execute(sql`
    select child.relname as child, parent.relname as parent
    from pg_constraint c
    join pg_class child on child.oid = c.conrelid
    join pg_class parent on parent.oid = c.confrelid
    join pg_namespace n on n.oid = child.relnamespace
    where c.contype = 'f' and n.nspname = current_schema()
  `);
  return rowsOf<ForeignKeyEdge>(result);
}

async function wipe(tx: SeedTx, now: Date): Promise<void> {
  const edges = await foreignKeys(tx);
  // A table the reset leaves (listed in KEEP_TABLES, or one the code doesn't
  // know at all) must not point at a table it empties: the DELETE would fail,
  // or worse, quietly cascade into it.
  const wiped = new Set<string>(WIPE_TABLES);
  const strays = [
    ...new Set(
      edges
        .filter((fk) => !wiped.has(fk.child) && wiped.has(fk.parent))
        .map((fk) => `${fk.child} -> ${fk.parent}`),
    ),
  ].sort();
  if (strays.length > 0) {
    throw new Error(
      `Demo reset: tables it doesn't empty point at tables it does (${strays.join(", ")}). ` +
        `Add them to WIPE_TABLES in lib/demo/resetPlan.ts. Kept on purpose: ${KEEP_TABLES.join(", ")}.`,
    );
  }
  // The chart access record refuses deletes unless the transaction says so
  // (lib/patient/chartAccessRecord.ts); a reset empties it like every other table.
  await tx.execute(sql`select set_config('firstline.chart_access_purge', 'on', true)`);
  const partial = visitorAwareDeletes(now);
  for (const table of planWipeOrder(WIPE_TABLES, edges)) {
    // Names come from the constant list above, never from a request.
    await tx.execute(partial[table] ?? sql.raw(`delete from "${table}"`));
  }
  // The catalogue stays, but not a specialty the database made for a visitor's made-up name.
  await forgetUnheldUnsortedSpecialties(tx);
}

async function seed(tx: SeedTx): Promise<void> {
  await seedDemo(tx, {
    password: { mode: "random" },
    organization: true,
    // A demo has the anesthesia record on for every visitor, with one sample case.
    anesthesiaRecord: true,
    reviewerPassword: demoReviewerPassword(),
  });
}

/** Caches that describe the data just replaced. */
function afterReset(): void {
  clearDemoCache();
  invalidateOrgProfile();
  forgetActivityTouch();
}

/**
 * The locked transaction both entry points share. `due` is asked with the
 * state read under the lock; answering null leaves everything as it is
 * (reported as `skipped`).
 */
async function runLocked(
  due: (state: DemoStateFacts) => ResetReason | null,
  now: Date,
  skipped: "clean" | "not_due",
): Promise<DemoResetResult> {
  const result = await db.transaction(async (tx): Promise<DemoResetResult> => {
    const lock = await tx.execute(
      sql`select pg_try_advisory_xact_lock(${RESET_LOCK_KEY}) as locked`,
    );
    if (rowsOf<{ locked: boolean }>(lock)[0]?.locked !== true) return { outcome: "locked" };

    const state = await readState(tx, now);
    if (!state) {
      const occupied = await tablesWithRows(tx);
      if (occupied.length > 0) {
        return {
          outcome: "refused",
          message:
            "DEMO_MODE is on, but this database holds data and has no demo marker, so it is " +
            "not a demo and nothing was changed. A demo starts from an empty database. " +
            `Tables with rows: ${occupied.slice(0, 8).join(", ")}${occupied.length > 8 ? ", …" : ""}.`,
        };
      }
      await seed(tx);
      await tx
        .insert(demoState)
        .values({ id: 1, seedVersion: SEED_VERSION, seededAt: now, lastResetAt: now });
      return { outcome: "reset", bootstrapped: true };
    }

    if (due(state) === null) return { outcome: skipped };
    // Which charts each phone holds (sync_scope, patient_access) is worked out once at the end
    // instead of by a trigger per row: thousands of rows change here.
    const visitorsKept = await withChartAccessDeferred(tx, null, async () => {
      // Visitors' own patients (lib/demo/spaces.ts): the spaces still in use survive the reset.
      await setAsideSpaces(tx, now);
      await wipe(tx, now);
      await seed(tx);
      await tx
        .update(demoState)
        .set({ seedVersion: SEED_VERSION, lastResetAt: now })
        .where(sql`${demoState.id} = 1`);
      await putBackSpaces(tx);
      await giveSpacesToLiveCopies(tx, now);
      const kept = await relinkLiveVisitors(tx, now);
      // The accounts that stayed lost their specialty rows in the wipe (their names stayed):
      // the database makes them again. It writes nothing for the seed and the patients put
      // back, whose rows were made as they landed.
      await rebuildSpecialtyHoldings(tx);
      return kept;
    });
    return { outcome: "reset", bootstrapped: false, visitorsKept };
  });
  if (result.outcome === "reset") afterReset();
  return result;
}

/**
 * The scheduled call: reset when there is something to undo (visitors changed
 * data, the seed changed, or the data is most of a day old), answer "clean"
 * when there is not, or bootstrap an empty database. Does nothing at all
 * without DEMO_MODE.
 */
export async function resetDemo(now: Date = new Date()): Promise<DemoResetResult> {
  if (!demoEnvOn()) return { outcome: "not_demo" };
  const result = await runLocked((state) => resetReason(state, SEED_VERSION, now), now, "clean");
  // The scheduled call runs at 03:00 UTC: start the new day's key for hashing addresses now,
  // so yesterday's is gone even when nobody enters (lib/demo/visitors.ts).
  if (result.outcome === "reset" || result.outcome === "clean") {
    try {
      await addressKey(db, now);
    } catch (error) {
      console.error("[demo] could not replace the address key:", error);
    }
  }
  return result;
}

/**
 * Before a visitor enters: reset when the seed changed, or when nobody has
 * been active for 30 minutes and there is something to undo (at most once
 * per 30 minutes; resetPlan.ts).
 * Never bootstraps: on a server that isn't a demo it answers "not_demo".
 */
export async function resetDemoIfDue(now: Date = new Date()): Promise<DemoResetResult> {
  if (!(await isDemo())) return { outcome: "not_demo" };
  // Looked at first without the lock, so an ordinary entry opens no transaction.
  const state = await readState(db, now);
  if (!state) return { outcome: "not_demo" };
  if (entryResetReason(state, SEED_VERSION, now) === null) return { outcome: "not_due" };
  return runLocked((fresh) => entryResetReason(fresh, SEED_VERSION, now), now, "not_due");
}

/** A visitor entered: note the activity and count the entry (one count per UTC day). */
export async function recordDemoEntry(now: Date = new Date()): Promise<void> {
  const day = entryDay(now);
  await db
    .update(demoState)
    .set({
      lastActivityAt: now,
      entriesToday: sql`case when ${demoState.entriesDay} = ${day}::date then ${demoState.entriesToday} + 1 else 1 end`,
      entriesDay: day,
    })
    .where(sql`${demoState.id} = 1`);
}
