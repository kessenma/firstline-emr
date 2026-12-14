// lib/fhir/autosend/tick.ts
// One tick of automatic sending (Phase 6). STUB from the P6-0 contract: it answers "off" and
// does nothing. P6-A replaces the body (lease, scan, drain, one step of the Q112 run; phase file
// → Flow) and may add optional fields to TickDeps; callers pass only what they have.
//
// Callers: the internal tick route (P6-A, `from: "ticker"`) and the admin page's fallback route
// (P6-C, `from: "admin_page"`).

import type { JobsDb } from "../jobs/runner";
import type { TickAnswer } from "./api";
import { TICK_EVERY_MS, type TickSource } from "./types";

export interface TickDeps {
  /** Who is ticking; only the ticker moves `ticker_seen_at`. */
  from: TickSource;
  /** Defaults to the app database. */
  db?: JobsDb;
  /** Defaults to the real clock. */
  now?: () => Date;
  /** Defaults to TICK_BUDGET_MS. */
  budgetMs?: number;
  /** The server's own address (MapperContext), as job steps get it. */
  serverUrl?: string;
}

export async function runTick(deps: TickDeps): Promise<TickAnswer> {
  void deps;
  return { state: "off", waiting: 0, sentThisTick: 0, nextInMs: TICK_EVERY_MS };
}
