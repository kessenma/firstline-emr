// apps/web/scripts/scriptSessions.ts
//
// Short staff sessions for the local before/after scripts that sign their own session tokens
// (specialty-answers.ts, specialty-writes.ts). Every session token must name an open session
// (lib/sessions/, sessions plan Phase 1), so these scripts start one row per account they ask
// as, through their own database client, and end the rows when they finish. Local and
// rehearsal databases only, like the scripts themselves.
import type { Client } from "pg";

/** Start a session row for `userId` and answer its id (the token's `sessionId`). */
export async function startScriptSession(client: Client, userId: string, label: string): Promise<string> {
  const { rows } = await client.query(
    `insert into staff_sessions (user_id, kind, created_at, last_active_at, expires_at, device_label)
     values ($1, 'phone', now(), now(), now() + interval '2 hours', $2)
     returning id`,
    [userId, label.slice(0, 80)],
  );
  return String(rows[0].id);
}

/** End the rows this script started (signed out, as a sign-out would). */
export async function endScriptSessions(client: Client, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await client.query(
    `update staff_sessions set ended_at = now(), end_reason = 'signed_out'
      where id = any($1::uuid[]) and ended_at is null`,
    [ids],
  );
}
