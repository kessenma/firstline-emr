// apps/web/lib/demo/demoState.test.ts
//
// The demo marker table stays on the server and out of every list that could
// copy it somewhere else (docs/features/demo-mode-plan.md, Data model):
// phones never sync it, backups never carry it, and deleting patients or
// users can't remove it. The same holds for demo_visitors, the visitors' own
// accounts (docs/features/demo-per-visitor.md), and for the patient pool and its draws
// ("Add demo patients": the pool's test labels must never leave the server), checked at the end.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
} from "@firstline/shared/admin";
import { demoState } from "@/db/schema/demoState";
import { demoVisitors } from "@/db/schema/demoVisitors";
import { demoPatientPool, demoPoolDraws } from "@/db/schema/demoPatientPool";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "@/lib/backup/columnMaps";

const WEB = resolve(import.meta.dir, "../..");
const REPO = resolve(WEB, "../..");
const TABLE = "demo_state";

const read = (path: string) => readFileSync(join(REPO, path), "utf8");

describe("demo_state", () => {
  test("is one row with the planned columns and no foreign keys", () => {
    const config = getTableConfig(demoState);
    expect(config.name).toBe(TABLE);
    expect(config.columns.map((c) => c.name).sort()).toEqual(
      [
        "entries_day",
        "entries_today",
        "id",
        "ip_key",
        "ip_key_day",
        "last_activity_at",
        "last_reset_at",
        "last_write_at",
        "seed_version",
        "seeded_at",
      ].sort(),
    );
    // Nothing a delete elsewhere could cascade into.
    expect(config.foreignKeys).toEqual([]);
    expect(config.checks.map((c) => c.name)).toEqual(["demo_state_single_row"]);
  });

  test("is in no backup or restore list", () => {
    expect([...CLINICAL_BACKUP_TABLES] as string[]).not.toContain(TABLE);
    expect([...FULL_MIGRATION_TABLES] as string[]).not.toContain(TABLE);
    expect(Object.keys(TABLE_COLUMN_MAPS)).not.toContain(TABLE);
    expect(TABLE_RESTORE_ORDER).not.toContain(TABLE);
    // Every other list under lib/backup (credential bundle, server-only
    // tables a later branch may add) and the shared lists the phone reads.
    const backupDir = join(WEB, "lib/backup");
    for (const file of readdirSync(backupDir)) {
      if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
      expect(`${file}: ${readFileSync(join(backupDir, file), "utf8").includes(TABLE)}`).toBe(
        `${file}: false`,
      );
    }
    expect(read("packages/shared/src/admin/types.ts")).not.toContain(TABLE);
  });

  test("is not synced to phones", () => {
    expect(read("apps/powersync-server/config/sync-rules.yaml")).not.toContain(TABLE);
    expect(read("apps/mobile/src/db/powerSyncSchema.ts")).not.toContain(TABLE);
  });

  test("Clear Test Data doesn't touch it", () => {
    const route = read("apps/web/app/api/admin/patients/delete/route.ts");
    expect(route).not.toContain(TABLE);
    expect(route).not.toContain("demoState");
  });
});

describe("demo_visitors", () => {
  const VISITORS = "demo_visitors";

  test("holds hashes, never an address or a visitor's id, and no foreign keys", () => {
    const config = getTableConfig(demoVisitors);
    expect(config.name).toBe(VISITORS);
    expect(config.columns.map((c) => c.name).sort()).toEqual(
      // `setup`: "surgical" or "telehealth", the visitor's own answer (org-modules D14).
      ["created_at", "id", "ip_hash", "key_hash", "last_seen_at", "left_at", "role", "setup"].sort(),
    );
    expect(config.foreignKeys).toEqual([]);
  });

  test("is in no backup or restore list", () => {
    expect([...CLINICAL_BACKUP_TABLES] as string[]).not.toContain(VISITORS);
    expect([...FULL_MIGRATION_TABLES] as string[]).not.toContain(VISITORS);
    expect(Object.keys(TABLE_COLUMN_MAPS)).not.toContain(VISITORS);
    expect(TABLE_RESTORE_ORDER).not.toContain(VISITORS);
    expect(read("packages/shared/src/admin/types.ts")).not.toContain(VISITORS);
    // Nor the users column that points at it: a backup never says an account was a visitor's.
    expect(JSON.stringify(TABLE_COLUMN_MAPS)).not.toContain("demo_visitor_id");
  });

  test("is not synced to phones, and neither is the users column", () => {
    const rules = read("apps/powersync-server/config/sync-rules.yaml");
    expect(rules).not.toContain(VISITORS);
    expect(rules).not.toContain("demo_visitor_id");
    expect(read("apps/mobile/src/db/powerSyncSchema.ts")).not.toContain(VISITORS);
  });
});

describe("demo_patient_pool and demo_pool_draws", () => {
  const TABLES = ["demo_patient_pool", "demo_pool_draws"];

  test("the pool keeps its labels in a column of its own, and neither table has foreign keys", () => {
    const pool = getTableConfig(demoPatientPool);
    expect(pool.name).toBe("demo_patient_pool");
    expect(pool.columns.map((c) => c.name).sort()).toEqual(
      ["case_key", "data_version", "facts", "kind", "labels", "text", "updated_at"].sort(),
    );
    const draws = getTableConfig(demoPoolDraws);
    expect(draws.name).toBe("demo_pool_draws");
    expect(draws.columns.map((c) => c.name).sort()).toEqual(
      ["case_key", "choice", "drawn_at", "id", "language", "patient_id", "space"].sort(),
    );
    expect(pool.foreignKeys).toEqual([]);
    expect(draws.foreignKeys).toEqual([]);
  });

  test("are in no backup or restore list", () => {
    for (const table of TABLES) {
      expect([...CLINICAL_BACKUP_TABLES] as string[]).not.toContain(table);
      expect([...FULL_MIGRATION_TABLES] as string[]).not.toContain(table);
      expect(Object.keys(TABLE_COLUMN_MAPS)).not.toContain(table);
      expect(TABLE_RESTORE_ORDER).not.toContain(table);
      expect(read("packages/shared/src/admin/types.ts")).not.toContain(table);
    }
  });

  test("are not synced to phones", () => {
    const rules = read("apps/powersync-server/config/sync-rules.yaml");
    const phone = read("apps/mobile/src/db/powerSyncSchema.ts");
    for (const table of TABLES) {
      expect(rules).not.toContain(table);
      expect(phone).not.toContain(table);
    }
  });
});
