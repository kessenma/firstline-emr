// packages/shared/src/medications/prescribing.ts
//
// Who writes and sends prescriptions (rx orders): Doctor accounts. Medicine
// requests (med orders) stay open to everyone who can open the chart. The
// prescriber named on a prescription is always the signed-in person; the
// server fills it in from the account.
//
// To let triage accounts prescribe too, add "Triage" to PRESCRIBER_ACCOUNT_TYPES.

export const PRESCRIBER_ACCOUNT_TYPES: readonly string[] = ["Doctor"];

export const PRESCRIBING_REFUSED_MESSAGE = "Only clinicians can write or send prescriptions.";

/** Whether this account may create, edit or send prescriptions. */
export function canPrescribe(account: { accountType?: string | null } | null | undefined): boolean {
  return !!account?.accountType && PRESCRIBER_ACCOUNT_TYPES.includes(account.accountType);
}
