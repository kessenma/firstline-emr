// packages/shared/src/media/mission-join.ts
//
// Mission files (mission sheets, hospital photos) open only for the mission's
// members and admins. Someone else who tries can ask to join the mission
// (POST /api/missions/request-join { missionIds: [id] }); web and phone show
// the same words for the answer.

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
