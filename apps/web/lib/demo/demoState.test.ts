// apps/web/lib/demo/demoState.test.ts
//
// The demo marker table stays on the server and out of every list that could
// copy it somewhere else (docs/features/demo-mode-plan.md, Data model):
// phones never sync it, backups never carry it, and deleting patients or
// users can't remove it.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
} from "@firstline/shared/admin";
import { demoState } from "@/db/schema/demoState";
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
