// packages/shared/src/media/mission-join.ts
//
// Mission files (mission sheets, hospital photos) open for the mission's
// members and admins. The organization setting `missionFileAccess` (admin
// Organization Profile) decides about everyone else: "open_missions" (the
// default) opens them to every staff member while the mission is open to join
// (planned or active: the missions web and phone list under Available
// Missions); "members" keeps them to members and admins. Someone who can't open
// them can ask to join (POST /api/missions/request-join { missionIds: [id] });
// web and phone show the same words for the answer. canOpenMissionFiles is the
// one test the media route uses.

/** Mission statuses that take join requests and show under Available Missions. */
export const MISSION_STATUSES_OPEN_TO_JOIN: readonly string[] = ['planned', 'active'];

/** True for a mission listed under Available Missions (planned or active). */
export function isMissionOpenToJoin(status: string | null | undefined): boolean {
  return !!status && MISSION_STATUSES_OPEN_TO_JOIN.includes(status);
}

/** Organization setting: who opens a mission's files besides its members and admins. */
export const MISSION_FILE_ACCESS_VALUES = ['open_missions', 'members'] as const;
export type MissionFileAccess = (typeof MISSION_FILE_ACCESS_VALUES)[number];
export const DEFAULT_MISSION_FILE_ACCESS: MissionFileAccess = 'open_missions';

/** Admin wording for each choice. */
export const MISSION_FILE_ACCESS_LABELS: Record<MissionFileAccess, string> = {
  open_missions: 'Anyone who can see the mission (planned or active)',
  members: 'Mission members and admins only',
};

export function isMissionFileAccess(value: unknown): value is MissionFileAccess {
  return typeof value === 'string' && (MISSION_FILE_ACCESS_VALUES as readonly string[]).includes(value);
}

/** The setting as stored, or the default for a missing or unknown value. */
export function missionFileAccessOrDefault(value: unknown): MissionFileAccess {
  return isMissionFileAccess(value) ? value : DEFAULT_MISSION_FILE_ACCESS;
}

/**
 * Whether someone may open a mission's files: members and admins always;
 * everyone else only with the "open_missions" setting while the mission is
 * planned or active.
 */
export function canOpenMissionFiles(input: {
  isAdmin?: boolean | null;
  isMember: boolean;
  missionStatus: string | null | undefined;
  access: MissionFileAccess | null | undefined;
}): boolean {
  if (input.isAdmin || input.isMember) return true;
  return (
    missionFileAccessOrDefault(input.access) === 'open_missions' &&
    isMissionOpenToJoin(input.missionStatus)
  );
}

export const MISSION_FILES_MEMBERS_ONLY = "Only this mission's members can open its files.";
export const ASK_TO_JOIN_MISSION = "Ask to join this mission";

export interface MissionJoinRequestResult {
  /** True when a request is now waiting for an admin (new or earlier). */
  sent: boolean;
  text: string;
}

/** What to tell the user after POST /api/missions/request-join (status 0: no answer). */
export function missionJoinRequestResult(
  status: number,
  message?: string | null,
): MissionJoinRequestResult {
  if (status >= 200 && status < 300) {
    return { sent: true, text: "Request sent. An admin will review it." };
  }
  const m = (message ?? "").toLowerCase();
  if (status === 400 && m.includes("pending")) {
    return { sent: true, text: "You already asked to join. An admin will review it." };
  }
  if (status === 400 && m.includes("planned or active")) {
    return { sent: false, text: "This mission isn't taking new members." };
  }
  if (status === 400 && m.includes("already a member")) {
    return { sent: false, text: "You're already a member. Try opening the file again." };
  }
  return { sent: false, text: "Couldn't send the request. Try again." };
}
