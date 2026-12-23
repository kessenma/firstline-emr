// apps/web/components/adminDashboard/denyConfirm.ts
// What every deny confirmation in the web admin says (same sentence as the phone admin):
// denying takes the account off care teams and conversations; approving it again within
// DENIAL_RESTORE_DAYS puts them back (lib/account/approveAccounts.ts).
import { DENY_CONSEQUENCES_NOTE } from "@firstline/shared/user";

/** "Deny Sara Ali?" / "Deny 3 people?" followed by the one consequences sentence. */
export function denyConfirmMessage(name: string | null | undefined, count = 1): string {
  const who = name?.trim();
  const question = who ? `Deny ${who}?` : `Deny ${count} ${count === 1 ? "person" : "people"}?`;
  return `${question} ${DENY_CONSEQUENCES_NOTE}`;
}
