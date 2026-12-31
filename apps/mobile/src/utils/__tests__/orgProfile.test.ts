import { DEMO_NOTICE } from '@firstline/shared/demo';
import {
  demoInfoOf,
  FIRSTLINE_NAME,
  hasOrgName,
  interpretProfileResponse,
  isLogoFallbackUrl,
  logoCacheFileName,
  normalizeServerKey,
  ORG_PROFILE_FETCH_HEADERS,
  orgProfileFetchUrl,
  orgProfileStorageKey,
  parseCachedOrgProfile,
  parseDemoInfo,
  parseOrgProfile,
  parseSpecialtyFields,
  blocksScreenshots,
  parseServerServices,
  resolveServerUrl,
  withBetaFeatures,
  parseDemoEntry,
} from '../orgProfile';

const fullProfile = {
  name: 'Test Clinic',
  displayName: 'Test Clinic',
  shortName: 'TC',
  contactEmail: 'hello@test.clinic',
  contactPhone: null,
  website: null,
  logoHash: 'abc123',
  logoUrls: {
    '64': '/api/org/logo/64?v=abc123',
    '180': '/api/org/logo/180?v=abc123',
    '192': '/api/org/logo/192?v=abc123',
    '512': '/api/org/logo/512?v=abc123',
  },
  primaryColor: '#7f1d1d',
  secondaryColor: null,
  brandPatientPages: false,
  showPoweredBy: true,
  staffDocumentVersions: { staff_terms: 'v-terms', staff_privacy: null },
};

describe('normalizeServerKey', () => {
  it('treats case, trailing slashes and default ports as the same server', () => {
    const key = 'https://clinic.example.org';
    expect(normalizeServerKey('https://Clinic.Example.org/')).toBe(key);
    expect(normalizeServerKey('  HTTPS://clinic.example.org:443//  ')).toBe(key);
    expect(normalizeServerKey('https://clinic.example.org?x=1#top')).toBe(key);
  });

  it('keeps non-default ports, http and paths apart', () => {
    expect(normalizeServerKey('http://5.161.10.20:3000/')).toBe('http://5.161.10.20:3000');
    expect(normalizeServerKey('http://localhost:80')).toBe('http://localhost');
    expect(normalizeServerKey('https://host.org:8443')).toBe('https://host.org:8443');
    expect(normalizeServerKey('http://clinic.example.org')).not.toBe(
      normalizeServerKey('https://clinic.example.org'),
    );
    expect(normalizeServerKey('https://host.org/Emr/')).toBe('https://host.org/Emr');
  });

  it('drops credentials and rejects non-URLs', () => {
    expect(normalizeServerKey('https://user:pw@host.org')).toBe('https://host.org');
    expect(normalizeServerKey('')).toBe('');
    expect(normalizeServerKey(null)).toBe('');
    expect(normalizeServerKey('ftp://host.org')).toBe('');
    expect(normalizeServerKey('host.org')).toBe('');
  });

  it('builds per-server storage keys', () => {
    expect(orgProfileStorageKey('https://a.org')).toBe('@fajr_emr:orgProfile:https://a.org');
    expect(orgProfileStorageKey('https://a.org')).not.toBe(orgProfileStorageKey('https://b.org'));
  });
});

describe('logoCacheFileName', () => {
  it('is file-system safe and changes with server and hash', () => {
    const a = logoCacheFileName('http://5.161.10.20:3000', 'abc123');
    expect(a).toMatch(/^[A-Za-z0-9_.-]+$/);
    expect(a.endsWith('.png')).toBe(true);
    expect(a).not.toBe(logoCacheFileName('http://5.161.10.20:3000', 'def456'));
    expect(a).not.toBe(logoCacheFileName('https://other.org', 'abc123'));
  });
});

describe('resolveServerUrl', () => {
  it('joins relative paths onto the base and leaves absolute URLs alone', () => {
    expect(resolveServerUrl('https://a.org/', '/api/org/logo/512?v=1')).toBe(
      'https://a.org/api/org/logo/512?v=1',
    );
    expect(resolveServerUrl('https://a.org', 'api/x')).toBe('https://a.org/api/x');
    expect(resolveServerUrl('https://a.org', 'https://cdn.org/l.png')).toBe('https://cdn.org/l.png');
  });
});

describe('asking for the profile past the HTTP cache', () => {
  it('the address changes with the time, so no cache holds an answer for it', () => {
    expect(orgProfileFetchUrl('https://a.org/', 1000)).toBe('https://a.org/api/org/profile?fresh=1000');
    expect(orgProfileFetchUrl('https://a.org', 2500.4)).toBe('https://a.org/api/org/profile?fresh=2500');
    expect(orgProfileFetchUrl('http://localhost:3000', 1)).not.toBe(orgProfileFetchUrl('http://localhost:3000', 2));
  });

  it('the request says it wants the server\'s own answer', () => {
    expect(ORG_PROFILE_FETCH_HEADERS).toEqual({ Accept: 'application/json', 'Cache-Control': 'no-cache', Pragma: 'no-cache' });
  });
});

describe('withBetaFeatures', () => {
  it('replaces the list of beta features and keeps the rest of the profile', () => {
    const profile = parseOrgProfile({ ...fullProfile, betaFeatures: ['anesthesia_record'] })!;
    const off = withBetaFeatures(profile, []);
    expect(off.betaFeatures).toEqual([]);
    expect({ ...off, betaFeatures: profile.betaFeatures }).toEqual(profile);
    // The profile it was made from is not changed.
    expect(profile.betaFeatures).toEqual(['anesthesia_record']);
    expect(withBetaFeatures(off, ['anesthesia_record']).betaFeatures).toEqual(['anesthesia_record']);
  });
});

describe('isLogoFallbackUrl', () => {
  it('spots the redirect to the Firstline icon', () => {
    expect(isLogoFallbackUrl('https://a.org/icon.png')).toBe(true);
    expect(isLogoFallbackUrl('https://a.org/api/org/logo/512?v=abc')).toBe(false);
    expect(isLogoFallbackUrl('')).toBe(false);
    expect(isLogoFallbackUrl(undefined)).toBe(false);
  });
});

describe('the specialty fields in the profile (org-modules D7, Phase 5)', () => {
  const medicine = {
    key: 'medicine',
    name: 'Medicine',
    beta: false,
    specialties: [
      { id: 'a', key: 'medicine_family', name: 'Family medicine', onPatients: true },
      { id: 'b', key: 'medicine_pediatrics', name: 'Pediatrics', onPatients: true },
    ],
  };

  it('keeps the fields the server sent, so an offline phone offers them from the cache', () => {
    const p = parseOrgProfile({ ...fullProfile, specialtyFields: [medicine] });
    expect(p?.specialtyFields).toEqual([medicine]);
    // The cache goes through the same parser.
    expect(parseOrgProfile(JSON.parse(JSON.stringify(p)))?.specialtyFields).toEqual([medicine]);
  });

  it('leaves the field out when the server sent none (the eight orthopedic names)', () => {
    expect(parseOrgProfile(fullProfile)).not.toHaveProperty('specialtyFields');
    expect(parseSpecialtyFields(null)).toBeUndefined();
    expect(parseSpecialtyFields('medicine')).toBeUndefined();
  });

  it('drops fields and names it cannot use, and keeps an empty list empty', () => {
    expect(parseSpecialtyFields([])).toEqual({ specialtyFields: [] });
    expect(
      parseSpecialtyFields([
        null,
        { key: '', name: 'x', specialties: [] },
        { key: 'mental_health', name: 'Mental health', beta: true, specialties: [{ name: ' ' }, { name: 'Psychiatry' }, 7] },
      ]),
    ).toEqual({
      specialtyFields: [
        {
          key: 'mental_health',
          name: 'Mental health',
          beta: true,
          specialties: [{ id: '', key: '', name: 'Psychiatry', onPatients: true }],
        },
      ],
    });
  });
});

describe("the organisation's word for mission (programs D2)", () => {
  it('keeps a known word, so the dashboard and Profile read it (Program for a telehealth demo visitor)', () => {
    const p = parseOrgProfile({ ...fullProfile, missionWord: 'program' });
    expect(p?.missionWord).toBe('program');
    expect(parseOrgProfile(JSON.parse(JSON.stringify(p)))?.missionWord).toBe('program');
  });

  it('leaves out a missing or unknown word (read as Mission)', () => {
    expect(parseOrgProfile(fullProfile)).not.toHaveProperty('missionWord');
    expect(parseOrgProfile({ ...fullProfile, missionWord: 'Program' })).not.toHaveProperty('missionWord');
    expect(parseOrgProfile({ ...fullProfile, missionWord: 7 })).not.toHaveProperty('missionWord');
  });
});

describe('parseOrgProfile', () => {
  it('keeps a full profile as is', () => {
    expect(parseOrgProfile(fullProfile)).toEqual(fullProfile);
  });

  it('falls back to Firstline on a fresh install', () => {
    const p = parseOrgProfile({ name: null, displayName: '', logoHash: null, logoUrls: null });
    expect(p?.displayName).toBe(FIRSTLINE_NAME);
    expect(p?.shortName).toBe(FIRSTLINE_NAME);
    expect(p?.logoUrls).toBeNull();
    expect(p?.showPoweredBy).toBe(true);
    expect(p?.staffDocumentVersions).toEqual({ staff_terms: null, staff_privacy: null });
    expect(hasOrgName(p)).toBe(false);
  });

  it('drops a logo with missing sizes or no hash', () => {
    const missingSize = { ...fullProfile, logoUrls: { '512': '/x' } };
    expect(parseOrgProfile(missingSize)?.logoUrls).toBeNull();
    expect(parseOrgProfile(missingSize)?.logoHash).toBeNull();
    expect(parseOrgProfile({ ...fullProfile, logoHash: null })?.logoUrls).toBeNull();
  });

  it('keeps the advertised service addresses, and nothing when absent', () => {
    expect(parseOrgProfile(fullProfile)?.services).toBeUndefined();
    const withServices = {
      ...fullProfile,
      services: { powersync: 'https://sync.test.clinic/', livekit: 'wss://lk.test.clinic' },
    };
    expect(parseOrgProfile(withServices)?.services).toEqual({
      powersync: 'https://sync.test.clinic',
      livekit: 'wss://lk.test.clinic',
    });
    const unset = { ...fullProfile, services: { powersync: null, livekit: null } };
    expect(parseOrgProfile(unset)?.services).toEqual({ powersync: null, livekit: null });
  });

  it('drops service addresses that are not usable', () => {
    expect(
      parseServerServices({ powersync: 'javascript:alert(1)', livekit: 'https://lk.x.org' }),
    ).toEqual({ powersync: null, livekit: 'https://lk.x.org' });
    expect(parseServerServices({ powersync: 'wss://sync.x.org', livekit: 'ftp://x' })).toEqual({
      powersync: null,
      livekit: null,
    });
    expect(parseServerServices({ powersync: 'https://a b', livekit: 42 })).toEqual({
      powersync: null,
      livekit: null,
    });
    expect(parseServerServices(null)).toBeUndefined();
    expect(parseServerServices([])).toBeUndefined();
  });

  it('release build: drops advertised http:// and ws:// service addresses', () => {
    const g = globalThis as { __DEV__?: boolean };
    const before = g.__DEV__;
    const services = {
      powersync: 'http://sync.x.org',
      livekit: 'ws://lk.x.org',
    };
    try {
      g.__DEV__ = false;
      expect(parseServerServices(services)).toEqual({ powersync: null, livekit: null });
      expect(
        parseServerServices({ powersync: 'https://sync.x.org', livekit: 'wss://lk.x.org' }),
      ).toEqual({ powersync: 'https://sync.x.org', livekit: 'wss://lk.x.org' });
    } finally {
      g.__DEV__ = before;
    }
    // A development build keeps them, for a local server.
    expect(parseServerServices(services)).toEqual(services);
  });

  it('keeps the phones\' offline code list when the server names one (Q93)', () => {
    expect(parseOrgProfile({ ...fullProfile, phoneCodeList: 'extended' })?.phoneCodeList).toBe('extended');
    expect(parseOrgProfile({ ...fullProfile, phoneCodeList: 'everything' })).not.toHaveProperty('phoneCodeList');
    expect(parseOrgProfile(fullProfile)).not.toHaveProperty('phoneCodeList');
  });

  it('keeps the beta features the organization switched on (anesthesia plan, D21)', () => {
    expect(parseOrgProfile({ ...fullProfile, betaFeatures: ['anesthesia_record'] })?.betaFeatures).toEqual(['anesthesia_record']);
    expect(parseOrgProfile({ ...fullProfile, betaFeatures: [] })?.betaFeatures).toEqual([]);
    // Only strings are keys; anything else in the list is dropped.
    expect(parseOrgProfile({ ...fullProfile, betaFeatures: ['anesthesia_record', 7, null] })?.betaFeatures).toEqual(['anesthesia_record']);
    // An older server sends no list, and a broken one is not a list: both read as "all off".
    expect(parseOrgProfile(fullProfile)).not.toHaveProperty('betaFeatures');
    expect(parseOrgProfile({ ...fullProfile, betaFeatures: 'anesthesia_record' })).not.toHaveProperty('betaFeatures');
  });

  it('rejects things that are not a profile', () => {
    expect(parseOrgProfile(null)).toBeNull();
    expect(parseOrgProfile('<html>')).toBeNull();
    expect(parseOrgProfile([])).toBeNull();
    expect(parseOrgProfile({ message: 'Not found' })).toBeNull();
  });
});

describe('interpretProfileResponse', () => {
  it('maps 200, 404 and errors', () => {
    expect(interpretProfileResponse(200, fullProfile)).toEqual({
      kind: 'profile',
      profile: fullProfile,
    });
    expect(interpretProfileResponse(404, null)).toEqual({ kind: 'none' });
    expect(interpretProfileResponse(500, null)).toEqual({ kind: 'error' });
    expect(interpretProfileResponse(502, fullProfile)).toEqual({ kind: 'error' });
    // A captive portal or proxy page answering 200 with HTML.
    expect(interpretProfileResponse(200, null)).toEqual({ kind: 'error' });
  });
});

describe('parseCachedOrgProfile', () => {
  it('round-trips a cache entry, including "no profile"', () => {
    const entry = { profile: fullProfile, logoFile: 'f.png', logoHash: 'abc123', fetchedAt: 5 };
    expect(parseCachedOrgProfile(JSON.stringify(entry))).toEqual(entry);
    const none = { profile: null, logoFile: null, logoHash: null, fetchedAt: 1 };
    expect(parseCachedOrgProfile(JSON.stringify(none))).toEqual(none);
  });

  it('ignores missing or broken entries', () => {
    expect(parseCachedOrgProfile(undefined)).toBeNull();
    expect(parseCachedOrgProfile('{not json')).toBeNull();
    expect(parseCachedOrgProfile(JSON.stringify({ profile: { foo: 1 } }))).toBeNull();
  });
});

describe('hasOrgName', () => {
  it('is true only for a name the organization set', () => {
    expect(hasOrgName(parseOrgProfile(fullProfile))).toBe(true);
    expect(hasOrgName(parseOrgProfile({ ...fullProfile, name: 'Firstline' }))).toBe(false);
    expect(hasOrgName(null)).toBe(false);
  });
});

describe('demo (docs/features/demo-mode-contract.md, section 1)', () => {
  const demo = { roles: ['admin'], notice: 'Demo. Made-up patients.' };

  it('is not a demo when the field is missing: every older server', () => {
    const profile = parseOrgProfile(fullProfile);
    expect(profile).not.toBeNull();
    expect(profile && 'demo' in profile).toBe(false);
    expect(demoInfoOf(profile)).toBeNull();
    expect(demoInfoOf(null)).toBeNull();
    expect(demoInfoOf(undefined)).toBeNull();
  });

  it('is not a demo when the field is null or not the agreed shape', () => {
    for (const value of [null, true, 'yes', 1, [], {}, { notice: 'Demo' }, { roles: 'admin' }]) {
      expect(demoInfoOf(parseOrgProfile({ ...fullProfile, demo: value }))).toBeNull();
    }
  });

  it('is a demo when the server says so, with its roles and banner line', () => {
    const profile = parseOrgProfile({ ...fullProfile, demo });
    expect(demoInfoOf(profile)).toEqual(demo);
  });

  it('leaves out roles this version does not know and fills a missing notice', () => {
    expect(parseDemoInfo({ roles: ['admin', 'owner', 7, 'triage'] })).toEqual({
      roles: ['admin', 'triage'],
      notice: DEMO_NOTICE,
    });
    expect(parseDemoInfo({ roles: [], notice: '   ' })).toEqual({ roles: [], notice: DEMO_NOTICE });
  });

  it("drops the second entry line older servers sent: the notice says the same", () => {
    expect(parseDemoInfo({ ...demo, entryNote: 'Your demo account is yours alone.' })).toEqual(demo);
    expect(parseDemoInfo(demo)).toEqual(demo);
  });

  it("keeps what the entry may ask about, as the server words it, and through the per-server cache", () => {
    const entry = {
      kinds: [
        { role: 'triage', label: 'Triage' },
        { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: ['Foot & Ankle', 'Spine'] },
        { role: 'anesthesia', label: 'Clinician', field: 'Anesthesia', beta: true },
      ],
      guides: { doctor: 'https://docs.example.org/start/clinician' },
    };
    expect(parseDemoInfo({ ...demo, entry })).toEqual({ ...demo, entry });
    // A role word this version has never heard of is kept: the server words every kind.
    const newer = { kinds: [{ role: 'pharmacy', label: 'Pharmacist' }], guides: {} };
    expect(parseDemoEntry(newer)).toEqual(newer);
    const cached = parseCachedOrgProfile(
      JSON.stringify({ profile: { ...fullProfile, demo: { ...demo, entry } }, logoFile: null, logoHash: null, fetchedAt: 1 }),
    );
    expect(demoInfoOf(cached?.profile)?.entry).toEqual(entry);
  });

  it("keeps a kind's names for an answer to the setup question (a telehealth clinician's Medicine names)", () => {
    const doctor = {
      role: 'doctor',
      label: 'Clinician',
      field: 'Orthopedics',
      specialties: ['Spine'],
      forSetup: { telehealth: { field: 'Medicine', specialties: ['Family medicine', 'Cardiology'] } },
    };
    const entry = { kinds: [doctor], guides: {} };
    expect(parseDemoEntry(entry)).toEqual(entry);
    // Unknown answers, empty or broken lists and long texts are left out.
    expect(
      parseDemoEntry({
        kinds: [{ ...doctor, forSetup: { pilot: { field: 'X' }, surgical: {}, telehealth: { field: 'x'.repeat(81), specialties: ['Cardiology', 'Cardiology', 7] } } }],
        guides: {},
      })?.kinds[0].forSetup,
    ).toEqual({ telehealth: { specialties: ['Cardiology'] } });
    expect(parseDemoEntry({ kinds: [{ ...doctor, forSetup: 'telehealth' }], guides: {} })?.kinds[0]).not.toHaveProperty('forSetup');
  });

  it('a server from before the entry asked questions has no entry: the two buttons', () => {
    expect(parseDemoInfo(demo)).toEqual(demo);
    expect('entry' in (parseDemoInfo(demo) as object)).toBe(false);
    for (const value of [null, 7, 'x', [], {}, { kinds: 'all' }, { kinds: [] }, { kinds: [null, 7, {}, { role: 'triage' }, { label: 'Triage' }] }]) {
      expect(parseDemoEntry(value)).toBeUndefined();
      expect(parseDemoInfo({ ...demo, entry: value })).toEqual(demo);
    }
  });

  it('leaves out what is not a kind, lists a word once and keeps texts short', () => {
    const long = 'x'.repeat(81);
    expect(
      parseDemoEntry({
        kinds: [
          { role: 'triage', label: ' Triage ' },
          { role: 'triage', label: 'Triage again' },
          { role: 'Surgeon', label: 'Clinician' },
          { role: 'doctor', label: long },
          { role: 'doctor', label: 'Clinician', field: long, specialties: ['Spine', 'Spine', 7, '', long, ' Hand '], beta: 'yes' },
          { role: 'mental', label: 'Clinician', field: 'Mental health', specialties: [], beta: true },
        ],
        guides: { doctor: 'http://plain.example.org', triage: 'https://docs.example.org/t', 'Not a role': 'https://docs.example.org/x', admin: 7 },
        extra: 'ignored',
      }),
    ).toEqual({
      kinds: [
        { role: 'triage', label: 'Triage' },
        { role: 'doctor', label: 'Clinician', specialties: ['Spine', 'Hand'] },
        { role: 'mental', label: 'Clinician', field: 'Mental health', beta: true },
      ],
      guides: { triage: 'https://docs.example.org/t' },
    });
  });

  it('survives the per-server cache, and so does "not a demo"', () => {
    const cached = (profile: unknown) =>
      parseCachedOrgProfile(JSON.stringify({ profile, logoFile: null, logoHash: null, fetchedAt: 1 }));
    expect(demoInfoOf(cached({ ...fullProfile, demo })?.profile)).toEqual(demo);
    expect(demoInfoOf(cached(fullProfile)?.profile)).toBeNull();
    expect(demoInfoOf(cached(null)?.profile)).toBeNull();
  });
});

describe('screenshot blocking (admin Privacy Settings)', () => {
  it('keeps the server\'s answer, and through the per-server cache', () => {
    expect(parseOrgProfile({ ...fullProfile, blockScreenshots: false })?.blockScreenshots).toBe(false);
    expect(parseOrgProfile({ ...fullProfile, blockScreenshots: true })?.blockScreenshots).toBe(true);
    const cached = parseCachedOrgProfile(
      JSON.stringify({ profile: { ...fullProfile, blockScreenshots: false }, logoFile: null, logoHash: null, fetchedAt: 1 }),
    );
    expect(blocksScreenshots(cached?.profile)).toBe(false);
  });

  it('blocks unless the organisation switched it off (older servers, no profile, odd values)', () => {
    expect(blocksScreenshots(null)).toBe(true);
    expect(blocksScreenshots(parseOrgProfile(fullProfile))).toBe(true);
    expect(blocksScreenshots(parseOrgProfile({ ...fullProfile, blockScreenshots: 'no' }))).toBe(true);
    expect(blocksScreenshots(parseOrgProfile({ ...fullProfile, blockScreenshots: false }))).toBe(false);
  });
});
