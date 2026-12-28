// apps/web/lib/storage/mediaAccessDb.ts
//
// Database lookups for the media routes' per-file access check
// (rules and their reasons: mediaAccess.ts).

import { eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  internalMessageThreadParticipants,
  internalMessageThreads,
  missions,
  patientMedia,
  patients,
  telegramThreads,
  users,
  videoCallSessions,
} from "@/db/schema";
import { getOrgProfile } from "@/lib/org/profile";
import { memberOfMissionSql } from "@/lib/missions/membership";
import { loadChartFacts } from "@/lib/patient/chartAccessDb";
import { recordChartUse } from "@/lib/patient/chartAccessRecord";
import {
  canViewMedia,
  type MediaAccessLookups,
  type MediaViewer,
  type PatientAccessFacts,
} from "./mediaAccess";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function likeEscape(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/** The chart rule's inputs, from the one loader the patient routes use. */
async function patientFacts(patientId: string): Promise<PatientAccessFacts | null> {
  const facts = await loadChartFacts(patientId);
  if (!facts) return null;
  return {
    specialties: facts.specialties,
    careTeam: facts.careTeam,
    careTeamUserIds: facts.careTeamUserIds,
    lookUserIds: facts.lookUserIds,
    demoSpace: facts.demoSpace,
  };
}

export const dbMediaAccessLookups: MediaAccessLookups = {
  patient: patientFacts,

  async telegramChat(chatId) {
    const [thread] = await db
      .select({ patientId: telegramThreads.patientId, participants: telegramThreads.participants })
      .from(telegramThreads)
      .where(eq(telegramThreads.chatId, chatId))
      .limit(1);
    const [linked] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.telegramChatId, chatId))
      .limit(1);
    const patientId = linked?.id ?? thread?.patientId ?? null;
    if (!thread && !patientId) return null;
    return {
      patientId,
      patient: patientId ? await patientFacts(patientId) : null,
      participantIds: thread?.participants ?? [],
    };
  },

  async internalThreadMembers(threadId) {
    if (!UUID.test(threadId)) return null;
    const [thread] = await db
      .select({ participants: internalMessageThreads.participants })
      .from(internalMessageThreads)
      .where(eq(internalMessageThreads.id, threadId))
      .limit(1);
    if (!thread) return null;
    const rows = await db
      .select({ userId: internalMessageThreadParticipants.userId })
      .from(internalMessageThreadParticipants)
      .where(eq(internalMessageThreadParticipants.threadId, threadId));
    return [...new Set([...(thread.participants ?? []), ...rows.map((r) => r.userId)])];
  },

  async mission(missionId) {
    if (!UUID.test(missionId)) return null;
    const [row] = await db
      .select({ id: missions.id, status: missions.status })
      .from(missions)
      .where(eq(missions.id, missionId))
      .limit(1);
    if (!row) return null;
    // Same membership test as GET /api/missions/{id}/members (lib/missions/membership.ts).
    const members = await db
      .select({ id: users.id })
      .from(users)
      .where(memberOfMissionSql(users.id, missionId));
    return { status: String(row.status), memberIds: members.map((m) => m.id) };
  },

  async missionFileAccess() {
    return (await getOrgProfile()).missionFileAccess;
  },

  async callPatientId(sessionId) {
    if (!UUID.test(sessionId)) return null;
    const [row] = await db
      .select({ patientId: videoCallSessions.patientId })
      .from(videoCallSessions)
      .where(eq(videoCallSessions.id, sessionId))
      .limit(1);
    return row?.patientId ?? null;
  },

  async userExists(userId) {
    if (!UUID.test(userId)) return false;
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return !!row;
  },

  async licenseOwnerId(key, scope) {
    // New keys: medical_license/{userId}/{specialty}/…
    if (UUID.test(scope) && (await dbMediaAccessLookups.userExists(scope))) return scope;
    // Legacy keys (medical_license/{specialty}/…): the user whose licence list names the file.
    const pattern = `%${likeEscape(key)}%`;
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        or(
          sql`${users.medicalLicenses}::text LIKE ${pattern}`,
          sql`${users.medicalLicense} LIKE ${pattern}`,
        ),
      )
      .limit(1);
    return row?.id ?? null;
  },

  async patientIdForMediaKey(key) {
    const tail = `%/${likeEscape(key)}`;
    const [row] = await db
      .select({ patientId: patientMedia.patientId })
      .from(patientMedia)
      .where(
        or(
          eq(patientMedia.url, key),
          sql`${patientMedia.url} LIKE ${tail}`,
          sql`${patientMedia.url} LIKE ${`${tail}?%`}`,
        ),
      )
      .limit(1);
    return row?.patientId ?? null;
  },
};

/**
 * canViewMedia against the database. A file of a patient's chart (the patient's own files, a
 * call's files, older patient uploads) that the viewer may open is written to the record of
 * chart access (a read as an open). Files of a Telegram conversation, a staff thread, a
 * mission or an account are not parts of a chart and are not recorded.
 */
export async function canViewMediaInDb(
  viewer: MediaViewer,
  key: string,
  request: Request,
): Promise<boolean> {
  const chart: { patientId: string | null } = { patientId: null };
  const lookups: MediaAccessLookups = {
    ...dbMediaAccessLookups,
    patient: (patientId) => {
      chart.patientId = patientId;
      return patientFacts(patientId);
    },
  };
  const allowed = await canViewMedia(viewer, key, lookups);
  if (allowed && chart.patientId) await recordChartUse(viewer.userId, chart.patientId, request);
  return allowed;
}
