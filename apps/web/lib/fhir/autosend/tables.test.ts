import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { JobsDb } from "../jobs/runner";
import { loadSendData } from "../send/load";
import { CHANGE_TABLES, NOT_WATCHED } from "./tables";

/** A stand-in database that records every table loadSendData reads and answers one row where needed. */
function recordingDb() {
  const read = new Set<string>();
  const rowsFor = (name: string): unknown[] => {
    if (name === "patients") return [{ id: "00000000-0000-4000-8000-000000000001" }];
    // One order, so the order lines (rx_order_items) are read too.
    if (name === "rx_orders") return [{ id: "00000000-0000-4000-8000-000000000002", prescriptions: [] }];
    return [];
  };
  const builder = (name: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["where", "orderBy", "limit", "innerJoin", "leftJoin"]) b[m] = () => b;
    b.then = (ok: (v: unknown[]) => unknown, bad?: (e: unknown) => unknown) =>
      Promise.resolve(rowsFor(name)).then(ok, bad);
    return b;
  };
  const db = {
    select: () => ({
      from: (table: PgTable) => {
        const name = getTableName(table);
        read.add(name);
        return builder(name);
      },
    }),
  };
  return { db: db as unknown as JobsDb, read };
}

describe("what counts as a change (AD2)", () => {
  test("every table send reads is watched, or listed as not watched with a reason", async () => {
    const { db, read } = recordingDb();
    await loadSendData(db, "00000000-0000-4000-8000-000000000001");
    const watchedNames = new Set(CHANGE_TABLES.map((t) => t.name));
    const unaccounted = [...read].filter((n) => !watchedNames.has(n) && !(n in NOT_WATCHED));
    expect(unaccounted).toEqual([]);
    // The stand-in really reached the later queries.
    expect(read.has("rx_order_items")).toBe(true);
    expect(read.size).toBeGreaterThanOrEqual(9);
  });

  test("the 8 watched tables, each once", () => {
    expect(CHANGE_TABLES.map((t) => t.name).sort()).toEqual([
      "med_orders",
      "notes",
      "patient_encounters",
      "patient_list_items",
      "patient_observations",
      "patients",
      "rx_order_items",
      "rx_orders",
    ]);
  });

  test("only notes have a filter (drafts are never sent)", () => {
    expect(CHANGE_TABLES.filter((t) => t.where).map((t) => t.name)).toEqual(["notes"]);
  });

  test("every watched table has an index on updated_at in the baseline", () => {
    const baseline = readFileSync(join(import.meta.dir, "../../../db/baseline/schema.sql"), "utf8");
    const missing = CHANGE_TABLES.filter(
      (t) => !new RegExp(`CREATE INDEX "[a-z_]+" ON "${t.name}" USING btree \\("updated_at"\\)`).test(baseline),
    ).map((t) => t.name);
    expect(missing).toEqual([]);
  });
});
