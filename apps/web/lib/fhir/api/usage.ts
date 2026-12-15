// lib/fhir/api/usage.ts
//
// Usage counts of the FHIR API (RD13, Q133): one upsert per request into `fhir_api_usage`, keyed by
// client, hour (UTC), interaction and resource type: requests, resources returned, refusals by
// reason. Counts only: no patient id, record id, parameter value or content is ever stored.
//
// The one usage counter: the guard's usage hook (`countUsage`, wired in handlers.ts) and the token
// route (`recordUsage`) both write through it, so refusals are counted the same way everywhere
// (a refused request adds to `requests` and to its reason). The bulk sweep calls `sweepUsage` to
// drop rows older than USAGE_KEEP_DAYS, and the token route calls `maybeSweepUsage` (at most once
// a minute per process), so a client that never exports doesn't keep old counts (P7-USAGE-SWEEP).

import { sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import { USAGE_KEEP_DAYS } from "./constants";
import type { UsageEvent } from "./guard";
import { usageHour } from "./rules";
import { API_RESOURCE_TYPES, REFUSAL_REASONS } from "./types";

type UsageDb = Pick<typeof appDb, "execute">;

const TYPES = new Set<string>(API_RESOURCE_TYPES);
const REASONS = new Set<string>(REFUSAL_REASONS);

/** The `resource_type` column value: a known type, else "-" (never free text from a request). */
export function usageResourceType(type: string | null): string {
  return type && TYPES.has(type) ? type : "-";
}

/** Adds one request to its hour's row. */
export async function recordUsage(db: UsageDb, event: UsageEvent): Promise<void> {
  const hour = usageHour(event.at).toISOString();
  const type = usageResourceType(event.resourceType);
  const reason = event.refused && REASONS.has(event.refused) ? event.refused : null;
  const resources = Math.max(0, Math.trunc(event.resources || 0));
  const refused = reason ? JSON.stringify({ [reason]: 1 }) : "{}";
  await db.execute(sql`
    INSERT INTO fhir_api_usage (client_id, hour, interaction, resource_type, requests, resources, refused)
    VALUES (${event.clientId}, ${hour}::timestamptz, ${event.interaction}, ${type}, 1, ${resources}, ${refused}::jsonb)
    ON CONFLICT (client_id, hour, interaction, resource_type) DO UPDATE SET
      requests = fhir_api_usage.requests + 1,
      resources = fhir_api_usage.resources + EXCLUDED.resources,
      refused = CASE WHEN ${reason}::text IS NULL THEN fhir_api_usage.refused
        ELSE jsonb_set(fhir_api_usage.refused, ARRAY[${reason}::text],
          to_jsonb(COALESCE((fhir_api_usage.refused ->> ${reason}::text)::int, 0) + 1)) END`);
}

/** The guard's usage hook, on the app database. */
export async function countUsage(event: UsageEvent): Promise<void> {
  await recordUsage(appDb, event);
}

/** Deletes up to `limit` usage rows older than USAGE_KEEP_DAYS; returns how many. */
export async function sweepUsage(db: UsageDb, now: Date, limit = 1000): Promise<number> {
  const cutoff = new Date(now.getTime() - USAGE_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const result = await db.execute(sql`
    DELETE FROM fhir_api_usage WHERE ctid IN (
      SELECT ctid FROM fhir_api_usage WHERE hour < ${cutoff}::timestamptz LIMIT ${limit})`);
  return result.rowCount ?? 0;
}

// ── Throttled sweep for the token route (per process) ──

const USAGE_SWEEP_EVERY_MS = 60_000;
let lastUsageSweep = 0;
let usageSweepRunning: Promise<unknown> | null = null;

/**
 * Runs `sweepUsage` when the last run in this process was over a minute ago (the bulk sweep's
 * pace). Never throws: a failed sweep is logged without detail and tried again a minute later.
 */
export async function maybeSweepUsage(db: UsageDb, now: Date, sweep: typeof sweepUsage = sweepUsage): Promise<void> {
  if (usageSweepRunning || now.getTime() - lastUsageSweep < USAGE_SWEEP_EVERY_MS) return;
  lastUsageSweep = now.getTime();
  usageSweepRunning = (async () => {
    try {
      await sweep(db, now);
    } catch (err) {
      console.error("[fhir-api] usage sweep failed:", err instanceof Error ? err.name : "error");
    } finally {
      usageSweepRunning = null;
    }
  })();
  await usageSweepRunning;
}

/** Tests: forget when the last usage sweep ran. */
export function resetUsageSweepThrottle(): void {
  lastUsageSweep = 0;
}
