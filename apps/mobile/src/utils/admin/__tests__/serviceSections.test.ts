// The small pure parts behind the phone's service sections (admin-parity M5a): the storage
// owner lookup, the sign-in move checks' wording, the translation service's configuration and
// download rows, the statistics charts with every specialty, and the phone builds grouping.

jest.mock('@firstline/shared/admin', () => ({
  STORAGE_CATEGORIES: [
    { id: 'patient-photos', ownerKind: 'patient' },
    { id: 'medical-licenses', ownerKind: 'staff' },
    { id: 'pdf-templates', ownerKind: 'system' },
  ],
}));

import { ownerCacheKey, ownerKindWord, ownerLookup } from '../storageOwner';
import { canCheckTotp, checkStateWord, cleanTotpCode, totpResult, zitadelResult } from '../verifyAuth';
import { configRows, downloadRows, formatDuration, isDownloading, SAMPLE_PHRASES } from '../translationAdmin';
import { chartLabel, chartWidth, comparisonLineData, mergeSpecialties, showingAllText, specialtyBarData } from '../statisticsCharts';
import { groupPhoneBuildsByPerson, phoneBuildStatusText } from '../phoneBuildsApi';
import type { PhoneBuildRow } from '@firstline/shared/version';

describe('storage owner lookup', () => {
  it('asks by category and scope, once per owner', () => {
    const a = ownerLookup({ key: 'patients/p1/a.jpg', metadata: { categoryId: 'patient-photos', scopeId: 'p1' } } as any);
    const b = ownerLookup({ key: 'patients/p1/b.jpg', metadata: { categoryId: 'patient-photos', scopeId: 'p1' } } as any);
    expect(a).toEqual({ categoryId: 'patient-photos', scopeId: 'p1' });
    expect(ownerCacheKey(a!)).toBe(ownerCacheKey(b!));
  });

  it('sends the key only for licence files (old licence keys carry no user id)', () => {
    const l = ownerLookup({ key: 'licenses/x.pdf', metadata: { categoryId: 'medical-licenses' } } as any);
    expect(l).toEqual({ categoryId: 'medical-licenses', key: 'licenses/x.pdf' });
    const other = ownerLookup({ key: 'licenses/y.pdf', metadata: { categoryId: 'medical-licenses' } } as any);
    expect(ownerCacheKey(l!)).not.toBe(ownerCacheKey(other!));
  });

  it('asks nothing when the listing names no category', () => {
    expect(ownerLookup({ key: 'x', metadata: undefined } as any)).toBeNull();
    expect(ownerLookup({ key: 'x', metadata: { scopeId: 'p1' } } as any)).toBeNull();
  });

  it("says the owner's kind from the answer, or from the category before it", () => {
    expect(ownerKindWord('patient-photos')).toBe('Patient');
    expect(ownerKindWord('medical-licenses')).toBe('Staff');
    expect(ownerKindWord('pdf-templates')).toBe('System file');
    expect(ownerKindWord('patient-photos', { kind: 'unknown', title: 'x', lines: [] } as any)).toBe('Not found');
    expect(ownerKindWord(undefined)).toBe('System file');
  });
});

describe('sign-in move checks', () => {
  it('keeps only six digits of a typed code, Arabic-Indic digits included', () => {
    expect(cleanTotpCode('12 34-56 78')).toBe('123456');
    expect(cleanTotpCode('١٢٣٤٥٦')).toBe('123456');
    expect(cleanTotpCode('abc')).toBe('');
  });

  it('checks only with an email and six digits', () => {
    expect(canCheckTotp('a@b.test', '123456')).toBe(true);
    expect(canCheckTotp(' ', '123456')).toBe(false);
    expect(canCheckTotp('a@b.test', '12345')).toBe(false);
  });

  it("uses the web tool's words for the 2FA result", () => {
    expect(totpResult({ ok: true }).state).toBe('ok');
    expect(totpResult({ ok: true }).message).toContain('TOTP_ENCRYPTION_KEY matches');
    expect(totpResult({ ok: false, error: 'Code did not validate.' })).toEqual({
      state: 'fail',
      message: 'Code did not validate.',
    });
    expect(totpResult({ ok: false }).message).toBe('2FA check failed.');
  });

  it('tells a right Zitadel, a wrong issuer and an unreachable one apart', () => {
    const ok = zitadelResult({ reachable: true, issuerMatches: true, jwksReachable: true, domain: 'auth.example.test' });
    expect(ok.state).toBe('ok');
    expect(ok.message).toContain('(JWKS reachable)');
    const wrong = zitadelResult({ reachable: true, issuerMatches: false, issuer: 'https://old.test', domain: 'auth.example.test' });
    expect(wrong.state).toBe('fail');
    expect(wrong.message).toContain('"https://old.test", not "https://auth.example.test"');
    expect(zitadelResult({ reachable: false, domain: 'auth.example.test' }).message).toBe(
      'Zitadel at auth.example.test is unreachable.',
    );
  });

  it('says each check state in words', () => {
    expect(['idle', 'running', 'ok', 'fail'].map(s => checkStateWord(s as any))).toEqual([
      'Not run',
      'Checking…',
      'Passed',
      'Failed',
    ]);
  });
});

describe('translation service parts', () => {
  it('says the configuration as the web does', () => {
    expect(configRows({ port: 8000, cache_max_size: 10000, cache_eviction_time_seconds: 7500 })).toEqual([
      { label: 'Service port', value: '8000' },
      { label: 'Max cache size', value: '10,000' },
      { label: 'Cache lifetime', value: '2 hours, 5 min' },
    ]);
    expect(formatDuration(86400 * 2)).toBe('2 days');
    expect(formatDuration(45)).toBe('45 seconds');
  });

  it('gives one row per model with its state in words', () => {
    const rows = downloadRows({
      ar_en: { status: 'downloading', progress_percent: 42.4, downloaded_mb: 120, total_mb: 300, error: null },
      en_ar: { status: 'error', progress_percent: 0, downloaded_mb: 0, total_mb: 300, error: 'disk full' },
    });
    expect(rows[0]).toMatchObject({ label: 'Arabic → English', statusWord: 'Downloading 42%', percent: 42 });
    expect(rows[0].sizeText).toBe('120.00 MB / 300.00 MB');
    expect(rows[1]).toMatchObject({ statusWord: 'Failed', error: 'disk full', sizeText: null });
  });

  it('reads a missing or odd entry as waiting', () => {
    const rows = downloadRows(undefined);
    expect(rows.map(r => r.statusWord)).toEqual(['Waiting', 'Waiting']);
    expect(downloadRows({ ar_en: { status: 'weird' } as any })[0].status).toBe('pending');
    expect(downloadRows({ ar_en: { status: 'completed', progress_percent: 0 } as any })[0].percent).toBe(100);
  });

  it('isDownloading is true while a model is coming down, false once done', () => {
    expect(
      isDownloading({ ar_en: { status: 'downloading', progress_percent: 5, downloaded_mb: 1, total_mb: 2, error: null } }),
    ).toBe(true);
    expect(
      isDownloading({ ar_en: { status: 'completed', progress_percent: 100, downloaded_mb: 2, total_mb: 2, error: null } }),
    ).toBe(false);
  });

  it('has the web sample phrases for both directions', () => {
    expect(SAMPLE_PHRASES['ar-en']).toHaveLength(3);
    expect(SAMPLE_PHRASES['en-ar'].map(p => p.text)).toEqual(['Hello', 'Thank you', 'How are you?']);
  });
});

describe('statistics charts', () => {
  const clinicians = Array.from({ length: 14 }, (_, i) => ({ specialty: `Specialty number ${i}`, count: i + 1 }));
  const patients = [
    { specialty: 'Specialty number 0', count: 5 },
    { specialty: 'Patients only', count: 2 },
  ];

  it('keeps every specialty (no top-10 or top-8 cut)', () => {
    expect(specialtyBarData(clinicians, false)?.count).toBe(14);
    const merged = mergeSpecialties(clinicians, patients);
    expect(merged).toHaveLength(15);
    expect(comparisonLineData(merged, false)?.count).toBe(15);
    expect(showingAllText(15)).toBe('Showing all 15 specialties');
    expect(showingAllText(1)).toBe('Showing all 1 specialty');
  });

  it('merges as the web: clinician order with patient counts, then patient-only ones', () => {
    const merged = mergeSpecialties(clinicians.slice(0, 2), patients);
    expect(merged).toEqual([
      { specialty: 'Specialty number 0', clinicians: 1, patients: 5 },
      { specialty: 'Specialty number 1', clinicians: 2, patients: 0 },
      { specialty: 'Patients only', clinicians: 0, patients: 2 },
    ]);
  });

  it('leaves out zero counts and says null when nothing is left', () => {
    expect(specialtyBarData([{ specialty: 'A', count: 0 }] as any, false)).toBeNull();
    expect(comparisonLineData([], false)).toBeNull();
  });

  it('spread view: fuller labels and a wider chart', () => {
    expect(chartLabel('Orthopedic surgery', false)).toBe('Orthop…');
    expect(chartLabel('Orthopedic surgery', true)).toBe('Orthopedic surge…');
    expect(chartLabel('ENT', false)).toBe('ENT');
    expect(chartWidth(2, 300, false)).toBe(300);
    expect(chartWidth(14, 300, false)).toBe(616);
    expect(chartWidth(14, 300, true)).toBe(1540);
  });
});

describe('phone builds', () => {
  const row = (userId: string, name: string, status: PhoneBuildRow['status']): PhoneBuildRow =>
    ({ userId, name, email: `${userId}@example.test`, status, platform: 'ios', label: '1.0 (5)', lastSeenAt: '' }) as any;

  it("groups a person's phones together, in the route's order", () => {
    const people = groupPhoneBuildsByPerson([row('u1', 'Ana', 'ok'), row('u1', 'Ana', 'unknown'), row('u2', 'Ben', 'ok')]);
    expect(people.map(p => [p.name, p.phones.length])).toEqual([
      ['Ana', 2],
      ['Ben', 1],
    ]);
    expect(groupPhoneBuildsByPerson([])).toEqual([]);
  });

  it("says each phone's standing in words", () => {
    expect(phoneBuildStatusText('below_minimum')).toBe('Below the minimum');
    expect(phoneBuildStatusText('unknown')).toBe('Unknown build');
    expect(phoneBuildStatusText('ok' as any)).toBe('Up to date');
  });
});
