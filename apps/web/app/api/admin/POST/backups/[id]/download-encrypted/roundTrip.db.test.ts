// Download an encrypted server backup through POST /api/admin/POST/backups/{id}/download-encrypted,
// then restore the downloaded file: the rows come back as they were. Before, the route encrypted
// the stored (already encrypted) file again, and the restore could not read the download.
//
// Needs a scratch Postgres database with the schema and the demo seed:
//   RESTORE_TEST_DATABASE_URL=postgresql://postgres:***@127.0.0.1:5499/<db>
// (bun scripts/check-migrations.ts --apply, then bun scripts/seed-demo.ts). The test adds one
// row to `backups` there, makes a copy of it (CREATE DATABASE ... TEMPLATE) to restore into,
// and drops the copy at the end. The restore runs in a child process with the old in-memory
// restore (lib/backup/testing/restoreRunner.ts, mode "reference").

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { Client } from "pg";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const SOURCE_URL = process.env.RESTORE_TEST_DATABASE_URL;
if (SOURCE_URL) process.env.DATABASE_URL = SOURCE_URL;

const WEB_ROOT = resolve(import.meta.dir, "../../../../../../..");
const RUNNER = join(WEB_ROOT, "lib/backup/testing/restoreRunner.ts");
const PASS = "made-up passphrase for tests";
const TABLES = ["notes", "note_edits", "admin_notifications"];
const BACKUP_ID = "bbbbbbbb-0000-4000-8000-00000000abcd";

let current: unknown = null;
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

function urlFor(db: string): string {
  const u = new URL(SOURCE_URL!);
  u.pathname = `/${db}`;
  return u.toString();
}
const sourceDb = () => new URL(SOURCE_URL!).pathname.slice(1);

async function onDb<T>(db: string, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: urlFor(db) });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** The rows of `table`, as sorted JSON lines. */
async function rows(db: string, table: string): Promise<string[]> {
  return onDb(db, async (c) => {
    const { rows } = await c.query(`SELECT row_to_json(t) AS r FROM "${table}" t`);
    return rows.map(({ r }) => JSON.stringify(r)).sort();
  });
}

describe.skipIf(!SOURCE_URL)("download an encrypted backup, then restore it", () => {
  const target = `${SOURCE_URL ? sourceDb() : "x"}_dl_${process.pid}`;
  let dir = "";
  let restoreReader = () => {};
  let stored: Buffer;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "fl-dl-roundtrip-"));
    // The copy to restore into, made before anything here connects to the source.
    await onDb("postgres", async (c) => {
      await c.query(`DROP DATABASE IF EXISTS "${target}" WITH (FORCE)`);
      await c.query(`CREATE DATABASE "${target}" TEMPLATE "${sourceDb()}"`);
    });

    // An encrypted server backup of the source, stored as create-server stores one.
    const { generateServerBackup } = await import("@/lib/backup/backupGenerator");
    const { encryptBackup } = await import("@/lib/backup/encryptionService");
    const { buffer } = await generateServerBackup({ selectedTables: TABLES, backupMode: "clinical" });
    stored = encryptBackup(buffer, PASS);

    const [{ id: adminId }] = await onDb(sourceDb(), async (c) =>
      (await c.query(`SELECT user_id AS id FROM admins LIMIT 1`)).rows,
    );
    current = { isAuth: true, userId: adminId, email: "admin@example.test", isAdmin: true, accountType: "Triage" };
    await onDb(sourceDb(), (c) =>
      c.query(
        `INSERT INTO backups (id, created_by, file_name, file_path, file_size, status, backup_mode, backup_source, encrypted, tables, total_records)
         VALUES ($1, $2, 'server-backup-test.firstline-backup', 'test/backups/server-backup-test.firstline-backup', $3, 'available', 'clinical', 'server', true, '[]'::json, 0)
         ON CONFLICT (id) DO NOTHING`,
        [BACKUP_ID, adminId, stored.length],
      ),
    );

    const { storageService } = await import("@/lib/storage");
    const service = storageService as unknown as { readObjectBytes: (key: string) => Promise<Buffer> };
    const real = service.readObjectBytes;
    service.readObjectBytes = async () => Buffer.from(stored);
    restoreReader = () => {
      service.readObjectBytes = real;
    };
  }, 60_000);

  afterAll(async () => {
    restoreReader();
    dal.handOver();
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (!SOURCE_URL) return;
    await onDb(sourceDb(), (c) => c.query(`DELETE FROM backups WHERE id = $1`, [BACKUP_ID]));
    const { getPool } = await import("@/db/connection");
    await getPool().end();
    await onDb("postgres", (c) => c.query(`DROP DATABASE IF EXISTS "${target}" WITH (FORCE)`));
  });

  test("the downloaded file restores every row", async () => {
    const { POST } = await import("@/app/api/admin/POST/backups/[id]/download-encrypted/route");
    const res = await POST(
      new Request(`http://localhost:3456/api/admin/POST/backups/${BACKUP_ID}/download-encrypted`, {
        method: "POST",
        body: JSON.stringify({ passphrase: PASS }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ id: BACKUP_ID }) },
    );
    expect(res.status).toBe(200);
    const file = join(dir, "download.firstline-backup");
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));

    // Empty the tables in the copy, then restore them from the download.
    const before: Record<string, string[]> = {};
    for (const t of TABLES) before[t] = await rows(sourceDb(), t);
    expect(before.notes.length).toBeGreaterThan(0);
    await onDb(target, async (c) => {
      for (const t of [...TABLES].reverse()) await c.query(`DELETE FROM "${t}" WHERE true`);
    });
    for (const t of TABLES) expect(await rows(target, t)).toEqual([]);

    const out = join(dir, "result.json");
    const args = { mode: "reference", file, passphrase: PASS, selectedTables: TABLES, conflictStrategy: "skip" };
    const run = spawnSync(process.execPath, [RUNNER, JSON.stringify(args), out], {
      cwd: WEB_ROOT,
      env: { ...process.env, DATABASE_URL: urlFor(target) },
      encoding: "utf-8",
    });
    expect(run.status).toBe(0);
    const result = JSON.parse(readFileSync(out, "utf-8"));
    expect(result.error).toBeUndefined();

    for (const t of TABLES) expect({ table: t, rows: await rows(target, t) }).toEqual({ table: t, rows: before[t] });
  }, 60_000);
});
