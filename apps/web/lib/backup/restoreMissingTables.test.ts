// A destructive restore empties every selected table before it reads the file's rows. A table the
// file has no data for (a phone backup has no `notifications`) was emptied and nothing put back.
// It now refuses, naming the missing tables, before anything is read or written; the restore
// route answers 400 with `missingTables`.
//
// No database: "@/db" is the shared recorder (lib/testing/routeDb.ts). Emptying
// patient_encounters is a recorded delete, so "nothing touched" is visible.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { MissingBackupTablesError } from "./stream/backupFile";

const fake = routeDb({ answer: () => [] });
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);

const realConsole = { log: console.log, error: console.error, warn: console.warn };
beforeEach(() => {
  fake.reset();
  console.log = () => {};
  console.error = () => {};
  console.warn = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
});

/** A backup file that holds only visits. */
const BACKUP = {
  version: 1,
  tables: {
    patient_encounters: { columns: ["id"], records: [] as Record<string, unknown>[] },
  },
} as never;

async function restore(selectedTables: string[], destructive: boolean) {
  const { executeRestore } = await import(`./restoreService.ts?missingTables`);
  return executeRestore({ backupData: BACKUP, selectedTables, conflictStrategy: "skip", destructive });
}

describe("a destructive restore naming tables the file doesn't hold", () => {
  test("refuses, names every missing table, and touches nothing", async () => {
    let thrown: unknown;
    await restore(["patient_encounters", "notifications", "messages"], true).catch((e: unknown) => {
      thrown = e;
    });
    expect(thrown).toBeInstanceOf(MissingBackupTablesError);
    expect((thrown as MissingBackupTablesError).missingTables).toEqual(["notifications", "messages"]);
    expect(fake.writes).toEqual([]);
    expect(fake.reads).toEqual([]);
  });

  test("the route answers 400 with the missing tables", async () => {
    const source = await Bun.file(new URL("../../app/api/admin/POST/backups/restore/route.ts", import.meta.url)).text();
    expect(source).toContain("error instanceof MissingBackupTablesError");
    expect(source).toContain("missingTables: error.missingTables");
  });

  test("a restore that doesn't empty anything still reports the missing table and goes on", async () => {
    const results = await restore(["patient_encounters", "notifications"], false);
    expect(results.find((r: { tableName: string }) => r.tableName === "notifications")?.errors).toEqual([
      "Table not found in backup data",
    ]);
  });
});
