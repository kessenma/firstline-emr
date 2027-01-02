// The Testing section on the phone (admin parity M6e): the overview read (on, off as an address
// without a route, refused), and the web section's sentences for the same sets, checked against
// what the web's own test expects of TestingSection.tsx.
import { readFileSync } from 'fs';
import { join } from 'path';
import type { TestAccountSetView } from '@firstline/shared/test-accounts';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import {
  NO_PASSWORDS_TEXT,
  NO_SETS_TEXT,
  TESTING_DOCS_URL,
  VIEWER_IS_TEST_ACCOUNT_TEXT,
  accountText,
  countsText,
  endText,
  fetchTestingOverview,
  setSummaryText,
  staleText,
  testingWebUrl,
  utcText,
  whyOnText,
} from '../testingSection';

const WEB = join(__dirname, '../../../../../web');
const webSection = readFileSync(join(WEB, 'components/adminDashboard/sections/testing/TestingSection.tsx'), 'utf8');
const words = (text: string) => text.replace(/&apos;/g, "'").replace(/\{" "\}/g, ' ').replace(/\s+/g, ' ');

const NOW = new Date('2026-12-14T12:00:00.000Z');
const account = (email: string, lastUsedAt: string | null = null) => ({
  id: email,
  email,
  firstName: 'Test',
  lastName: 'Clinician 1',
  kind: 'clinician' as const,
  admin: false,
  state: 'approved' as const,
  specialties: [],
  lastUsedAt,
});
// The web test's two sets (TestingSection.test.ts).
const mine: TestAccountSetView = {
  label: 'run-1',
  expiresAt: '2026-12-14T14:00:00.000Z',
  kept: false,
  expired: false,
  createdAt: '2026-12-14T11:00:00.000Z',
  createdBy: 'Amira Haddad',
  createdByKey: 'rig',
  mine: true,
  lastUsedAt: '2026-12-14T11:30:00.000Z',
  accounts: [account('run-1.clinician1@testaccount.invalid', '2026-12-14T11:30:00.000Z')],
  patientCount: 4,
};
const theirs: TestAccountSetView = {
  ...mine,
  label: 'bot',
  kept: true,
  expiresAt: null,
  createdAt: '2026-11-01T09:00:00.000Z',
  createdBy: 'Omar Said',
  createdByKey: 'ci',
  mine: false,
  lastUsedAt: '2026-11-20T12:00:00.000Z',
  accounts: [account('bot.clinician1@testaccount.invalid'), account('bot.clinician2@testaccount.invalid')],
  patientCount: 0,
};
const status = {
  server: 'https://test.emr.example.org',
  on: true as const,
  address: 'https://test.emr.example.org',
  sets: { total: 2, mine: 1, kept: 1, expired: 0, stale: 1 },
  accounts: { total: 3, limit: 200, kept: 2, keptLimit: 20 },
  staleAfterDays: 14,
  oldestUnusedKept: { label: 'bot', since: '2026-11-20T12:00:00.000Z' },
  warnings: [],
};

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});
function answer(status: number, body: unknown) {
  const fetchMock = jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('the overview read', () => {
  test('on: the sets and the status, from the admin route with the token', async () => {
    const fetchMock = answer(200, { sets: [mine], status, viewerIsTestAccount: false });
    expect(await fetchTestingOverview()).toEqual({ kind: 'on', overview: { sets: [mine], status, viewerIsTestAccount: false } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://clinic.example.test/api/admin/test-accounts/overview');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  test('off: the answer of an address without a route (a not-found page)', async () => {
    answer(404, '<!DOCTYPE html><html>not found</html>');
    expect(await fetchTestingOverview()).toEqual({ kind: 'off' });
  });

  test('a refusal or no connection is an error, not off', async () => {
    answer(403, { error: 'Unauthorized' });
    expect(await fetchTestingOverview()).toEqual({ kind: 'error', status: 403, message: 'Unauthorized' });
    answer(200, { nothing: true });
    expect((await fetchTestingOverview()).kind).toBe('error');
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    expect(await fetchTestingOverview()).toMatchObject({ kind: 'error', status: 0 });
  });
});

describe("the web section's sentences", () => {
  test('the counts, the owner, end, last use and numbers of each set (the web test strings)', () => {
    expect(countsText(status)).toBe(
      '2 sets, 3 of 200 accounts. Kept (no end): 2 of 20 accounts. Unused for 14 days or more: 1 set. ' +
        'The kept set unused for longest is "bot": nothing since 2026-11-20 12:00 UTC.',
    );
    expect(countsText({ ...status, oldestUnusedKept: null })).toContain('There is no kept set.');
    expect(endText(mine)).toBe('Ends 2026-12-14 14:00 UTC');
    expect(endText(theirs)).toBe('Kept: no end');
    expect(endText({ kept: false, expired: true, expiresAt: '2026-12-14T09:05:00.000Z' })).toBe('Ended 2026-12-14 09:05 UTC');
    expect(setSummaryText(mine)).toBe(
      'Made 2026-12-14 11:00 UTC by Amira Haddad (key rig) (yours). Last used: 2026-12-14 11:30 UTC. 1 account, 4 patients made.',
    );
    expect(setSummaryText(theirs)).toContain('by Omar Said (key ci) (not yours). Last used: 2026-11-20 12:00 UTC.');
    expect(accountText(theirs.accounts[1])).toBe('bot.clinician2@testaccount.invalid: clinician. Last used: never.');
    expect(accountText({ ...theirs.accounts[0], admin: true, state: 'pending' })).toBe(
      'bot.clinician1@testaccount.invalid: clinician, admin, pending. Last used: never.',
    );
    expect(staleText(theirs, NOW, 14)).toBe('Unused for 14 days or more');
    expect(staleText(mine, NOW, 14)).toBeNull();
    expect(utcText('2026-12-14T09:05:59.123Z')).toBe('2026-12-14 09:05 UTC');
    expect(utcText(null)).toBe('never');
  });

  test('the fixed sentences are the ones the web section renders', () => {
    const web = words(webSection);
    for (const text of [NO_SETS_TEXT, NO_PASSWORDS_TEXT, VIEWER_IS_TEST_ACCOUNT_TEXT]) {
      expect(web).toContain(text);
    }
    expect(web).toContain(TESTING_DOCS_URL);
    expect(web).toContain("ALLOW_TEST_ACCOUNTS_ON names this server's own address");
    expect(whyOnText(status)).toBe(
      "They are on because the setting ALLOW_TEST_ACCOUNTS_ON names this server's own address (https://test.emr.example.org). " +
        'Remove the sets below first, then take the setting out, to switch them off.',
    );
    expect(web).toContain('Remove the sets below first, then take the setting out, to switch them off.');
  });

  test("Remove opens the web admin's Testing section", () => {
    expect(testingWebUrl('https://clinic.example.test/')).toBe('https://clinic.example.test/admin?testing=open');
    expect(testingWebUrl('')).toBeNull();
    // The address the web's own form sends the browser back to (lib/testAccounts/dashboard.ts).
    expect(readFileSync(join(WEB, 'lib/testAccounts/dashboard.ts'), 'utf8')).toContain('testing: result ?? "open"');
  });
});
