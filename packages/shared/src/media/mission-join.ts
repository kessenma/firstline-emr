// packages/shared/src/media/mission-join.ts
//
// Mission files (mission sheets, hospital photos) open for the mission's
// members and admins, and for every staff member while the mission is open to
// join (planned or active: the missions web and phone list under Available
// Missions). Someone who can't open them (a finished mission they're not on)
// can ask to join (POST /api/missions/request-join { missionIds: [id] }); web
// and phone show the same words for the answer.

/** Mission statuses that take join requests and show under Available Missions. */
export const MISSION_STATUSES_OPEN_TO_JOIN: readonly string[] = ['planned', 'active'];

/** True for a mission listed under Available Missions (planned or active). */
export function isMissionOpenToJoin(status: string | null | undefined): boolean {
  return !!status && MISSION_STATUSES_OPEN_TO_JOIN.includes(status);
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
