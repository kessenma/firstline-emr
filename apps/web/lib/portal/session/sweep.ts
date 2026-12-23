// apps/web/lib/portal/session/sweep.ts
//
// Clears what sign-in leaves behind (README → Data model, "Ends with"): links, pairings and
// wrong-code attempts once they are a day past use, and sessions 30 days after they ended or ran
// out. Phase 6's tick route will call it; until then nothing does on its own, and the tables stay
// small because every row has a short life and the live indexes ignore old rows.

import { getPool } from "@/db/connection";

export const SWEEP_AFTER_HOURS = 24;
export const SWEEP_SESSIONS_AFTER_DAYS = 30;

export interface SweepResult {
  links: number;
  pairings: number;
  attempts: number;
  sessions: number;
}

export async function sweepPortalSignIn(): Promise<SweepResult> {
  const pool = getPool();
  const hours = SWEEP_AFTER_HOURS;
  const links = await pool.query(
    `delete from portal_signin_links
      where greatest(expires_at, coalesce(used_at, expires_at), coalesce(revoked_at, expires_at))
            < now() - make_interval(hours => $1)`,
    [hours],
  );
  const pairings = await pool.query(
    `delete from portal_pairings where expires_at < now() - make_interval(hours => $1)`,
    [hours],
  );
  const attempts = await pool.query(
    `delete from portal_code_attempts where at < now() - make_interval(hours => $1)`,
    [hours],
  );
  const sessions = await pool.query(
    `delete from portal_sessions
      where coalesce(ended_at, expires_at) < now() - make_interval(days => $1)`,
    [SWEEP_SESSIONS_AFTER_DAYS],
  );
  return {
    links: links.rowCount ?? 0,
    pairings: pairings.rowCount ?? 0,
    attempts: attempts.rowCount ?? 0,
    sessions: sessions.rowCount ?? 0,
  };
}
