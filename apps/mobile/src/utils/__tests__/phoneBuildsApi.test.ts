// The admin call and wording behind the phone's Phone Builds section (utils/admin/phoneBuildsApi.ts).
import { lastSeenLabel, loadPhoneBuilds, phoneBuildsSummary, platformName } from '../admin/phoneBuildsApi';

const REPORT = {
  minimums: { ios: 150, android: null },
  rows: [],
  counts: { phones: 3, belowMinimum: 1, unknown: 1 },
};

describe('loadPhoneBuilds', () => {
  it('asks the admin route with the token and answers the report', async () => {
    const fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => REPORT }) as unknown as Response);
    const report = await loadPhoneBuilds({ fetch, apiUrl: (p) => `https://clinic.example.org/api${p}`, token: 't' });
    expect(report).toEqual(REPORT);
    expect(fetch).toHaveBeenCalledWith('https://clinic.example.org/api/admin/GET/phone-builds', {
      headers: { Authorization: 'Bearer t' },
    });
  });

  it('says what went wrong in a sentence', async () => {
    const refused = (status: number) => jest.fn(async () => ({ ok: false, status }) as unknown as Response);
    await expect(loadPhoneBuilds({ fetch: refused(401), apiUrl: (p) => p, token: 't' })).rejects.toThrow(
      'Sign in again to see phone builds.',
    );
    await expect(loadPhoneBuilds({ fetch: refused(500), apiUrl: (p) => p, token: 't' })).rejects.toThrow(
      'Could not load phone builds.',
    );
    await expect(loadPhoneBuilds({ fetch: refused(200), apiUrl: (p) => p, token: null })).rejects.toThrow(
      'Sign in again to see phone builds.',
    );
  });
});

describe('wording', () => {
  it('the summary lines, as on the web', () => {
    expect(phoneBuildsSummary(REPORT)).toEqual({
      below: '1 phone on a build older than the minimum',
      unknown: '1 phone on an unknown build (older than 1.0.142)',
      total: '3 phones signed in · Minimum: iPhone build 150 · Android none',
    });
    expect(phoneBuildsSummary({ ...REPORT, counts: { phones: 0, belowMinimum: 0, unknown: 2 } }).below).toBe(
      '0 phones on a build older than the minimum',
    );
  });

  it('platforms and last seen', () => {
    expect(platformName('ios')).toBe('iPhone');
    expect(platformName(null)).toBe('Phone');
    const now = new Date('2026-12-28T12:00:00Z');
    expect(lastSeenLabel('2026-12-28T11:59:30Z', now)).toBe('just now');
    expect(lastSeenLabel('2026-12-28T11:30:00Z', now)).toBe('30 min ago');
    expect(lastSeenLabel('2026-12-28T02:00:00Z', now)).toBe('10 h ago');
    expect(lastSeenLabel('2026-12-20T12:00:00Z', now)).toBe('8 days ago');
  });
});
