// apps/web/lib/storage/encryption/lock.db.test.ts
//
// One container at a time runs the background job: against a real PostgreSQL, a second
// taker gets nothing while the first holds the lock, gets it once it is released, and gets
// it when the first one's connection drops (a container that stopped). Runs only with
// STORAGE_JOB_TEST_DATABASE_URL set (a scratch database; nothing is written to it).

import { afterAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { tryJobLock } from "./lock";

const url = process.env.STORAGE_JOB_TEST_DATABASE_URL;

describe.skipIf(!url)("the job lock (PostgreSQL)", () => {
  const pool = new Pool({ connectionString: url, max: 4 });
  const connect = async () => (await pool.connect()) as never;
  afterAll(async () => {
    await pool.end();
  });

  test("one holder at a time; released, the next one gets it", async () => {
    const first = await tryJobLock(connect);
    expect(first).not.toBeNull();
    expect(await first!.held()).toBe(true);
    expect(await tryJobLock(connect)).toBeNull();
    await first!.release();
    expect(await first!.held()).toBe(false);
    const second = await tryJobLock(connect);
    expect(second).not.toBeNull();
    await second!.release();
  });

  test("a holder whose connection drops loses the lock, and another takes it", async () => {
    const other = new Pool({ connectionString: url, max: 1 });
    const first = await tryJobLock(async () => (await other.connect()) as never);
    expect(first).not.toBeNull();
    // The container stops: every connection it had closes.
    const pid = (await pool.query("select pid from pg_locks where locktype = 'advisory' and granted limit 1")).rows[0]?.pid;
    expect(pid).toBeDefined();
    await pool.query("select pg_terminate_backend($1)", [pid]);
    await new Promise((r) => setTimeout(r, 200));
    expect(await first!.held()).toBe(false);
    const second = await tryJobLock(connect);
    expect(second).not.toBeNull();
    await second!.release();
    await first!.release();
    await other.end().catch(() => {});
  });
});
