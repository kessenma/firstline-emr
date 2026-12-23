// apps/web/lib/patient/chartSyncSweep.ts
//
// 24-hour looks end by time, and the end of a look writes nothing to the database, so the
// trigger that keeps patient_access current (db/migrations/chart_sync_scope.sql) never hears
// of it. chart_access_sweep() recomputes the pairs whose look time is up, which takes the chart
// off that doctor's phone at the next sync. The web server calls it once a minute, started by
// instrumentation.ts (and by GET /api/patient/chart-looks, in case that hook didn't run).

import { sql } from "drizzle-orm";
import { db } from "@/db";

export const CHART_SYNC_SWEEP_EVERY_MS = 60_000;

let failedBefore = false;

/** Run the sweep now. Returns how many (person, chart) pairs it looked at; 0 when it failed. */
export async function sweepEndedLooks(): Promise<number> {
  try {
    const result = await db.execute(sql`select chart_access_sweep() as n`);
    const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows) ?? [];
    const n = Number((rows[0] as { n?: unknown } | undefined)?.n ?? 0);
    failedBefore = false;
    return Number.isFinite(n) ? n : 0;
  } catch (error) {
    // Say it once, not every minute (a database without migration 0088 yet, or one that is down).
    if (!failedBefore) {
      console.error(
        "[chart-sync] could not end finished 24-hour looks:",
        error instanceof Error ? error.message : String(error),
      );
    }
    failedBefore = true;
    return 0;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Start the once-a-minute sweep (once per server process). */
export function startChartSyncSweep(): void {
  if (timer) return;
  timer = setInterval(() => {
    void sweepEndedLooks();
  }, CHART_SYNC_SWEEP_EVERY_MS);
  // Never keep a process alive just for this.
  timer.unref?.();
}
