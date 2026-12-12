// apps/web/lib/server-config/runtime.ts
// Facts about the running server for the diagnostic report.
import os from "node:os";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ReportRuntime } from "./report";

async function scalar<T>(query: ReturnType<typeof sql>): Promise<T | null> {
  try {
    const res = (await db.execute(query)) as unknown as { rows?: Record<string, unknown>[] };
    const row = res.rows?.[0];
    return row ? (Object.values(row)[0] as T) : null;
  } catch {
    return null;
  }
}

export async function collectRuntime(): Promise<ReportRuntime> {
  const [postgres, migrations] = await Promise.all([
    scalar<string>(sql`show server_version`),
    scalar<string | number>(sql`select count(*) from drizzle.__drizzle_migrations`),
  ]);
  const mb = (n: number) => Math.round(n / 1024 / 1024);
  return {
    generatedAt: new Date(),
    address: process.env.NEXTAUTH_URL ?? null,
    node: process.version,
    postgres,
    migrations: migrations === null ? null : Number(migrations),
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: { total: mb(os.totalmem()), free: mb(os.freemem()) },
    processRssMb: mb(process.memoryUsage().rss),
  };
}
