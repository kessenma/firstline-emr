// apps/web/lib/portal/session/read.ts
//
// The one reader of the portal cookie (docs/features/patient-portal/contract.md → Session
// cookie). Every route under app/api/portal/ calls requirePortalSession (portalCallerChecks.test.ts
// fails otherwise); portal pages use portalSessionFromCookies. A request counts as use: it slides
// `last_seen_at` and stamps `portal_patient_state.last_opened_at`.
//
// In order: no cookie, unknown token → signed out; ended → its reason; past `expires_at` →
// `max_age`; idle past the session's own length → `idle`; the patient's chat changed →
// `relinked`; the patient may no longer use the portal → `mode_changed` (the feature's only off
// switch, D19). The last four end the row as they find it.
//
// Never reads the staff session or a Bearer token.

import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "@/db/connection";
import type { PortalErrorBody, PatientChannel, PortalMode, SessionEndReason } from "@firstline/shared/patient-portal";
import { SESSION_END_REASONS } from "@firstline/shared/patient-portal";
import { portalAccessFor } from "./access";
import { endSession } from "./sessions";
import { readSessionToken, readSessionTokenFromRequest, type CookieReader } from "./cookie";
import { hashToken } from "./tokens";

export interface PortalSession {
  sessionId: string;
  patientId: string;
  chatId: string;
  deviceLabel: string;
  /** "Just for now" language of this sign-in (Phase 5), as stored. */
  language: string | null;
  idleMinutes: number;
  createdAt: Date;
  expiresAt: Date;
  channel: PatientChannel;
  mode: PortalMode;
}

export type PortalSessionCheck =
  | { ok: true; session: PortalSession }
  | { ok: false; reason: SessionEndReason | null };

function toReason(value: unknown): SessionEndReason | null {
  return typeof value === "string" && (SESSION_END_REASONS as readonly string[]).includes(value)
    ? (value as SessionEndReason)
    : null;
}

/** End a session found past one of its limits; the first reason stored wins. */
async function endAs(tokenHash: string, reason: SessionEndReason): Promise<SessionEndReason> {
  const { rows } = await getPool().query<{ end_reason: string | null }>(
    `update portal_sessions set ended_at = coalesce(ended_at, now()),
                                end_reason = coalesce(end_reason, $2)
      where token_hash = $1
      returning end_reason`,
    [tokenHash, reason],
  );
  return toReason(rows[0]?.end_reason) ?? reason;
}

/** Checks a session token and, when it is live, counts this request as use. */
export async function checkPortalSession(token: string | null): Promise<PortalSessionCheck> {
  if (!token) return { ok: false, reason: null };
  const tokenHash = hashToken(token);
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    patient_id: string;
    chat_id: string;
    device_label: string;
    language: string | null;
    idle_minutes: number;
    created_at: Date;
    expires_at: Date;
    patient_chat: string | null;
  }>(
    `update portal_sessions s set last_seen_at = now()
       from patients p
      where s.token_hash = $1 and p.id = s.patient_id
        and s.ended_at is null and s.expires_at > now()
        and s.last_seen_at > now() - make_interval(mins => s.idle_minutes)
      returning s.id, s.patient_id, s.chat_id, s.device_label, s.language, s.idle_minutes,
                s.created_at, s.expires_at, p.telegram_chat_id as patient_chat`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) {
    const found = await pool.query<{ ended: boolean; end_reason: string | null; past_max: boolean }>(
      `select ended_at is not null as ended, end_reason, expires_at <= now() as past_max
         from portal_sessions where token_hash = $1`,
      [tokenHash],
    );
    const s = found.rows[0];
    if (!s) return { ok: false, reason: null };
    if (s.ended) return { ok: false, reason: toReason(s.end_reason) };
    return { ok: false, reason: await endAs(tokenHash, s.past_max ? "max_age" : "idle") };
  }
  if ((row.patient_chat ?? "").trim() !== row.chat_id) {
    await endSession(row.id, "relinked");
    return { ok: false, reason: "relinked" };
  }
  const access = await portalAccessFor(row.patient_id);
  if (!access.allowed) {
    await endSession(row.id, "mode_changed");
    return { ok: false, reason: "mode_changed" };
  }
  try {
    await pool.query(
      `insert into portal_patient_state (patient_id, last_opened_at) values ($1, now())
       on conflict (patient_id) do update set last_opened_at = excluded.last_opened_at`,
      [row.patient_id],
    );
  } catch (error) {
    // The patient was deleted a moment ago (the session row went with it).
    if ((error as { code?: string })?.code === "23503") return { ok: false, reason: null };
    throw error;
  }
  return {
    ok: true,
    session: {
      sessionId: row.id,
      patientId: row.patient_id,
      chatId: row.chat_id,
      deviceLabel: row.device_label,
      language: row.language,
      idleMinutes: row.idle_minutes,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      channel: access.channel,
      mode: access.mode,
    },
  };
}

/** The 401 every portal route answers for a missing or ended session. */
export function signedOutResponse(reason: SessionEndReason | null): NextResponse<PortalErrorBody> {
  const body: PortalErrorBody = reason ? { code: "signed_out", reason } : { code: "signed_out" };
  return NextResponse.json(body, { status: 401, headers: { "Cache-Control": "no-store" } });
}

/**
 * For routes under app/api/portal/: the signed-in patient's session, or the 401 to answer.
 *
 *   const auth = await requirePortalSession(request);
 *   if (!auth.ok) return auth.response;
 */
export async function requirePortalSession(
  request: NextRequest,
): Promise<{ ok: true; session: PortalSession } | { ok: false; response: NextResponse<PortalErrorBody>; reason: SessionEndReason | null }> {
  const check = await checkPortalSession(readSessionTokenFromRequest(request));
  if (check.ok) return check;
  return { ok: false, response: signedOutResponse(check.reason), reason: check.reason };
}

/** For portal pages (server components): the same check through `cookies()`. */
export async function portalSessionFromCookies(jar: CookieReader): Promise<PortalSessionCheck> {
  return checkPortalSession(readSessionToken(jar));
}

export interface EndedSessionFacts {
  reason: SessionEndReason | null;
  idleMinutes: number;
  maxHours: number;
  patientId: string;
  /** False when the row is still live (the page should send the visitor back to /portal). */
  ended: boolean;
}

/**
 * For the signed-out page: what the cookie's session row says, without counting as use. Null
 * when there is no cookie or no such row.
 */
export async function peekPortalSession(jar: CookieReader): Promise<EndedSessionFacts | null> {
  const token = readSessionToken(jar);
  if (!token) return null;
  const { rows } = await getPool().query<{
    patient_id: string;
    idle_minutes: number;
    max_hours: number;
    end_reason: string | null;
    ended: boolean;
    past_max: boolean;
    idle: boolean;
  }>(
    `select patient_id, idle_minutes,
            greatest(1, round(extract(epoch from (expires_at - created_at)) / 3600))::int as max_hours,
            end_reason, ended_at is not null as ended, expires_at <= now() as past_max,
            last_seen_at <= now() - make_interval(mins => idle_minutes) as idle
       from portal_sessions where token_hash = $1`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  const reason = row.ended ? toReason(row.end_reason) : row.past_max ? "max_age" : row.idle ? "idle" : null;
  return {
    reason,
    idleMinutes: row.idle_minutes,
    maxHours: row.max_hours,
    patientId: row.patient_id,
    ended: row.ended || row.past_max || row.idle,
  };
}
