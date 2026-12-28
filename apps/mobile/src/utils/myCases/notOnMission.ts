// apps/mobile/src/utils/myCases/notOnMission.ts
// The server answers a mission's list reads and writes only to its current members, planners,
// anesthesia leads and admins; anyone else gets 404 "Mission Not Found", the same as for an
// unknown mission (lib/my-cases/scope.ts). The phone says it plainly and doesn't retry: a live
// action shows the sentence, and a queued write that gets it (a draft upload, a queued call
// answer) is dropped and the person told. Pure: no React Native imports.

export const NOT_ON_MISSION = "You're not on this mission, so the server didn't take this. An admin or a planner can add you.";

/** True for the server's "not a member" answer (404 with its Mission Not Found sentence). */
export function isNotOnMission(status: number, message: string | null | undefined): boolean {
  return status === 404 && /mission not found/i.test(message ?? '');
}

/** The sentence to show for a refused my-cases answer. */
export function missionAnswerText(status: number, message: string | null | undefined): string | null | undefined {
  return isNotOnMission(status, message) ? NOT_ON_MISSION : message;
}

/** The alert title for a refused answer: "Not on this mission" for that sentence, else `fallback`. */
export function refusalTitle(message: string | null | undefined, fallback: string): string {
  return message === NOT_ON_MISSION ? 'Not on this mission' : fallback;
}
