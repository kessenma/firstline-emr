// apps/web/lib/patient/careTeamChanges.ts
//
// Who may change a patient's care team through /api/patient/care-team.
//
// Anyone signed in may put themselves on a care team (the phone's join sheet
// writes a row for the signed-in person, also offline) and may change or leave
// their own row. Adding someone else, or changing or removing someone else's
// row, is for the patient's lead and for admins. Settling which of several
// leads stays lead is for admins and those leads.
//
// Pure (no database): the routes load the patient's leads with
// loadCareTeamLeadIds (chartAccessDb.ts).

/** The signed-in staff member (a subset of UserSession). */
export interface CareTeamActor {
  userId: string;
  isAdmin?: boolean | null;
}

/** Admins and the patient's leads manage other people's places on the care team. */
export function managesCareTeam(actor: CareTeamActor, leadUserIds: readonly string[]): boolean {
  return !!actor.isAdmin || leadUserIds.includes(actor.userId);
}

export const ADD_OTHERS_REFUSED =
  "Only the patient's lead or an admin can add someone else to the care team.";
export const CHANGE_OTHERS_REFUSED =
  "Only the patient's lead or an admin can change someone else's place on the care team.";
export const SETTLE_LEAD_REFUSED =
  "Only an admin or one of the patient's leads can choose who leads the care team.";

export type CareTeamChange =
  /** A new or re-activated row for `userId`. */
  | { kind: "add"; userId: string }
  /** An edit or removal of the existing row of `rowUserId`. */
  | { kind: "change"; rowUserId: string };

/** The sentence a refused change answers with, or null when the change is allowed. */
export function careTeamChangeRefusal(
  actor: CareTeamActor,
  leadUserIds: readonly string[],
  change: CareTeamChange,
): string | null {
  const own = change.kind === "add" ? change.userId : change.rowUserId;
  if (own === actor.userId) return null;
  if (managesCareTeam(actor, leadUserIds)) return null;
  return change.kind === "add" ? ADD_OTHERS_REFUSED : CHANGE_OTHERS_REFUSED;
}
