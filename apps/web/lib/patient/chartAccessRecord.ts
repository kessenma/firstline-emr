// apps/web/lib/patient/chartAccessRecord.ts
//
// Writes and reads the record of chart access (db/schema/chartAccess.ts; what is recorded and
// why: @firstline/shared/care-team chart-access-record.ts).
//
// A failed write never fails the read it records: the error is logged (ids only) and the
// chart still opens. Opens of the same chart by the same person from the same place within
// CHART_OPEN_REPEAT_MINUTES count once. A phone's queued open carries its own id, so a resend
// is recorded once.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { chartAccessLog, organizationProfile } from "@/db/schema";
import {
  CHART_OPEN_REPEAT_MINUTES,
  DEFAULT_CHART_ACCESS_RETENTION_DAYS,
  type ChartAccessAction,
  type ChartAccessSource,
} from "@firstline/shared/care-team";

export interface ChartAccessEvent {
  userId: string;
  patientId: string;
  action: ChartAccessAction;
  source: ChartAccessSource;
  reason?: string | null;
  occurredAt?: Date;
  /** The phone's id for a queued open (dedupes resends). */
  clientEventId?: string | null;
}

/** Where a request came from: a Bearer token is the phone, a cookie the web. */
export function requestSource(request: Request): ChartAccessSource {
  const auth = request.headers.get("authorization") ?? "";
  return /^bearer\s+/i.test(auth) ? "phone" : "web";
}

/** True when this open repeats one recorded a few minutes ago (same person, chart, place). */
async function isRepeatOpen(event: ChartAccessEvent, at: Date): Promise<boolean> {
  const since = new Date(at.getTime() - CHART_OPEN_REPEAT_MINUTES * 60_000);
  const [row] = await db
    .select({ id: chartAccessLog.id })
    .from(chartAccessLog)
    .where(
      and(
        eq(chartAccessLog.userId, event.userId),
        eq(chartAccessLog.patientId, event.patientId),
        eq(chartAccessLog.action, "open"),
        eq(chartAccessLog.source, event.source),
        gte(chartAccessLog.occurredAt, since),
      ),
    )
    .orderBy(desc(chartAccessLog.occurredAt))
    .limit(1);
  return !!row;
}

export type RecordOutcome = "recorded" | "repeat" | "failed";

/**
 * Record one access: "recorded", "repeat" (an open counted already, or a resend), or "failed"
 * (logged; the caller carries on).
 */
export async function recordChartAccess(event: ChartAccessEvent): Promise<RecordOutcome> {
  try {
    const at = event.occurredAt ?? new Date();
    if (event.action === "open" && !event.clientEventId && (await isRepeatOpen(event, at))) {
      return "repeat";
    }
    const rows = await db
      .insert(chartAccessLog)
      .values({
        userId: event.userId,
        patientId: event.patientId,
        action: event.action,
        source: event.source,
        reason: event.reason ?? null,
        occurredAt: at,
        clientEventId: event.clientEventId ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: chartAccessLog.id });
    void purgeExpiredChartAccessSoon();
    return rows.length > 0 ? "recorded" : "repeat";
  } catch (error) {
    console.error("[chart-access] could not record", {
      action: event.action,
      source: event.source,
      patientId: event.patientId,
      userId: event.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}

/** The organization's retention in days (DEFAULT_CHART_ACCESS_RETENTION_DAYS when unset). */
export async function chartAccessRetentionDays(): Promise<number> {
  const [row] = await db
    .select({ days: organizationProfile.chartAccessRetentionDays })
    .from(organizationProfile)
    .limit(1);
  const days = row?.days;
  return typeof days === "number" && days > 0 ? days : DEFAULT_CHART_ACCESS_RETENTION_DAYS;
}

/**
 * Remove rows older than the retention. The table refuses deletes unless the transaction
 * says it is this sweep (firstline.chart_access_purge). Returns the number removed.
 */
export async function purgeExpiredChartAccess(now = new Date()): Promise<number> {
  const days = await chartAccessRetentionDays();
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('firstline.chart_access_purge', 'on', true)`);
    const removed = await tx
      .delete(chartAccessLog)
      .where(sql`${chartAccessLog.occurredAt} < ${cutoff}`)
      .returning({ id: chartAccessLog.id });
    return removed.length;
  });
}

const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
let lastSweep = 0;

/** Run the retention sweep at most once a day per server process (there is no scheduler). */
export async function purgeExpiredChartAccessSoon(now = Date.now()): Promise<void> {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  try {
    const removed = await purgeExpiredChartAccess(new Date(now));
    if (removed > 0) console.log(`[chart-access] retention removed ${removed} rows`);
  } catch (error) {
    console.error("[chart-access] retention sweep failed", error instanceof Error ? error.message : error);
  }
}
