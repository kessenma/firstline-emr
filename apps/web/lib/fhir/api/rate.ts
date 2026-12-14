// lib/fhir/api/rate.ts
//
// The per-client request budget of the FHIR API (RD12, Q137): 300 requests a minute, bursts of 60.
// A token bucket on the client row (`rate_tokens`, `rate_at`), taken by ONE conditional
// `UPDATE … RETURNING`, so two web containers share the budget and concurrent requests can't both
// take the last token (Postgres re-checks the WHERE on the newest row version). The arithmetic is
// `takeRequest` in rules.ts; this is the same in SQL, tested against it.
//
// Wiring (lead, guard.ts): `guardHooks.rate = takeRateBudget`.

import { sql } from "drizzle-orm";
import { RATE_BURST, RATE_PER_MIN } from "./constants";
import type { GuardDb } from "./guard";
import { takeRequest } from "./rules";

export interface RateLimits {
  perMin: number;
  burst: number;
}

const DEFAULT_LIMITS: RateLimits = { perMin: RATE_PER_MIN, burst: RATE_BURST };

/**
 * Takes one request from the client's budget. Null when allowed (and `last_used_at` is set);
 * `{ retryAfterS }` when the bucket is empty. A client row that no longer exists is let through
 * (the guard has just read it; a revoke between the two queries is caught on the next request).
 */
export async function takeRateBudget(
  args: { db: GuardDb; clientId: string; now: Date },
  limits: RateLimits = DEFAULT_LIMITS,
): Promise<{ retryAfterS: number } | null> {
  const { db, clientId, now } = args;
  const at = now.toISOString();
  const perMs = limits.perMin / 60_000;
  // Tokens available now: refilled since rate_at (a full bucket when never counted), capped at
  // the burst. A clock behind rate_at (another container's) refills nothing.
  const available = sql`LEAST(${limits.burst}::float8, CASE WHEN rate_at IS NULL THEN ${limits.burst}::float8
      ELSE rate_tokens + GREATEST(0, EXTRACT(EPOCH FROM (${at}::timestamptz - rate_at)) * 1000) * ${perMs}::float8 END)`;
  const taken = await db.execute(sql`
    UPDATE fhir_api_clients
    SET rate_tokens = ${available} - 1,
        rate_at = GREATEST(COALESCE(rate_at, ${at}::timestamptz), ${at}::timestamptz),
        last_used_at = ${at}::timestamptz
    WHERE id = ${clientId} AND ${available} >= 1
    RETURNING rate_tokens`);
  if ((taken.rows as unknown[]).length) return null;

  const state = await db.execute(
    sql`SELECT rate_tokens, rate_at FROM fhir_api_clients WHERE id = ${clientId}`,
  );
  const row = (state.rows as Array<{ rate_tokens: number | string; rate_at: Date | string | null }>)[0];
  if (!row) return null;
  const decision = takeRequest(
    { tokens: Number(row.rate_tokens), at: row.rate_at ? new Date(row.rate_at) : null },
    now,
    limits,
  );
  return { retryAfterS: decision.retryAfterS ?? 1 };
}
