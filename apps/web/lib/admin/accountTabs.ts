// apps/web/lib/admin/accountTabs.ts
//
// The account-type tabs above the admin's user lists (Existing and Denied users): All,
// Clinicians and Triage, each with how many people it holds. Same tabs and words as the
// phone's Existing Users (apps/mobile/src/components/admin/sections/existingUsers).
//
// Whether a person is a clinician or triage is asked of isClinician() and isTriage(), so a
// clinician stored under either word lands in Clinicians. The denied-users route filters and
// counts in SQL with the stored words (storedWordFor), the existing-users list in the browser.

import { CLINICIAN, TRIAGE, isClinician, isTriage, type StoredAccountType } from "@firstline/shared/user";
import { accountTypeWord } from "@firstline/shared/patient";

/** The tabs, in the order they show. Also the denied-users route's `kind` parameter. */
export const ACCOUNT_TABS = ["all", "clinicians", "triage"] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number];

export type AccountTabCounts = Record<AccountTab, number>;

/** The tab's label: All, Clinicians, Triage. */
export function accountTabLabel(tab: AccountTab): string {
  if (tab === "clinicians") return `${accountTypeWord(CLINICIAN)}s`;
  if (tab === "triage") return accountTypeWord(TRIAGE);
  return "All";
}

/** Whether a person with this stored account type belongs on the tab. */
export function onAccountTab(stored: unknown, tab: AccountTab): boolean {
  if (tab === "clinicians") return isClinician(stored);
  if (tab === "triage") return isTriage(stored);
  return true;
}

/** The people of a list who belong on the tab. */
export function rowsOnAccountTab<T extends { accountType?: unknown }>(rows: readonly T[], tab: AccountTab): T[] {
  return tab === "all" ? [...rows] : rows.filter((r) => onAccountTab(r.accountType, tab));
}

/** How many people of the list each tab holds. All is the whole list. */
export function countAccountTabs(rows: readonly { accountType?: unknown }[]): AccountTabCounts {
  return countFromGroups(rows.map((r) => ({ accountType: r.accountType, count: 1 })));
}

/** The same counts from rows grouped by account type (a GROUP BY in SQL). */
export function countFromGroups(groups: readonly { accountType?: unknown; count: number | string }[]): AccountTabCounts {
  const counts: AccountTabCounts = { all: 0, clinicians: 0, triage: 0 };
  for (const g of groups) {
    const n = Number(g.count) || 0;
    counts.all += n;
    if (isClinician(g.accountType)) counts.clinicians += n;
    else if (isTriage(g.accountType)) counts.triage += n;
  }
  return counts;
}

/** The tab a query parameter names; anything else is All. */
export function parseAccountTab(value: string | null | undefined): AccountTab {
  return (ACCOUNT_TABS as readonly string[]).includes(value ?? "") ? (value as AccountTab) : "all";
}

/** The stored word a tab selects in SQL, or null for All. */
export function storedWordFor(tab: AccountTab): StoredAccountType | null {
  if (tab === "clinicians") return CLINICIAN;
  if (tab === "triage") return TRIAGE;
  return null;
}

/** What an empty tab says; All keeps the list's own words. */
export function emptyAccountTabText(tab: AccountTab, allText: string): string {
  if (tab === "clinicians") return `No ${accountTabLabel(tab).toLowerCase()} in this list.`;
  if (tab === "triage") return `No ${accountTypeWord(TRIAGE).toLowerCase()} accounts in this list.`;
  return allText;
}
