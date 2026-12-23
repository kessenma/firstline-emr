// @firstline/shared/user — what denying an account removes, and when approving it again puts
// that back (edge audit follow-up, Kyle's answer).
//
// Denying ends the account's sessions, removes its push devices and takes it off care teams,
// patient conversations and staff conversations (web lib/account/denyAccounts.ts). Approving it
// again within DENIAL_RESTORE_DAYS puts the memberships back from what the denial logged;
// sessions and push devices come back by signing in. Later, nothing is put back.

/** Days after a denial in which approving the account again restores its memberships. */
export const DENIAL_RESTORE_DAYS = 7;

/** The one sentence every deny confirmation (web and phone admin) shows. */
export const DENY_CONSEQUENCES_NOTE =
  "They'll be taken off care teams and conversations. Approving them again within 7 days puts them back.";

/** Is `now` still inside the restore window of a denial made at `deniedAt`? */
export function withinRestoreWindow(
  deniedAt: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!deniedAt) return false;
  const at = deniedAt instanceof Date ? deniedAt : new Date(deniedAt);
  const ms = at.getTime();
  if (Number.isNaN(ms)) return false;
  const age = now.getTime() - ms;
  return age >= 0 && age <= DENIAL_RESTORE_DAYS * 24 * 60 * 60 * 1000;
}

/** Fields of the profile log entries a denial and a re-approval write. */
export const MEMBERSHIP_LOG_FIELDS = {
  careTeams: 'careTeams',
  patientConversations: 'patientConversations',
  staffConversations: 'staffConversations',
  memberships: 'memberships',
} as const;
