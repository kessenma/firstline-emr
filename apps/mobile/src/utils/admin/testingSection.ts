// apps/mobile/src/utils/admin/testingSection.ts
//
// The Testing section on the phone (admin parity M6e). On the web it is rendered on the server,
// only where the operator switched test accounts on (ALLOW_TEST_ACCOUNTS_ON names the server's
// own address; never on a demo): the sets of test accounts, who made them, when they end and
// were last used, the counts and warnings, and Remove. The phone reads the same overview from
//
//   GET /api/admin/test-accounts/overview   → TestAccountsOverviewResponse
//
// which answers like an address without a route (404) where test accounts are off, so the
// phone shows the section only when that read answers. Removing a set stays on the web (a
// plain form on the web's own page): the phone opens the web's section.
// The sentences are the web section's (TestingSection.tsx), so both say the same.
// Pure apart from the request (adminRequest).

import {
  isStaleSet,
  madeByText,
  type TestAccountSetView,
  type TestAccountView,
  type TestAccountsOverviewResponse,
  type TestAccountsStatusResponse,
} from '@firstline/shared/test-accounts';
import { adminRequest } from './userSectionsApi';
import { webAdminPage } from './webOnlyParts';

export const TESTING_DOCS_URL = 'https://docs.firstline.care/command-line/test-accounts/';

export type TestingOverviewAnswer =
  | { kind: 'on'; overview: TestAccountsOverviewResponse }
  /** The server answered like an address without a route: test accounts are off (or it is older). */
  | { kind: 'off' }
  | { kind: 'error'; status: number; message: string };

export async function fetchTestingOverview(): Promise<TestingOverviewAnswer> {
  const result = await adminRequest<TestAccountsOverviewResponse>(
    '/admin/test-accounts/overview',
    {},
    "Couldn't load the test accounts",
  );
  if (result.ok) {
    const o = result.data;
    if (!o || !Array.isArray(o.sets) || !o.status || typeof o.status !== 'object') {
      return { kind: 'error', status: 200, message: "The server gave an answer the app doesn't understand." };
    }
    return { kind: 'on', overview: o };
  }
  if (result.status === 404) return { kind: 'off' };
  return { kind: 'error', status: result.status, message: result.message };
}

/** A time as the server writes it: the same for every admin, whatever their time zone. */
export function utcText(iso: string | null | undefined): string {
  if (!iso) return 'never';
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function endText(set: Pick<TestAccountSetView, 'kept' | 'expired' | 'expiresAt'>): string {
  if (set.kept || !set.expiresAt) return 'Kept: no end';
  return `${set.expired ? 'Ended' : 'Ends'} ${utcText(set.expiresAt)}`;
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Why test accounts are on, and how to switch them off. */
export function whyOnText(status: Pick<TestAccountsStatusResponse, 'address'>): string {
  return (
    `They are on because the setting ALLOW_TEST_ACCOUNTS_ON names this server's own address (${status.address}). ` +
    'Remove the sets below first, then take the setting out, to switch them off.'
  );
}

/** The counts line, and the kept set unused for longest. */
export function countsText(status: TestAccountsStatusResponse): string {
  const oldest = status.oldestUnusedKept;
  return (
    `${count(status.sets.total, 'set', 'sets')}, ${status.accounts.total} of ${status.accounts.limit} accounts. ` +
    `Kept (no end): ${status.accounts.kept} of ${status.accounts.keptLimit} accounts. ` +
    `Unused for ${status.staleAfterDays} days or more: ${count(status.sets.stale, 'set', 'sets')}. ` +
    (oldest
      ? `The kept set unused for longest is "${oldest.label}": nothing since ${utcText(oldest.since)}.`
      : 'There is no kept set.')
  );
}

/** Who made a set and when, last use, and its numbers. */
export function setSummaryText(set: TestAccountSetView): string {
  return (
    `Made ${utcText(set.createdAt)} by ${madeByText(set)} (${set.mine ? 'yours' : 'not yours'}). ` +
    `Last used: ${utcText(set.lastUsedAt)}. ` +
    `${count(set.accounts.length, 'account', 'accounts')}, ${count(set.patientCount, 'patient', 'patients')} made.`
  );
}

/** One account of a set: "<email>: clinician, admin, pending. Last used: never." */
export function accountText(account: TestAccountView): string {
  return (
    `${account.email}: ${account.kind}${account.admin ? ', admin' : ''}` +
    `${account.state === 'approved' ? '' : `, ${account.state}`}. Last used: ${utcText(account.lastUsedAt ?? null)}.`
  );
}

/** The "unused" mark of a set, or null. */
export function staleText(set: TestAccountSetView, now: Date, staleAfterDays: number): string | null {
  return isStaleSet(set, now) ? `Unused for ${staleAfterDays} days or more` : null;
}

export const NO_SETS_TEXT =
  'No test accounts on this server. They are made from the command line: firstline test-accounts create.';

export const NO_PASSWORDS_TEXT =
  'Passwords are never shown here. They are given once, to whoever makes a set or asks for new ones (firstline test-accounts rotate).';

export const VIEWER_IS_TEST_ACCOUNT_TEXT =
  "You are signed in with a test account. A test account can't see or remove test accounts.";

/** Why Remove opens the web, on the row that does it. */
export const REMOVE_ON_WEB_TEXT =
  "Sets are removed on the web admin, in its Testing section. Someone else's set asks for its label again there.";

/** The web admin page with its Testing section open; null without a server address. */
export function testingWebUrl(serverBase: string | null | undefined): string | null {
  const page = webAdminPage(serverBase);
  return page ? `${page}?testing=open` : null;
}
