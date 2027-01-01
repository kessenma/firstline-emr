// apps/web/lib/storage/mediaAccess.ts
//
// Who may open a stored file through the media routes
// (GET/HEAD /api/media/get-signed-url, with or without proxy=true).
//
// The media routes check chart access for each file: the object key says what
// the file belongs to (its folder and scope segment, see
// STORAGE_CATEGORIES in @firstline/shared/admin), and the viewer must be
// allowed to see that owner:
//
//   patient media, video-call audio  → the patient's chart (same rule as the
//                                      chart itself: evaluateChartAccess, plus
//                                      care-team rows and admins)
//   Telegram media                   → the linked patient's chart; thread
//                                      participants; a chat not linked to a
//                                      patient: every signed-in staff member
//   profile photos, feedback files   → the user themself or an admin
//   medical licences                 → the licence holder or an admin
//   staff message attachments        → the thread's participants or an admin
//   mission files                    → the mission's members (users.missions)
//                                      or an admin; with the organization
//                                      setting "open_missions" (default) also
//                                      every staff member while the mission is
//                                      planned or active (the Available
//                                      Missions list); others can ask to join
//                                      (POST /api/missions/request-join)
//   admin broadcasts, branding       → every signed-in staff member
//
// Keys that match no known owner are refused. The route answers 404 for a
// refusal and for a missing owner alike, so keys can't be probed.
//
// This module is pure (no database): the lookups are passed in, so the rules
// are unit-tested; mediaAccessDb.ts supplies the real ones.

import { type ChartAccessCareTeamMember } from "@firstline/shared/care-team";
import { canOpenChart } from "@/lib/patient/chartAccess";
import { canOpenMissionFiles, type MissionFileAccess } from "@firstline/shared/media";

export type MediaOwner =
  | { kind: "patient"; patientId: string }
  | { kind: "telegram"; chatId: string }
  | { kind: "user"; userId: string }
  | { kind: "license"; scope: string }
  | { kind: "internal-thread"; threadId: string }
  | { kind: "mission"; missionId: string }
  | { kind: "call"; sessionId: string }
  | { kind: "staff" }
  | { kind: "unknown" };

/** The signed-in user asking for a file (a subset of UserSession). */
export interface MediaViewer {
  userId: string;
  email?: string | null;
  accountType?: string | null;
  isAdmin?: boolean | null;
  doctorSpecialty?: string[] | null;
  /** Demo servers only: the visitor's space (lib/demo/spaces.ts). */
  demoSpace?: string | null;
}

/** What the chart rule needs to know about a patient. */
export interface PatientAccessFacts {
  specialties: string[] | null;
  careTeam: ChartAccessCareTeamMember[] | null;
  /** Active rows in patient_care_team. */
  careTeamUserIds: string[];
  /** Users with a 24-hour look at this chart running now. */
  lookUserIds?: string[];
  /** Demo servers only: the visitor space the patient belongs to. */
  demoSpace?: string | null;
}

export interface MediaAccessLookups {
  patient(patientId: string): Promise<PatientAccessFacts | null>;
  /**
   * Null when neither a thread nor a patient knows this chat. `patientId` is the
   * linked patient (null for a chat not linked yet); `patient` is null when that
   * patient's row is gone.
   */
  telegramChat(chatId: string): Promise<{
    patientId: string | null;
    patient: PatientAccessFacts | null;
    participantIds: string[];
  } | null>;
  /** Null when the thread doesn't exist. */
  internalThreadMembers(threadId: string): Promise<string[] | null>;
  /**
   * The mission's status and the users whose missions list names it; null
   * when the mission doesn't exist.
   */
  mission(missionId: string): Promise<{ status: string; memberIds: string[] } | null>;
  /** The organization setting for mission files (admin Organization Profile). */
  missionFileAccess(): Promise<MissionFileAccess>;
  callPatientId(sessionId: string): Promise<string | null>;
  userExists(userId: string): Promise<boolean>;
  /** The user whose licence this is (new keys carry the id; legacy keys are looked up). */
  licenseOwnerId(key: string, scope: string): Promise<string | null>;
  /** Patient whose media row references this key (files stored under older layouts). */
  patientIdForMediaKey(key: string): Promise<string | null>;
}

const ENV_SEGMENTS = new Set(["dev", "staging", "prod"]);
const THUMBS_SEGMENT = "thumbs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCOPE = /^[A-Za-z0-9_-]+$/;

/** Folder prefixes (after the environment segment) and what their scope segment names. */
const SCOPED_PREFIXES: { prefix: string; owner: (scope: string) => MediaOwner | null }[] = [
  { prefix: "patient-media/", owner: patientOwner },
  { prefix: "patient-photos/", owner: patientOwner },
  // Sent from the web app.
  { prefix: "telegram/photos/", owner: (chatId) => ({ kind: "telegram", chatId }) },
  { prefix: "telegram/audio/", owner: (chatId) => ({ kind: "telegram", chatId }) },
  // Received by the Telegram bot (telegram-bots container).
  { prefix: "images/", owner: (chatId) => ({ kind: "telegram", chatId }) },
  { prefix: "videos/", owner: (chatId) => ({ kind: "telegram", chatId }) },
  { prefix: "audio/", owner: (chatId) => ({ kind: "telegram", chatId }) },
  { prefix: "internal-messages-photos/", owner: threadOwner },
  { prefix: "internal-messages-audio/", owner: threadOwner },
  { prefix: "internal-messages-documents/", owner: threadOwner },
  { prefix: "medical_license/", owner: (scope) => ({ kind: "license", scope }) },
  {
    // `user_pictures/{userId}_{lastName}/…`: uuids never contain "_".
    prefix: "user_pictures/",
    owner: (scope) => userOwner(scope.split("_")[0]),
  },
  { prefix: "feedback/", owner: userOwner },
  {
    prefix: "missions/",
    owner: (missionId) => (UUID.test(missionId) ? { kind: "mission", missionId } : null),
  },
  {
    prefix: "call-audio/",
    owner: (sessionId) => (UUID.test(sessionId) ? { kind: "call", sessionId } : null),
  },
];

const STAFF_PREFIXES = ["admin-notifications/", "branding/"];

function patientOwner(patientId: string): MediaOwner | null {
  return UUID.test(patientId) ? { kind: "patient", patientId } : null;
}

function threadOwner(threadId: string): MediaOwner | null {
  return UUID.test(threadId) ? { kind: "internal-thread", threadId } : null;
}

function userOwner(userId: string): MediaOwner | null {
  return UUID.test(userId) ? { kind: "user", userId } : null;
}

/**
 * The part of a key after its environment segment (and after `thumbs/` for a
 * thumbnail, which belongs to the same owner as its original). Null for keys
 * with empty, "." or ".." segments.
 */
export function relativeMediaKey(key: string): string | null {
  if (!key || key.includes("\\")) return null;
  let segments = key.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  if (ENV_SEGMENTS.has(segments[0])) segments = segments.slice(1);
  if (segments[0] === THUMBS_SEGMENT) segments = segments.slice(1);
  return segments.length > 0 ? segments.join("/") : null;
}

/** What a key belongs to, from its folder layout alone. */
export function mediaOwnerFromKey(key: string): MediaOwner {
  const rel = relativeMediaKey(key);
  if (!rel) return { kind: "unknown" };

  for (const { prefix, owner } of SCOPED_PREFIXES) {
    if (!rel.startsWith(prefix)) continue;
    const rest = rel.slice(prefix.length);
    const scope = rest.split("/")[0];
    // A scope segment followed by a file name.
    if (!scope || !SCOPE.test(scope) || rest.length <= scope.length + 1) {
      return { kind: "unknown" };
    }
    return owner(scope) ?? { kind: "unknown" };
  }

  if (STAFF_PREFIXES.some((p) => rel.startsWith(p) && rel.length > p.length)) {
    return { kind: "staff" };
  }
  return { kind: "unknown" };
}

const PATIENT_WITHOUT_TEAM: PatientAccessFacts = {
  specialties: null,
  careTeam: null,
  careTeamUserIds: [],
};

/** The signed-in staff member, as the chart rule sees them. */
export type ChartViewer = MediaViewer;
/** What the chart rule needs to know about a patient. */
export type ChartFacts = PatientAccessFacts;

/**
 * The chart rule: the same function the patient routes use
 * (lib/patient/chartAccess.ts), so a file opens exactly when its chart does.
 */
export { canOpenChart };

/** What the Telegram chat rule needs (MediaAccessLookups.telegramChat). */
export type TelegramChatFacts = NonNullable<Awaited<ReturnType<MediaAccessLookups["telegramChat"]>>>;

/**
 * Who may read a patient's Telegram conversation and its files, and write
 * into it: its participants; anyone who may open the linked patient's chart;
 * and, for a chat not linked to a patient yet, any signed-in staff member.
 * The thread routes (lib/telegram/threadAccess.ts) and the media routes use
 * this one rule.
 */
export function canOpenTelegramChat(viewer: MediaViewer, chat: TelegramChatFacts): boolean {
  if (!chat.patientId) return true;
  if (chat.participantIds.includes(viewer.userId)) return true;
  return canOpenChart(viewer, chat.patient ?? PATIENT_WITHOUT_TEAM);
}

/** Whether `viewer` may open the stored file `key`. */
export async function canViewMedia(
  viewer: MediaViewer,
  key: string,
  lookups: MediaAccessLookups,
): Promise<boolean> {
  const owner = mediaOwnerFromKey(key);
  const self = (userId: string) => !!viewer.isAdmin || viewer.userId === userId;

  switch (owner.kind) {
    case "patient": {
      const patient = await lookups.patient(owner.patientId);
      return !!patient && canOpenChart(viewer, patient);
    }
    case "call": {
      const patientId = await lookups.callPatientId(owner.sessionId);
      const patient = patientId ? await lookups.patient(patientId) : null;
      return !!patient && canOpenChart(viewer, patient);
    }
    case "telegram": {
      const chat = await lookups.telegramChat(owner.chatId);
      return !!chat && canOpenTelegramChat(viewer, chat);
    }
    case "user":
      return (await lookups.userExists(owner.userId)) && self(owner.userId);
    case "license": {
      const ownerId = await lookups.licenseOwnerId(key, owner.scope);
      return !!ownerId && self(ownerId);
    }
    case "internal-thread": {
      const members = await lookups.internalThreadMembers(owner.threadId);
      return !!members && (!!viewer.isAdmin || members.includes(viewer.userId));
    }
    case "mission": {
      const mission = await lookups.mission(owner.missionId);
      if (!mission) return false;
      const isMember = mission.memberIds.includes(viewer.userId);
      if (viewer.isAdmin || isMember) return true;
      return canOpenMissionFiles({
        isAdmin: viewer.isAdmin,
        isMember,
        missionStatus: mission.status,
        access: await lookups.missionFileAccess(),
      });
    }
    case "staff":
      return true;
    case "unknown": {
      // Older uploads stored under another layout are still patient files
      // when a media row points at them.
      const patientId = await lookups.patientIdForMediaKey(key);
      const patient = patientId ? await lookups.patient(patientId) : null;
      return !!patient && canOpenChart(viewer, patient);
    }
  }
}
