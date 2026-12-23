// apps/web/lib/portal/me.ts
//
// What the portal's Me page shows (GET /api/portal/me → PortalMe, contract → Patient portal API,
// Phase 5): the patient's details (read only until Phase 9), the devices signed in (this one
// first), whether Telegram notices reach them, and who can read the messages (the care team).
// Plus the one write Me has besides language and channel: signing out one other device.

import { getPool } from "@/db/connection";
import type { PortalMe } from "@firstline/shared/patient-portal";
import { dobToDateOnly, formatPatientPhone } from "@firstline/shared/patient-utils";
import type { PortalSession } from "@/lib/portal/session/read";
import { isUuid } from "@/lib/portal/session/tokens";

/** Care team roles in the order the page lists them. */
const ROLE_ORDER = ["surgeon", "consulting", "assistant", "triage", "coordinator"];

/** The devices list: this sign-in first, then the most recently used. Pure, for tests. */
export function orderDevices<T extends { current: boolean; lastSeenAt: string }>(devices: T[]): T[] {
  return [...devices].sort((a, b) =>
    a.current !== b.current ? (a.current ? -1 : 1) : b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
}

export async function readPortalMe(session: PortalSession): Promise<PortalMe | null> {
  const pool = getPool();
  const [patient, sessions, state, team] = await Promise.all([
    pool.query<{
      first_name: string | null;
      last_name: string | null;
      dob: Date | string | null;
      phone: unknown;
      email: string | null;
      city: string | null;
      country: string | null;
      occupation: string | null;
      language: string | null;
    }>(
      `select first_name, last_name, dob, phone, email, city, country, occupation, language
         from patients where id = $1`,
      [session.patientId],
    ),
    pool.query<{ id: string; device_label: string; last_seen_at: Date }>(
      `select id, device_label, last_seen_at from portal_sessions
        where patient_id = $1 and ended_at is null and expires_at > now()
          and last_seen_at > now() - make_interval(mins => idle_minutes)`,
      [session.patientId],
    ),
    pool.query<{ doorbell_state: string | null }>(
      `select doorbell_state from portal_patient_state where patient_id = $1`,
      [session.patientId],
    ),
    pool.query<{ first_name: string | null; last_name: string | null; role: string; is_lead: boolean }>(
      `select u.first_name, u.last_name, ct.role::text as role, ct.is_lead
         from patient_care_team ct join users u on u.id = ct.user_id
        where ct.patient_id = $1 and ct.removed_at is null`,
      [session.patientId],
    ),
  ]);
  const p = patient.rows[0];
  if (!p) return null;
  const careTeam = team.rows
    .sort(
      (a, b) =>
        Number(b.is_lead) - Number(a.is_lead) || ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
    )
    .map((m) => ({
      name: [m.first_name, m.last_name].filter((s) => s && s.trim()).join(" ").trim(),
      role: m.role || null,
    }))
    .filter((m) => m.name);
  return {
    details: {
      firstName: p.first_name,
      lastName: p.last_name,
      dob: p.dob ? dobToDateOnly(p.dob) : null,
      // Stored as {countryCode, phoneNumber} (json); the portal shows it as one line.
      phone: formatPatientPhone(p.phone) || null,
      email: p.email,
      city: p.city,
      country: p.country,
      occupation: p.occupation,
      language: p.language,
    },
    devices: orderDevices(
      sessions.rows.map((s) => ({
        id: s.id,
        label: s.device_label,
        lastSeenAt: s.last_seen_at.toISOString(),
        current: s.id === session.sessionId,
      })),
    ),
    doorbell: state.rows[0]?.doorbell_state === "blocked" ? "blocked" : "ok",
    careTeam,
  };
}

/** Ends another sign-in of the same patient. False when it isn't theirs or already ended. */
export async function signOutDevice(session: PortalSession, deviceId: string): Promise<boolean> {
  if (!isUuid(deviceId)) return false;
  const { rowCount } = await getPool().query(
    `update portal_sessions set ended_at = now(), end_reason = 'signed_out'
      where id = $1 and patient_id = $2 and ended_at is null`,
    [deviceId, session.patientId],
  );
  return (rowCount ?? 0) === 1;
}