// apps/web/lib/storage/encryption/lock.ts
//
// One web container at a time runs the background job: a PostgreSQL advisory lock, held on
// a connection of its own for as long as the job runs. Every container shares the
// database, and the lock goes away by itself when the container that held it stops (its
// connection closes), so a restart never leaves the job locked out. No table is needed.

export interface JobLock {
  /** False once the connection holding the lock is gone. */
  held(): Promise<boolean>;
  release(): Promise<void>;
}

/** The lock's name; Postgres turns it into the lock number (hashtext). */
export const JOB_LOCK_NAME = "firstline storage encryption job";

interface LockClient {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  release(error?: Error | boolean): void;
  on(event: "error", listener: (error: Error) => void): unknown;
}

/** Take the lock, or null when another container holds it. */
export async function tryJobLock(connect?: () => Promise<LockClient>): Promise<JobLock | null> {
  const open =
    connect ??
    (async () => {
      const { getPool } = await import("@/db/connection");
      return (await getPool().connect()) as unknown as LockClient;
    });
  const client = await open();
  let lost = false;
  client.on("error", () => {
    lost = true;
  });
  try {
    const res = await client.query("select pg_try_advisory_lock(hashtext($1)) as ok", [JOB_LOCK_NAME]);
    if (res.rows[0]?.ok !== true) {
      client.release();
      return null;
    }
  } catch (error) {
    client.release(true);
    throw error;
  }
  let released = false;
  return {
    async held() {
      if (lost || released) return false;
      try {
        await client.query("select 1");
        return true;
      } catch {
        lost = true;
        return false;
      }
    },
    async release() {
      if (released) return;
      released = true;
      if (!lost) {
        await client.query("select pg_advisory_unlock(hashtext($1))", [JOB_LOCK_NAME]).catch(() => {
          lost = true;
        });
      }
      client.release(lost ? true : undefined);
    },
  };
}
