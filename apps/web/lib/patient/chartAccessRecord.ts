// apps/web/lib/patient/chartAccessRecord.ts
//
// Writes and reads the record of chart access (db/schema/chartAccess.ts; what is recorded and
// why: @firstline/shared/care-team chart-access-record.ts).
//
// A failed write never fails the read it records: the error is logged (ids only) and the
// chart still opens. Opens (and changes) of the same chart by the same person from the same
// place within CHART_OPEN_REPEAT_MINUTES count once; requests that arrive together (a chart
// screen reading its parts at the same moment) share one write. A phone's queued open carries
// its own id, so a resend is recorded once.
//
// recordChartUse is what the shared chart checks call once the chart rule let a request
// through (lib/patient/chartAccessDb.ts, lib/clinical/access.ts and the helpers beside them):
// a read records an open, any other request a change. chartAccessRecording.guard.test.ts holds
// every route that applies the chart rule to it.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { chartAccessLog, organizationProfile } from "@/db/schema";
import {
  CHART_ACCESS_REPEAT_ACTIONS,
  CHART_OPEN_REPEAT_MINUTES,
  DEFAULT_CHART_ACCESS_RETENTION_DAYS,
  chartUseOfMethod,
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

/** True when this open or change repeats one recorded a few minutes ago (same person, chart, place). */
async function isRepeat(event: ChartAccessEvent, at: Date): Promise<boolean> {
  const since = new Date(at.getTime() - CHART_OPEN_REPEAT_MINUTES * 60_000);
  const [row] = await db
    .select({ id: chartAccessLog.id })
    .from(chartAccessLog)
    .where(
      and(
        eq(chartAccessLog.userId, event.userId),
        eq(chartAccessLog.patientId, event.patientId),
        eq(chartAccessLog.action, event.action),
        eq(chartAccessLog.source, event.source),
        gte(chartAccessLog.occurredAt, since),
      ),
    )
    .orderBy(desc(chartAccessLog.occurredAt))
    .limit(1);
  return !!row;
}

export type RecordOutcome = "recorded" | "repeat" | "failed";

/** Writes of counted-once actions running now in this process, by person, chart, action, place. */
const running = new Map<string, Promise<RecordOutcome>>();

/**
 * Record one access: "recorded", "repeat" (an open or change counted already, or a resend),
 * or "failed" (logged; the caller carries on).
 */
export async function recordChartAccess(event: ChartAccessEvent): Promise<RecordOutcome> {
  const countedOnce = CHART_ACCESS_REPEAT_ACTIONS.includes(event.action) && !event.clientEventId;
  if (!countedOnce) return writeChartAccess(event, false);
  const key = `${event.userId}|${event.patientId}|${event.action}|${event.source}`;
  const earlier = running.get(key);
  if (earlier) {
    const outcome = await earlier;
    return outcome === "failed" ? "failed" : "repeat";
  }
  const write = writeChartAccess(event, true).finally(() => running.delete(key));
  running.set(key, write);
  return write;
}

async function writeChartAccess(event: ChartAccessEvent, countedOnce: boolean): Promise<RecordOutcome> {
  try {
    const at = event.occurredAt ?? new Date();
    if (countedOnce && (await isRepeat(event, at))) {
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

/**
 * Record that the chart rule let `request` through to a part of this patient's chart: a read
 * (GET, HEAD) is an open, any other request a change, from the web or the phone
 * (requestSource). Counted once per person, chart and place within the repeat window. The
 * shared chart checks call it; a route calls it itself only where it applies the rule without
 * them (chartAccessRecording.guard.test.ts counts those). A failed write is logged and the
 * request carries on.
 */
export async function recordChartUse(
  userId: string,
  patientId: string,
  request: Request,
): Promise<RecordOutcome> {
  return recordChartAccess({
    userId,
    patientId,
    action: chartUseOfMethod(request.method),
    source: requestSource(request),
  });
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
