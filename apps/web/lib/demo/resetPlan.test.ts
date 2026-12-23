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
  POSTS_THAT_ONLY_READ,
  WIPE_TABLES,
  STALE_AFTER_MS,
  activityTouchDue,
  countsAsDemoWrite,
  entryDay,
  entryResetReason,
  keptTablesPointingAtWiped,
  planWipeOrder,
  resetReason,
  writeMarkDue,
  writtenSinceReset,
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

describe("is there anything to reset", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const HOUR = 60 * 60_000;
  const facts = (lastResetH: number | null, lastWriteH: number | null, seedVersion = "v1") => ({
    seedVersion,
    lastActivityAt: null,
    lastResetAt: lastResetH === null ? null : ago(lastResetH * HOUR),
    lastWriteAt: lastWriteH === null ? null : ago(lastWriteH * HOUR),
  });

  test("nothing written since the last reset, and it is recent: nothing to do", () => {
    expect(resetReason(facts(1, null), "v1", now)).toBeNull();
    // Written before the last reset: already undone.
    expect(resetReason(facts(1, 2), "v1", now)).toBeNull();
    expect(resetReason(facts(1, 1), "v1", now)).toBeNull();
    expect(writtenSinceReset(facts(1, 2))).toBe(false);
  });

  test("something written since the last reset: reset", () => {
    expect(resetReason(facts(2, 1), "v1", now)).toBe("written");
    expect(writtenSinceReset(facts(2, 1))).toBe(true);
    // No reset on record at all (a database filled by the seed script).
    expect(writtenSinceReset(facts(null, 1))).toBe(true);
  });

  test("nothing written, but the seeded dates are most of a day old: reset", () => {
    expect(STALE_AFTER_MS).toBe(20 * HOUR);
    expect(resetReason(facts(20, null), "v1", now)).toBeNull();
    expect(resetReason(facts(20.01, null), "v1", now)).toBe("stale");
    expect(resetReason(facts(null, null), "v1", now)).toBe("stale");
  });

  test("a call every 24 hours on an untouched demo resets every night, never twice", () => {
    let state = facts(0, null);
    const resets: number[] = [];
    // A call every hour for four days stands in for retries and a second scheduler.
    for (let hour = 1; hour <= 96; hour++) {
      const at = new Date(now.getTime() + hour * HOUR);
      if (hour % 24 !== 0 && hour % 24 !== 1) continue;
      if (resetReason(state, "v1", at)) {
        resets.push(hour);
        state = { ...state, lastResetAt: at };
      }
    }
    expect(resets).toEqual([24, 48, 72, 96]);
  });

  test("a different seed version resets whatever else is true", () => {
    expect(resetReason(facts(0, null, "old"), "v1", now)).toBe("seed_version");
  });

  test("visitors' own accounts due to go (left, or unused for a day): reset, so they go", () => {
    expect(resetReason({ ...facts(1, null), expiredVisitors: 0 }, "v1", now)).toBeNull();
    expect(resetReason({ ...facts(1, null), expiredVisitors: 3 }, "v1", now)).toBe("visitors");
    // A visitor's change still counts first: the reason is only a label.
    expect(resetReason({ ...facts(2, 1), expiredVisitors: 3 }, "v1", now)).toBe("written");
  });
});

describe("reset on entry", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000;
  /** A demo somebody changed a minute before the last activity (or 5 hours ago). */
  const state = (lastActivityMin: number | null, lastResetMin: number | null, seedVersion = "v1") => ({
    seedVersion,
    lastActivityAt: lastActivityMin === null ? null : ago(lastActivityMin * MIN),
    lastResetAt: lastResetMin === null ? null : ago(lastResetMin * MIN),
    lastWriteAt: ago(1),
  });
  /** The same, but nobody changed anything since the last reset. */
  const untouched = (lastActivityMin: number | null, lastResetMin: number) => ({
    ...state(lastActivityMin, lastResetMin),
    lastWriteAt: null,
  });

  test("the limit is 30 minutes", () => {
    expect(ENTRY_IDLE_MS).toBe(30 * MIN);
  });

  test("someone was active in the last 30 minutes: no reset", () => {
    expect(entryResetReason(state(5, 600), "v1", now)).toBeNull();
    expect(entryResetReason(state(30, 600), "v1", now)).toBeNull();
    expect(entryResetReason(state(0, null), "v1", now)).toBeNull();
  });

  test("quiet for more than 30 minutes after a change: reset", () => {
    expect(entryResetReason(state(31, 600), "v1", now)).toBe("written");
    expect(entryResetReason(state(31, null), "v1", now)).toBe("written");
    // Never any activity recorded (a database filled by the seed script).
    expect(entryResetReason(state(null, null), "v1", now)).toBe("written");
  });

  test("quiet, but the last visitor only looked: no reset", () => {
    expect(entryResetReason(untouched(31, 600), "v1", now)).toBeNull();
    expect(entryResetReason(untouched(null, 45), "v1", now)).toBeNull();
    expect(entryResetReason(untouched(600, 19 * 60), "v1", now)).toBeNull();
  });

  test("quiet and untouched, but most of a day old: reset", () => {
    expect(entryResetReason(untouched(31, 21 * 60), "v1", now)).toBe("stale");
    // Someone is in the middle of a visit: not under their feet.
    expect(entryResetReason(untouched(5, 21 * 60), "v1", now)).toBeNull();
  });

  test("quiet, but a reset ran in the last 30 minutes: not again", () => {
    expect(entryResetReason(state(120, 10), "v1", now)).toBeNull();
    expect(entryResetReason(state(null, 0), "v1", now)).toBeNull();
    expect(entryResetReason(state(120, 29), "v1", now)).toBeNull();
    expect(entryResetReason(state(120, 30), "v1", now)).toBe("written");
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
    expect(entryResetReason({ ...untouched(1, 1), seedVersion: "old" }, "v1", now)).toBe(
      "seed_version",
    );
  });
});

describe("noticing a change", () => {
  test("reading is never a change", () => {
    for (const method of ["GET", "HEAD", "OPTIONS", "get"]) {
      expect(countsAsDemoWrite(method, "/api/patient")).toBe(false);
    }
  });

  test("anything else under /api is, whether or not its route goes on to write", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"]) {
      expect(countsAsDemoWrite(method, "/api/patient")).toBe(true);
    }
    expect(countsAsDemoWrite("DELETE", "/api/admin/patients/delete")).toBe(true);
    // Public writes count too: the patient intake form needs no session.
    expect(countsAsDemoWrite("POST", "/api/telegram-intake-form/some-token")).toBe(true);
  });

  test("signing in and the demo's own routes are not: entering must not count", () => {
    expect(countsAsDemoWrite("POST", "/api/demo/session")).toBe(false);
    expect(countsAsDemoWrite("POST", "/api/demo/reset")).toBe(false);
    expect(countsAsDemoWrite("POST", "/api/auth/callback/demo")).toBe(false);
    expect(countsAsDemoWrite("POST", "/api/auth/mobile-login")).toBe(false);
    // Only those two folders: a look-alike name still counts.
    expect(countsAsDemoWrite("POST", "/api/authors")).toBe(true);
    expect(countsAsDemoWrite("POST", "/api/demographics")).toBe(true);
  });

  test("lookups sent by POST while someone only looks around are not", () => {
    expect(POSTS_THAT_ONLY_READ.length).toBeGreaterThan(0);
    for (const route of POSTS_THAT_ONLY_READ) {
      expect(countsAsDemoWrite("POST", route)).toBe(false);
      expect(countsAsDemoWrite("POST", `${route}/`)).toBe(false);
      // Only that address: a route beneath it still counts.
      expect(countsAsDemoWrite("POST", `${route}/more`)).toBe(true);
    }
  });

  test("and every one of them really only reads", () => {
    for (const route of POSTS_THAT_ONLY_READ) {
      const source = readFileSync(join(webRoot, "app", route, "route.ts"), "utf8");
      // It reads itself, or through the one read helper checked below.
      expect(`${route}: ${source.includes(".select(") || source.includes("getBatchUnreadCounts(")}`).toBe(
        `${route}: true`,
      );
      for (const write of [".insert(", ".update(", ".delete(", ".execute(", ".transaction("]) {
        expect(`${route} has ${write}: ${source.includes(write)}`).toBe(
          `${route} has ${write}: false`,
        );
      }
      // Nothing imported that could write on its behalf, bar the read helper below. The demo's
      // list filter (lib/demo/spaceFilter.ts) only builds a WHERE condition, and the specialty
      // reader (lib/specialties/read.ts) only builds conditions and selects (its own test looks).
      const helpers = [...source.matchAll(/from "(@\/lib\/[^"]+)"/g)]
        .map((m) => m[1])
        .filter(
          (name) =>
            name !== "@/lib/dal" &&
            name !== "@/lib/demo/spaceFilter" &&
            name !== "@/lib/specialties/read",
        );
      expect(`${route}: ${helpers.join(", ")}`).toBe(
        route === "/api/telegram/unread-messages/batch"
          ? `${route}: @/lib/telegram-db-helpers`
          : `${route}: `,
      );
    }
    // The one helper used: getBatchUnreadCounts is a single select.
    const batch = readFileSync(
      join(webRoot, "app/api/telegram/unread-messages/batch/route.ts"),
      "utf8",
    );
    expect(batch.match(/import \{([^}]+)\} from "@\/lib\/telegram-db-helpers"/)?.[1].trim()).toBe(
      "getBatchUnreadCounts",
    );
    const helper = readFileSync(join(webRoot, "lib/telegram-db-helpers.ts"), "utf8");
    const start = helper.indexOf("export async function getBatchUnreadCounts");
    const body = helper.slice(start, helper.indexOf("\nexport ", start + 1));
    expect(start).toBeGreaterThan(0);
    expect(body).toContain(".select(");
    expect(/\.(insert|update|delete|execute)\(/.test(body)).toBe(false);
  });

  test("pages are not: a form posted to a page changes nothing here", () => {
    expect(countsAsDemoWrite("POST", "/auth/login")).toBe(false);
    expect(countsAsDemoWrite("POST", "/")).toBe(false);
  });

  test("the statement runs at once after a reset, then at most once a minute", () => {
    expect(writeMarkDue(null, 5_000)).toBe(true);
    expect(writeMarkDue(5_000, 5_000)).toBe(false);
    expect(writeMarkDue(5_000, 64_999)).toBe(false);
    expect(writeMarkDue(5_000, 65_000)).toBe(true);
  });

  test("the proxy marks a change only after the policy let the request through", () => {
    const proxy = readFileSync(join(webRoot, "proxy.ts"), "utf8");
    const blocked = proxy.indexOf('decision === "block"');
    const simulated = proxy.indexOf('decision === "simulate"');
    const marked = proxy.indexOf("noteDemoWrite()");
    expect(blocked).toBeGreaterThan(0);
    expect(simulated).toBeGreaterThan(blocked);
    expect(marked).toBeGreaterThan(simulated);
    expect(proxy.match(/noteDemoWrite\(\)/g)?.length).toBe(1);
  });

  test("the statement changes the row once per reset, on the reset's own clock", () => {
    const source = readFileSync(join(webRoot, "lib/demo/activity.ts"), "utf8");
    expect(source).toContain("last_write_at <= last_reset_at");
    // The time is passed in, not the database's now().
    expect(source).toContain("set last_write_at = $1");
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
