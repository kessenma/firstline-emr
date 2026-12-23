// apps/web/lib/portal/session/pairing.ts
//
// Sign-in B, another device (README → Flows → "Sign-in B"; ported from spike 001). The browser
// gets a 6-digit code and a secret only it holds (an HttpOnly cookie); the patient types the
// code to the bot (or scans the QR); the bot asks "Sign in on <device>?"; Yes approves; the
// waiting browser polls and gets a session once.
//
// Codes are plain (5 minutes, unique among live pairings by a partial unique index); the browser
// secret is stored as a hash. Wrong codes count per chat: 5 in 15 minutes and the chat waits.

import { getPool } from "@/db/connection";
import { PORTAL_TIMINGS } from "@firstline/shared/patient-portal";
import { maySignInThrough } from "./access";
import { startSession, type StartedSession } from "./sessions";
import { drawPairingCode, hashToken, isChatId, isTokenShape, isUuid, newToken, sameHash } from "./tokens";

const LIVE_CODE_INDEX = "portal_pairings_live_code_idx";

export interface StartedPairing {
  pairingId: string;
  code: string;
  /** Goes into this browser's cookie only. Never stored. */
  browserSecret: string;
  expiresAt: Date;
}

/** Browser: start a pairing. Draws again when a code is taken by another live pairing. */
export async function startPairing(deviceLabel: string): Promise<StartedPairing> {
  const pool = getPool();
  // Free the codes of pairings that ran out, so the unique index holds only live ones.
  await pool.query(
    `update portal_pairings set status = 'expired'
      where status in ('pending', 'claimed') and expires_at <= now()`,
  );
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = drawPairingCode();
    const browserSecret = newToken();
    try {
      const { rows } = await pool.query<{ id: string; expires_at: Date }>(
        `insert into portal_pairings (code, browser_secret_hash, device_label, expires_at)
         values ($1, $2, $3, now() + make_interval(mins => $4))
         returning id, expires_at`,
        [code, hashToken(browserSecret), deviceLabel.slice(0, 80), PORTAL_TIMINGS.pairingTtlMin],
      );
      return { pairingId: rows[0]!.id, code, browserSecret, expiresAt: rows[0]!.expires_at };
    } catch (error) {
      const e = error as { code?: string; constraint?: string };
      if (e?.code === "23505" && e.constraint === LIVE_CODE_INDEX) continue;
      throw error;
    }
  }
  throw new Error("could not draw a free pairing code");
}

/** Wrong codes this chat typed in the current window. */
async function badCodesInWindow(chatId: string): Promise<number> {
  const { rows } = await getPool().query<{ n: number }>(
    `select count(*)::int as n from portal_code_attempts
      where chat_id = $1 and at > now() - make_interval(mins => $2)`,
    [chatId, PORTAL_TIMINGS.badCodeWindowMin],
  );
  return rows[0]?.n ?? 0;
}

export type PairingClaim =
  | { ok: true; pairingId: string; deviceLabel: string }
  | { ok: false; reason: "bad_code" | "too_many" };

/**
 * Bot side: a linked chat that may use the portal typed a code (already normalized). Claims the
 * live pairing with that code for this chat and patient, or counts a wrong code.
 */
export async function claimPairingCode(chatId: string, patientId: string, code: string): Promise<PairingClaim> {
  if (!isChatId(chatId) || !isUuid(patientId)) return { ok: false, reason: "bad_code" };
  if ((await badCodesInWindow(chatId)) >= PORTAL_TIMINGS.maxBadCodes) return { ok: false, reason: "too_many" };
  const pool = getPool();
  const { rows } = await pool.query<{ id: string; device_label: string }>(
    `update portal_pairings set chat_id = $1, patient_id = $2, status = 'claimed'
      where code = $3 and status = 'pending' and expires_at > now()
      returning id, device_label`,
    [chatId, patientId, /^[0-9]{6}$/.test(code) ? code : "-"],
  );
  if (rows.length !== 1) {
    await pool.query(`insert into portal_code_attempts (chat_id) values ($1)`, [chatId]);
    return { ok: false, reason: "bad_code" };
  }
  return { ok: true, pairingId: rows[0]!.id, deviceLabel: rows[0]!.device_label };
}

/**
 * Bot side: Yes or No under "Sign in on <device>?". Only the chat that claimed the pairing may
 * answer, once, while it is live. Returns the device label when this answer counted.
 */
export async function answerPairing(
  chatId: string,
  pairingId: string,
  approve: boolean,
): Promise<{ deviceLabel: string } | null> {
  if (!isChatId(chatId) || !isUuid(pairingId)) return null;
  const { rows } = await getPool().query<{ device_label: string }>(
    `update portal_pairings set status = $3
      where id = $1 and chat_id = $2 and status = 'claimed' and expires_at > now()
      returning device_label`,
    [pairingId, chatId, approve ? "approved" : "denied"],
  );
  return rows.length === 1 ? { deviceLabel: rows[0]!.device_label } : null;
}

export type PairingPoll =
  | { status: "waiting" | "denied" | "expired" | "gone" }
  | { status: "signed_in"; session: StartedSession; patientId: string }
  | { status: "not_found" };

/** How long after its end an approved pairing may still be collected by its browser. */
const COLLECT_GRACE_MIN = 1;

/**
 * Browser polls. A session comes out exactly once, and only to the browser holding the secret.
 * `not_found`: approved, but the patient may no longer use the portal.
 */
export async function pollPairing(pairingId: unknown, browserSecret: unknown): Promise<PairingPoll> {
  if (!isUuid(pairingId) || !isTokenShape(browserSecret)) return { status: "gone" };
  const pool = getPool();
  const { rows } = await pool.query<{
    status: string;
    browser_secret_hash: string;
    expired: boolean;
  }>(
    `select status, browser_secret_hash, expires_at <= now() as expired
       from portal_pairings where id = $1`,
    [pairingId],
  );
  const row = rows[0];
  if (!row || !sameHash(row.browser_secret_hash, hashToken(browserSecret))) return { status: "gone" };
  if (row.status === "denied") return { status: "denied" };
  if (row.status === "approved") {
    const done = await pool.query<{ patient_id: string; chat_id: string; device_label: string }>(
      `update portal_pairings set status = 'done'
        where id = $1 and status = 'approved'
          and expires_at > now() - make_interval(mins => $2)
        returning patient_id, chat_id, device_label`,
      [pairingId, COLLECT_GRACE_MIN],
    );
    const pairing = done.rows[0];
    if (!pairing) return { status: row.expired ? "expired" : "gone" };
    if (!(await maySignInThrough(pairing.patient_id, pairing.chat_id))) return { status: "not_found" };
    const session = await startSession({
      patientId: pairing.patient_id,
      chatId: pairing.chat_id,
      deviceLabel: pairing.device_label,
    });
    return { status: "signed_in", session, patientId: pairing.patient_id };
  }
  if (row.status === "done") return { status: "gone" };
  if (row.expired || row.status === "expired") return { status: "expired" };
  return { status: "waiting" };
}
