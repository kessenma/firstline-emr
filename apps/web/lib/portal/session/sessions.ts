// apps/web/lib/portal/session/sessions.ts
//
// Portal sessions (docs/features/patient-portal/contract.md → Session cookie; ported from
// spikes/patient-portal/001-signin). A session row holds the hash of the cookie value, the
// patient and chat it was made for, the device label and its own idle length; the absolute end
// (`expires_at`) is fixed at sign-in. Both lengths come from the patient's mission settings, or
// the organization's, clamped to SESSION_BOUNDS (D16).
//
// Ending is always an UPDATE that sets `ended_at` and `end_reason` once (`where ended_at is
// null`), so the first reason wins and an ended session never comes back.

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { getPool } from "@/db/connection";
import { patients } from "@/db/schema/patients";
import { portalMissionSettings, portalSessions, portalSettings } from "@/db/schema/patientPortal";
import { resolveSessionLengths, type SessionEndReason } from "@firstline/shared/patient-portal";
import { hashToken, isUuid, newToken } from "./tokens";

export interface SessionLengths {
  idleMinutes: number;
  maxHours: number;
}

/** The session lengths that apply to this patient now (mission's, else organization's). */
export async function sessionLengthsFor(patientId: string): Promise<SessionLengths> {
  const rows = await db
    .select({
      missionIdle: portalMissionSettings.idleMinutes,
      missionMax: portalMissionSettings.maxHours,
      orgIdle: portalSettings.idleMinutes,
      orgMax: portalSettings.maxHours,
    })
    .from(patients)
    .leftJoin(portalMissionSettings, eq(portalMissionSettings.missionId, patients.missionId))
    .leftJoin(portalSettings, sql`${portalSettings.id} = 'org'`)
    .where(eq(patients.id, patientId))
    .limit(1);
  const row = rows[0];
  return resolveSessionLengths(
    row ? { idleMinutes: row.orgIdle, maxHours: row.orgMax } : null,
    row ? { idleMinutes: row.missionIdle, maxHours: row.missionMax } : null,
  );
}

export interface StartedSession {
  /** The cookie value. Never stored. */
  token: string;
  sessionId: string;
  idleMinutes: number;
  maxHours: number;
  expiresAt: Date;
}

/** Starts a session for a patient who just proved themselves through `chatId`. */
export async function startSession(input: {
  patientId: string;
  chatId: string;
  deviceLabel: string;
}): Promise<StartedSession> {
  const lengths = await sessionLengthsFor(input.patientId);
  const token = newToken();
  const [row] = await db
    .insert(portalSessions)
    .values({
      tokenHash: hashToken(token),
      patientId: input.patientId,
      chatId: input.chatId,
      deviceLabel: input.deviceLabel.slice(0, 80),
      idleMinutes: lengths.idleMinutes,
      expiresAt: sql`now() + make_interval(hours => ${lengths.maxHours})`,
    })
    .returning({ id: portalSessions.id, expiresAt: portalSessions.expiresAt });
  return {
    token,
    sessionId: row!.id,
    idleMinutes: lengths.idleMinutes,
    maxHours: lengths.maxHours,
    expiresAt: row!.expiresAt,
  };
}

/** Ends one session. True when this call ended it (false: unknown or already ended). */
export async function endSession(sessionId: string, reason: SessionEndReason): Promise<boolean> {
  if (!isUuid(sessionId)) return false;
  const { rowCount } = await getPool().query(
    `update portal_sessions set ended_at = now(), end_reason = $2
      where id = $1 and ended_at is null`,
    [sessionId, reason],
  );
  return (rowCount ?? 0) === 1;
}

/** Ends every live session of a patient ("sign out everywhere", a mode change). Returns how many. */
export async function endPatientSessions(patientId: string, reason: SessionEndReason): Promise<number> {
  if (!isUuid(patientId)) return 0;
  const { rowCount } = await getPool().query(
    `update portal_sessions set ended_at = now(), end_reason = $2
      where patient_id = $1 and ended_at is null`,
    [patientId, reason],
  );
  return rowCount ?? 0;
}

/**
 * Ends everything that could still sign this patient in: live sessions, unused links and open
 * pairings. Used when the patient's Telegram chat changes (`relinked`): the old chat's proof
 * no longer counts (README → Edge cases, "Patient relinked to another Telegram chat").
 */
export async function endPortalSignIn(
  patientId: string,
  reason: SessionEndReason,
): Promise<{ sessions: number; links: number; pairings: number }> {
  if (!isUuid(patientId)) return { sessions: 0, links: 0, pairings: 0 };
  const pool = getPool();
  const sessions = await endPatientSessions(patientId, reason);
  const links = await pool.query(
    `update portal_signin_links set revoked_at = now()
      where patient_id = $1 and used_at is null and revoked_at is null`,
    [patientId],
  );
  const pairings = await pool.query(
    `update portal_pairings set status = 'expired'
      where patient_id = $1 and status in ('claimed', 'approved')`,
    [patientId],
  );
  return { sessions, links: links.rowCount ?? 0, pairings: pairings.rowCount ?? 0 };
}
