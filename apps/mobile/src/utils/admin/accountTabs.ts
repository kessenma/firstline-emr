// apps/mobile/src/utils/admin/accountTabs.ts
//
// The account-type tabs above a phone admin list of people: All, Clinicians and Triage, each
// with how many people it holds. Same tabs, words and order as Existing Users on the phone and
// as the web's lib/admin/accountTabs.ts, whose ids are also the denied-users route's `kind`
// (all, clinicians, triage). Denied Users counts and filters its own synced rows with them
// (admin parity follow-up to W2), so the tabs work offline. Pure.

import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import { accountTypeWord } from '@firstline/shared/patient';

/** The tabs, in the order they show. The same ids as the route's `kind`. */
export const ACCOUNT_TABS = ['all', 'clinicians', 'triage'] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number];
export type AccountTabCounts = Record<AccountTab, number>;

/** The tab's label, as Existing Users writes it: All, Clinicians, Triage. */
export function accountTabLabel(tab: AccountTab): string {
  if (tab === 'clinicians') return `${accountTypeWord(CLINICIAN)}s`;
  if (tab === 'triage') return accountTypeWord(TRIAGE);
  return 'All';
}

/** Rows `{ tab, count }` (one per tab, from SQL) as the three counts; a missing one is 0. */
export function accountTabCounts(rows: readonly { tab?: unknown; count?: unknown }[] | undefined): AccountTabCounts {
  const counts: AccountTabCounts = { all: 0, clinicians: 0, triage: 0 };
  for (const row of rows ?? []) {
    if ((ACCOUNT_TABS as readonly unknown[]).includes(row.tab)) {
      counts[row.tab as AccountTab] = Number(row.count) || 0;
    }
  }
  return counts;
}

/** What an empty tab says; All keeps the list's own words. */
export function emptyAccountTabText(tab: AccountTab, allText: string): string {
  if (tab === 'clinicians') return 'No clinicians in this list.';
  if (tab === 'triage') return 'No triage accounts in this list.';
  return allText;
}
