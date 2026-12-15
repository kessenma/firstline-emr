// apps/web/lib/demo/resetPlan.test.ts
//
// The reset's two lists against the schema, and the decisions it makes
// without a database (docs/features/demo-mode-plan.md, Data model and Reset
// edge cases). A new table fails the first test until someone decides whether
// a reset empties it or keeps it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import {
  ACTIVITY_TOUCH_MS,
  ENTRY_IDLE_MS,
  KEEP_TABLES,
  WIPE_TABLES,
  activityTouchDue,
  entryDay,
  entryResetReason,
  keptTablesPointingAtWiped,
  planWipeOrder,
  type ForeignKeyEdge,
} from "./resetPlan";

const webRoot = join(import.meta.dir, "..", "..");

/** Every table the Drizzle schema declares. */
const schemaTables = Object.values(schema)
  .filter((value): value is PgTable => is(value, PgTable))
  .map((table) => getTableConfig(table).name)
  .sort();

/** Foreign keys of a freshly installed database, read from the generated baseline. */
function baselineForeignKeys(): ForeignKeyEdge[] {
  const sql = readFileSync(join(webRoot, "db/baseline/schema.sql"), "utf8");
  const pattern =
    /ALTER TABLE "([a-z_0-9]+)" ADD CONSTRAINT "[^"]+" FOREIGN KEY \([^)]*\) REFERENCES "public"\."([a-z_0-9]+)"/g;
  return [...sql.matchAll(pattern)].map((m) => ({ child: m[1], parent: m[2] }));
}

describe("the reset's table lists", () => {
  test("the schema was read", () => {
    expect(schemaTables.length).toBeGreaterThanOrEqual(73);
    expect(schemaTables).toContain("demo_state");
    expect(schemaTables).toContain("patients");
  });

  test("every table of the schema is in exactly one list", () => {
    const wipe = new Set<string>(WIPE_TABLES);
    const keep = new Set<string>(KEEP_TABLES);
    // In neither list? Decide in lib/demo/resetPlan.ts: does a reset empty it
    // (WIPE_TABLES) or leave it (KEEP_TABLES)?
    expect(schemaTables.filter((t) => !wipe.has(t) && !keep.has(t))).toEqual([]);
    expect(schemaTables.filter((t) => wipe.has(t) && keep.has(t))).toEqual([]);
  });

  test("the lists name no table twice and nothing the schema doesn't have", () => {
    expect(new Set(WIPE_TABLES).size).toBe(WIPE_TABLES.length);
    expect(new Set(KEEP_TABLES).size).toBe(KEEP_TABLES.length);
    const known = new Set(schemaTables);
    expect([...WIPE_TABLES, ...KEEP_TABLES].filter((t) => !known.has(t))).toEqual([]);
    expect(WIPE_TABLES.length + KEEP_TABLES.length).toBe(schemaTables.length);
    // Names go into SQL as written.
    for (const name of WIPE_TABLES) expect(name).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  test("the marker is kept, and the people and patients are not", () => {
    expect(KEEP_TABLES as readonly string[]).toContain("demo_state");
    expect(WIPE_TABLES as readonly string[]).not.toContain("demo_state");
    for (const table of ["users", "admins", "patients", "notes", "telegram_messages"]) {
      expect(WIPE_TABLES as readonly string[]).toContain(table);
    }
  });

  test("no kept table points at a wiped one", () => {
    const edges = baselineForeignKeys();
    expect(edges.length).toBeGreaterThan(80);
    expect(keptTablesPointingAtWiped(edges)).toEqual([]);
    // The check bites.
    expect(
      keptTablesPointingAtWiped([...edges, { child: "icd10_codes", parent: "users" }]),
    ).toEqual(["icd10_codes -> users"]);
  });

  test("the baseline's foreign keys give an order that empties children first", () => {
    const edges = baselineForeignKeys();
    const order = planWipeOrder(WIPE_TABLES, edges);
    expect([...order].sort()).toEqual([...WIPE_TABLES].sort());
    const at = new Map(order.map((table, i) => [table, i]));
    for (const { child, parent } of edges) {
      if (child === parent || !at.has(child) || !at.has(parent)) continue;
      expect(`${child} before ${parent}: ${at.get(child)! < at.get(parent)!}`).toBe(
        `${child} before ${parent}: true`,
      );
    }
    // Nearly everything points at users, so it goes late.
    expect(at.get("users")!).toBeGreaterThan(at.get("patients")!);
    expect(at.get("users")!).toBeGreaterThan(at.get("admins")!);
  });
});

describe("planWipeOrder", () => {
  test("children come before their parents, the same way every time", () => {
    const fks = [
      { child: "b", parent: "a" },
      { child: "c", parent: "b" },
      { child: "d", parent: "a" },
    ];
    expect(planWipeOrder(["a", "b", "c", "d"], fks)).toEqual(["c", "d", "b", "a"]);
    expect(planWipeOrder(["d", "c", "b", "a"], [...fks].reverse())).toEqual(["c", "d", "b", "a"]);
  });

  test("a table pointing at itself, a repeated key and keys to other tables are fine", () => {
    const order = planWipeOrder(
      ["a", "b"],
      [
        { child: "a", parent: "a" },
        { child: "b", parent: "a" },
        { child: "b", parent: "a" },
        { child: "b", parent: "elsewhere" },
        { child: "elsewhere", parent: "a" },
      ],
    );
    expect(order).toEqual(["b", "a"]);
  });

  test("no tables, no order", () => {
    expect(planWipeOrder([], [{ child: "a", parent: "b" }])).toEqual([]);
  });

  test("two tables pointing at each other are refused by name", () => {
    expect(() =>
      planWipeOrder(
        ["a", "b", "c"],
        [
          { child: "a", parent: "b" },
          { child: "b", parent: "a" },
        ],
      ),
    ).toThrow(/a, b/);
  });
});

describe("reset on entry", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000;
  const state = (lastActivityMin: number | null, lastResetMin: number | null, seedVersion = "v1") => ({
    seedVersion,
    lastActivityAt: lastActivityMin === null ? null : ago(lastActivityMin * MIN),
    lastResetAt: lastResetMin === null ? null : ago(lastResetMin * MIN),
  });

  test("the limit is 30 minutes", () => {
    expect(ENTRY_IDLE_MS).toBe(30 * MIN);
  });

  test("someone was active in the last 30 minutes: no reset", () => {
    expect(entryResetReason(state(5, 600), "v1", now)).toBeNull();
    expect(entryResetReason(state(30, 600), "v1", now)).toBeNull();
    expect(entryResetReason(state(0, null), "v1", now)).toBeNull();
  });

  test("quiet for more than 30 minutes: reset", () => {
    expect(entryResetReason(state(31, 600), "v1", now)).toBe("idle");
    expect(entryResetReason(state(31, null), "v1", now)).toBe("idle");
    // Never any activity recorded (a database filled by the seed script).
    expect(entryResetReason(state(null, null), "v1", now)).toBe("idle");
  });

  test("quiet, but a reset ran in the last 30 minutes: not again", () => {
    expect(entryResetReason(state(120, 10), "v1", now)).toBeNull();
    expect(entryResetReason(state(null, 0), "v1", now)).toBeNull();
    expect(entryResetReason(state(120, 29), "v1", now)).toBeNull();
    expect(entryResetReason(state(120, 30), "v1", now)).toBe("idle");
  });

  test("so repeated entries cause at most one reset per 30 minutes", () => {
    // A visitor enters every minute for two hours and never does anything
    // else; each entry records activity, each reset records its time.
    let facts = state(90, 300);
    let resets = 0;
    for (let minute = 0; minute <= 120; minute++) {
      const at = new Date(now.getTime() + minute * MIN);
      if (entryResetReason(facts, "v1", at)) {
        resets += 1;
        facts = { ...facts, lastResetAt: at };
      }
      facts = { ...facts, lastActivityAt: at };
    }
    expect(resets).toBe(1);
  });

  test("a different seed version resets whatever the clock says", () => {
    expect(entryResetReason(state(1, 1, "old"), "v1", now)).toBe("seed_version");
    expect(entryResetReason(state(null, null, "old"), "v1", now)).toBe("seed_version");
  });
});

describe("recording activity", () => {
  test("at most one write a minute", () => {
    expect(ACTIVITY_TOUCH_MS).toBe(60_000);
    expect(activityTouchDue(null, 1_000)).toBe(true);
    expect(activityTouchDue(1_000, 1_000)).toBe(false);
    expect(activityTouchDue(1_000, 60_999)).toBe(false);
    expect(activityTouchDue(1_000, 61_000)).toBe(true);
  });

  test("the entry count belongs to a UTC day", () => {
    expect(entryDay(new Date("2026-12-15T23:59:59Z"))).toBe("2026-12-15");
    expect(entryDay(new Date("2026-12-16T00:00:00Z"))).toBe("2026-12-16");
  });
});
