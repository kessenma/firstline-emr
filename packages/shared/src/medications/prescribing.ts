// packages/shared/src/medications/prescribing.ts
//
// Who writes and sends prescriptions (rx orders): Doctor accounts. Medicine
// requests (med orders) stay open to everyone who can open the chart. The
// prescriber named on a prescription is always the signed-in person; the
// server fills it in from the account.
//
// To let triage accounts prescribe too, add TRIAGE to PRESCRIBER_ACCOUNT_TYPES.

import { CLINICIAN, isClinician } from "../user/accountTypes";

export const PRESCRIBER_ACCOUNT_TYPES: readonly string[] = [CLINICIAN];

export const PRESCRIBING_REFUSED_MESSAGE = "Only clinicians can write or send prescriptions.";

/** Whether this account may create, edit or send prescriptions. */
export function canPrescribe(account: { accountType?: string | null } | null | undefined): boolean {
  const accountType = account?.accountType;
  if (!accountType) return false;
  // A clinician is read under either stored word (../user/accountTypes).
  if (isClinician(accountType)) return PRESCRIBER_ACCOUNT_TYPES.includes(CLINICIAN);
  return PRESCRIBER_ACCOUNT_TYPES.includes(accountType);
}
