// apps/web/lib/portal/session/links.ts
//
// Sign-in A, the one-time link from the bot (README → Flows → "Sign-in A"; ported from spike
// 001). The bot asks for a link, the patient taps it, the landing page POSTs the token from the
// URL fragment, and one atomic UPDATE claims it: 10 minutes, once, at most three live per
// patient (a fourth revokes the oldest). Only the token's hash is stored.

import { getPool } from "@/db/connection";
import { PORTAL_TIMINGS } from "@firstline/shared/patient-portal";
import { maySignInThrough } from "./access";
import { startSession, type StartedSession } from "./sessions";
import { hashToken, isTokenShape, newToken } from "./tokens";

/** Bot side: a new link token for this patient and chat. Revokes live links beyond the limit. */
export async function issueLink(patientId: string, chatId: string): Promise<string> {
  const token = newToken();
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into portal_signin_links (token_hash, patient_id, chat_id, expires_at)
       values ($1, $2, $3, now() + make_interval(mins => $4))`,
      [hashToken(token), patientId, chatId, PORTAL_TIMINGS.linkTtlMin],
    );
    // Keep at most maxLiveLinks unused links: revoke the older ones.
    await client.query(
      `update portal_signin_links set revoked_at = now()
        where id in (select id from portal_signin_links
                      where patient_id = $1 and used_at is null and revoked_at is null
                        and expires_at > now()
                      order by created_at desc, id desc offset $2)`,
      [patientId, PORTAL_TIMINGS.maxLiveLinks],
    );
    await client.query("commit");
    return token;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Claims a link: works once, only while it is live. Null when the token is wrong, used,
 * revoked or too old. Twenty racing browsers: exactly one gets the row.
 */
export async function claimLink(token: unknown): Promise<{ patientId: string; chatId: string } | null> {
  if (!isTokenShape(token)) return null;
  const { rows } = await getPool().query<{ patient_id: string; chat_id: string }>(
    `update portal_signin_links set used_at = now()
      where token_hash = $1 and used_at is null and revoked_at is null and expires_at > now()
      returning patient_id, chat_id`,
    [hashToken(token)],
  );
  if (rows.length !== 1) return null;
  return { patientId: rows[0]!.patient_id, chatId: rows[0]!.chat_id };
}

export type LinkSignIn =
  | { ok: true; session: StartedSession; patientId: string }
  | { ok: false; code: "link_not_usable" | "not_found" };

/**
 * The landing page's POST: swap a link for a session. `not_found` when the link was good but
 * the patient may no longer use the portal (mode switched, chat relinked) — the link is used up
 * either way.
 */
export async function signInWithLink(token: unknown, deviceLabel: string): Promise<LinkSignIn> {
  const link = await claimLink(token);
  if (!link) return { ok: false, code: "link_not_usable" };
  if (!(await maySignInThrough(link.patientId, link.chatId))) return { ok: false, code: "not_found" };
  const session = await startSession({ patientId: link.patientId, chatId: link.chatId, deviceLabel });
  return { ok: true, session, patientId: link.patientId };
}
