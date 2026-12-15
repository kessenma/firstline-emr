// apps/web/lib/demo/seed.test.ts
//
// The seed without a database: a stand-in transaction records what would be
// inserted. Two fresh databases are compared for real in the checks listed in
// docs/features/demo-mode-testing.md; this keeps the same promises in CI.
import { describe, expect, test } from "bun:test";
import bcrypt from "bcryptjs";
import { getTableName } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SEED_VERSION, seedDemo, seedId, writeDemoMarker, type SeedTx } from "./seed";

type Row = Record<string, unknown>;

/** Records every insert and hands the rows back, as `.returning()` would. */
function recordingTx() {
  const inserted = new Map<string, Row[]>();
  const done = <T>(value: T) => ({
    then: (resolve: (v: T) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject),
  });
  const tx = {
    insert(table: Parameters<typeof getTableName>[0]) {
      const name = getTableName(table);
      return {
        values(values: Row | Row[]) {
          const rows = Array.isArray(values) ? values : [values];
          inserted.set(name, [...(inserted.get(name) ?? []), ...rows]);
          return {
            ...done(undefined),
            returning: () => Promise.resolve(rows),
            onConflictDoUpdate: () => Promise.resolve(),
          };
        },
      };
    },
    update() {
      return { set: () => ({ where: () => Promise.resolve() }) };
    },
  };
  return { tx: tx as unknown as SeedTx, inserted };
}

const idsOf = (inserted: Map<string, Row[]>) =>
  Object.fromEntries(
    [...inserted].map(([table, rows]) => [table, rows.map((r) => r.id as string).sort()]),
  );

const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("seedId", () => {
  test("is a version-5 UUID, the same every time, different per table and key", () => {
    const a = seedId("users", "amira");
    expect(a).toMatch(UUID_V5);
    expect(seedId("users", "amira")).toBe(a);
    expect(seedId("users", "omar")).not.toBe(a);
    expect(seedId("admins", "amira")).not.toBe(a);
  });
});

describe("seedDemo", () => {
  test("every row has an id, and two runs write the same ids", async () => {
    const first = recordingTx();
    const second = recordingTx();
    const shared = { password: { mode: "shared" as const, password: "a-test-password" } };
    const result = await seedDemo(first.tx, shared);
    await seedDemo(second.tx, shared);

    let rows = 0;
    for (const [table, list] of first.inserted) {
      for (const row of list) {
        rows += 1;
        // staff_bot_settings is the one-row table with id 1.
        if (table === "staff_bot_settings") expect(row.id).toBe(1);
        else expect(`${table}: ${UUID_V5.test(String(row.id))}`).toBe(`${table}: true`);
      }
      const ids = list.map((r) => r.id);
      expect(`${table}: ${new Set(ids).size}`).toBe(`${table}: ${ids.length}`);
    }
    expect(first.inserted.size).toBeGreaterThanOrEqual(24);
    expect(rows).toBeGreaterThanOrEqual(136);
    expect(idsOf(second.inserted)).toEqual(idsOf(first.inserted));

    // Ids come from keys, not from the order rows happen to be written in.
    const users = first.inserted.get("users")!;
    expect(users.find((u) => u.email === "amira@demo.firstline.local")!.id).toBe(
      seedId("users", "amira"),
    );
    expect(result.staff.length).toBe(users.length);
    expect(result.patients).toBe(first.inserted.get("patients")!.length);
  });

  test("shared mode: one password for every account, and it signs in", async () => {
    const { tx, inserted } = recordingTx();
    await seedDemo(tx, { password: { mode: "shared", password: "a-test-password" } });
    const hashes = inserted.get("users")!.map((u) => u.password as string);
    expect(new Set(hashes).size).toBe(1);
    expect(await bcrypt.compare("a-test-password", hashes[0])).toBe(true);
    expect(await bcrypt.compare("firstline-demo", hashes[0])).toBe(false);
  });

  test("random mode: a different password per account, never handed back", async () => {
    const { tx, inserted } = recordingTx();
    const logged: string[] = [];
    const real = { log: console.log, warn: console.warn, error: console.error };
    console.log = console.warn = console.error = (...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    };
    let result;
    try {
      result = await seedDemo(tx, { password: { mode: "random" } });
    } finally {
      Object.assign(console, real);
    }
    const hashes = inserted.get("users")!.map((u) => u.password as string);
    expect(new Set(hashes).size).toBe(hashes.length);
    for (const hash of hashes) expect(hash.startsWith("$2")).toBe(true);
    // The published script password opens none of them.
    expect(await bcrypt.compare("firstline-demo", hashes[0])).toBe(false);
    // Nothing in the result or the logs could be a password.
    expect(JSON.stringify(result)).not.toContain("password");
    expect(logged).toEqual([]);
  }, 20_000);

  test("writeDemoMarker records the seed version in demo_state", async () => {
    const { tx, inserted } = recordingTx();
    await writeDemoMarker(tx);
    expect(inserted.get("demo_state")).toEqual([{ id: 1, seedVersion: SEED_VERSION }]);
  });
});

describe("the seed is a library", () => {
  const source = readFileSync(join(import.meta.dir, "seed.ts"), "utf8");

  test("imports nothing from scripts/ and reads no environment", () => {
    // Only what lib/ imports reaches the production image.
    expect(source).not.toMatch(/from\s+["'][^"']*scripts\//);
    expect(source).not.toContain("process.env");
    expect(source).not.toContain("process.exit");
  });

  test("lets the database pick no ids", () => {
    expect(source).not.toContain("randomUUID");
  });

  test("has a version", () => {
    expect(SEED_VERSION.length).toBeGreaterThan(0);
    expect(SEED_VERSION.length).toBeLessThanOrEqual(64); // demo_state.seed_version
  });
});
