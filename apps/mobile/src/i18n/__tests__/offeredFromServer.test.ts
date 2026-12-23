// The phone learns the offered languages from the server it points at, end to end and
// offline first: the real profile store (services/OrgProfileService), the real profile reader
// (utils/orgProfile) and the real language store (i18n/index). Only the phone itself is a
// stand-in: its storage, its network, the address it points at, its device language, and
// whether the build looks its text up.
//
// Each `open()` is a fresh start of the app with the phone's storage kept.
export {};

type Json = Record<string, unknown>;

const A = 'https://clinic-a.example.org';
const B = 'https://clinic-b.example.org';

// The phone. Kept outside the modules, so it outlives a restart.
const mockPhone = {
  storage: new Map<string, string>(),
  marked: true,
  deviceTags: ['en-US'] as string[],
  deviceReads: 0,
  server: A,
  /** What each server answers at /api/org/profile; 'down' = no connection; a number = that status. */
  answers: new Map<string, Json | 'down' | number>(),
  fetches: [] as string[],
};

jest.mock('../../config', () => ({
  getBaseUrl: () => mockPhone.server,
  setServerServices: jest.fn(),
}));
jest.mock('../../utils/mmkv', () => ({
  storage: {
    getString: (key: string) => mockPhone.storage.get(key),
    set: (key: string, value: string) => {
      mockPhone.storage.set(key, String(value));
    },
    remove: (key: string) => {
      mockPhone.storage.delete(key);
    },
  },
}));
// The profile store reaches the same storage through utils/storage.
jest.mock('../../utils/storage', () => ({ storage: jest.requireMock('../../utils/mmkv').storage }));
jest.mock('../buildMark', () => ({ buildIsMarked: () => mockPhone.marked }));
jest.mock('../device', () => ({
  deviceLanguageTags: () => {
    mockPhone.deviceReads += 1;
    return mockPhone.deviceTags;
  },
}));

const PROFILE = { name: 'Example Clinic', displayName: 'Example Clinic', logoHash: null, logoUrls: null };
const ALL = { ...PROFILE, uiLanguages: ['en', 'ar', 'de'] };

const realFetch = global.fetch;
const fetchStandIn = jest.fn(async (url: string) => {
  mockPhone.fetches.push(url);
  const base = [...mockPhone.answers.keys()].find((address) => url.startsWith(`${address}/api/org/profile`));
  const answer = base ? mockPhone.answers.get(base) : 'down';
  if (answer === undefined || answer === 'down') throw new Error('Network request failed');
  if (typeof answer === 'number') return { ok: false, status: answer, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => answer };
});

interface Run {
  langs: typeof import('../index');
  profiles: typeof import('../../services/OrgProfileService')['orgProfileStore'];
  facade: typeof import('@firstline/shared/i18n');
  drafts: typeof import('@firstline/shared/constants/patientDraftLanguages');
  patientLanguages: typeof import('@firstline/shared/constants/languages');
  native: { allowRTL: jest.SpyInstance; forceRTL: jest.SpyInstance; alert: jest.SpyInstance };
}

/** Closes the app and opens it again: every module is loaded anew, the storage stays. */
function open(startedRtl = false): Run {
  jest.resetModules();
  const RN = require('react-native');
  RN.I18nManager.isRTL = startedRtl;
  const native = {
    allowRTL: jest.spyOn(RN.I18nManager, 'allowRTL').mockImplementation(() => undefined),
    forceRTL: jest.spyOn(RN.I18nManager, 'forceRTL').mockImplementation(() => undefined),
    alert: jest.spyOn(RN.Alert, 'alert').mockImplementation(() => undefined),
  };
  // The order of App.tsx: the language is started while the file loads, before any fetch.
  const langs = require('../index');
  langs.startLanguage();
  return {
    langs,
    profiles: require('../../services/OrgProfileService').orgProfileStore,
    facade: require('@firstline/shared/i18n'),
    drafts: require('@firstline/shared/constants/patientDraftLanguages'),
    patientLanguages: require('@firstline/shared/constants/languages'),
    native,
  };
}

/** Settings → Server: the app now points at another address (ServerSwitchService). */
function pointAt(run: Run, address: string) {
  mockPhone.server = address;
  return run.profiles.refresh();
}

const cachedProfile = (address: string): Json | null => {
  const raw = mockPhone.storage.get(`@fajr_emr:orgProfile:${address}`);
  return raw ? (JSON.parse(raw).profile as Json | null) : null;
};

beforeEach(() => {
  mockPhone.storage.clear();
  mockPhone.marked = true;
  mockPhone.deviceTags = ['en-US'];
  mockPhone.deviceReads = 0;
  mockPhone.server = A;
  mockPhone.answers.clear();
  mockPhone.fetches.length = 0;
  fetchStandIn.mockClear();
  global.fetch = fetchStandIn as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

describe('first start, before any profile has arrived', () => {
  it('is English with no language row, also on an Arabic phone, and asks nobody', () => {
    mockPhone.deviceTags = ['ar-JO'];
    const run = open();
    expect(run.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(run.facade.getLanguage()).toBe('en');
    // Nothing was fetched to decide this, and the device was not asked for its language.
    expect(mockPhone.fetches).toEqual([]);
    expect(mockPhone.deviceReads).toBe(0);
    expect(run.drafts.switchedOnPatientDraftLanguages()).toEqual([]);
  });

  it('stays so while the server cannot be reached', async () => {
    mockPhone.answers.set(A, 'down');
    const run = open();
    await run.profiles.refresh();
    expect(mockPhone.fetches).toHaveLength(1);
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(cachedProfile(A)).toBeNull();
  });

  it('the profile arrives: the languages are offered at once, the language in use changes at the next start', async () => {
    mockPhone.deviceTags = ['ar-JO'];
    mockPhone.answers.set(A, { ...ALL, patientDraftLanguages: ['German'] });
    const first = open();
    const seen: string[][] = [];
    first.profiles.subscribe(() => seen.push([...first.langs.offeredLanguagesNow()]));
    await first.profiles.refresh();

    // The row in Settings is told (it listens to the profile store) and can now be drawn.
    expect(seen).toEqual([['en', 'ar', 'de']]);
    expect(first.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);
    // This run started in English and stays in English: nothing switches under the person.
    expect(first.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(first.facade.getLanguage()).toBe('en');
    // The phone's own copy holds the field, for the starts without a connection.
    expect(cachedProfile(A)?.uiLanguages).toEqual(['en', 'ar', 'de']);

    // Next start, no connection: the Arabic phone starts in Arabic from the cached profile.
    mockPhone.answers.set(A, 'down');
    const second = open();
    expect(second.langs.startLanguage()).toEqual({ lang: 'ar', from: 'device' });
    expect(second.facade.getLanguage()).toBe('ar');
    expect(second.facade.isRtl()).toBe(true);
    expect(mockPhone.storage.has('ui_language')).toBe(false);
  });
});

describe('the cached profile offers Arabic and the server later stops offering it', () => {
  async function arabicChosen() {
    mockPhone.answers.set(A, ALL);
    const run = open();
    await run.profiles.refresh();
    expect(run.langs.chooseLanguage('ar')).toBe(true);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
  }

  it('this run keeps its language, the row goes; from the next start the app is English and the choice is kept', async () => {
    await arabicChosen();

    // Reopened, mirrored, still offline: Arabic from the cache.
    mockPhone.answers.set(A, 'down');
    const running = open(true);
    expect(running.langs.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });

    // The server is reached and no longer offers languages (UI_LANGUAGES unset there).
    mockPhone.answers.set(A, PROFILE);
    await running.profiles.refresh();
    expect(running.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(cachedProfile(A) && 'uiLanguages' in (cachedProfile(A) as Json)).toBe(false);
    // Screens of this run keep their Arabic text; the app does not switch by itself.
    expect(running.langs.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });
    expect(running.facade.getLanguage()).toBe('ar');
    expect(running.langs.chooseLanguage('ar')).toBe(false);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');

    // Next start (the run before was mirrored): English, the choice still stored, React
    // Native asked for left to right, the notice once.
    mockPhone.answers.set(A, 'down');
    const english = open(true);
    expect(english.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(english.facade.getLanguage()).toBe('en');
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
    english.langs.settleDirectionAtStart();
    expect(english.native.forceRTL.mock.calls).toEqual([[false]]);
    expect(english.native.allowRTL.mock.calls).toEqual([[false]]);
    expect(english.native.alert).toHaveBeenCalledTimes(1);
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('ltr');

    // The start after that: left to right, nothing asked, no notice.
    const settled = open(false);
    settled.langs.settleDirectionAtStart();
    expect(settled.native.forceRTL).not.toHaveBeenCalled();
    expect(settled.native.alert).not.toHaveBeenCalled();
  });

  it('the server offers Arabic again: the kept choice counts again, one start after the profile arrived', async () => {
    await arabicChosen();
    mockPhone.answers.set(A, PROFILE);
    await open(true).profiles.refresh();
    expect(open(true).langs.startLanguage().lang).toBe('en');

    mockPhone.answers.set(A, ALL);
    const fetching = open(false);
    expect(fetching.langs.startLanguage().lang).toBe('en');
    await fetching.profiles.refresh();
    expect(fetching.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);

    mockPhone.answers.set(A, 'down');
    const back = open(false);
    expect(back.langs.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });
  });

  it('the server keeps German and drops Arabic: English at the next start, German can be picked', async () => {
    await arabicChosen();
    mockPhone.answers.set(A, { ...PROFILE, uiLanguages: ['en', 'de'] });
    await open(true).profiles.refresh();
    const next = open(true);
    expect(next.langs.startLanguage()).toEqual({ lang: 'en', from: 'device' });
    expect(next.langs.offeredLanguagesNow()).toEqual(['en', 'de']);
    expect(next.langs.chooseLanguage('ar')).toBe(false);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
  });

  it('an answer that is not a profile, or an error, changes nothing: the cache stays', async () => {
    await arabicChosen();
    for (const answer of [500, 503, { error: 'Internal Server Error' }] as const) {
      mockPhone.answers.set(A, answer as Json | number);
      const run = open(true);
      await run.profiles.refresh();
      expect(run.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);
    }
    expect(open(true).langs.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });
  });

  it('a server from before the profile route (404): no profile, English only from the next start', async () => {
    await arabicChosen();
    mockPhone.answers.set(A, 404);
    const run = open(true);
    await run.profiles.refresh();
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(open(true).langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
  });
});

describe('the phone is pointed at another server (Settings → Server)', () => {
  it('follows that server’s profile at once; each server’s copy is kept; the choice belongs to the phone', async () => {
    mockPhone.answers.set(A, { ...ALL, patientDraftLanguages: ['German'] });
    mockPhone.answers.set(B, 'down');
    const run = open();
    await run.profiles.refresh();
    run.langs.chooseLanguage('ar');
    expect(run.drafts.switchedOnPatientDraftLanguages()).toEqual(['German']);

    // Server B, never seen and not reachable yet: nothing is known, so English only and no
    // draft patient language, at once. Nothing of server A carries over.
    await pointAt(run, B);
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(run.drafts.switchedOnPatientDraftLanguages()).toEqual([]);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');

    // B answers: it offers German only.
    mockPhone.answers.set(B, { ...PROFILE, uiLanguages: ['en', 'de'] });
    await run.profiles.refresh();
    expect(run.langs.offeredLanguagesNow()).toEqual(['en', 'de']);

    // Next start at B, offline: Arabic is not offered there, the choice is passed over.
    mockPhone.answers.set(B, 'down');
    const atB = open(true);
    expect(atB.langs.startLanguage()).toEqual({ lang: 'en', from: 'device' });
    expect(mockPhone.storage.get('ui_language')).toBe('ar');

    // Back to A, offline: its own cached profile is still there and the choice counts again.
    mockPhone.answers.set(A, 'down');
    await pointAt(atB, A);
    expect(atB.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);
    expect(atB.drafts.switchedOnPatientDraftLanguages()).toEqual(['German']);
    expect(open(false).langs.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });
  });
});

describe('a patient’s German on the phone', () => {
  it('is read as German only while the server the phone points at has switched it on', async () => {
    mockPhone.answers.set(A, PROFILE);
    const run = open();
    const { normalizeLanguage, offeredLanguagesList, Languages } = run.patientLanguages;
    // Before any profile, and with a profile that says nothing: English, eight languages.
    expect(normalizeLanguage('German')).toBe(Languages.ENGLISH);
    await run.profiles.refresh();
    expect(normalizeLanguage('German')).toBe(Languages.ENGLISH);
    expect(offeredLanguagesList()).toHaveLength(8);

    // The server switches German on: the next profile tells the shared rule, no restart.
    mockPhone.answers.set(A, { ...PROFILE, patientDraftLanguages: ['German'] });
    await run.profiles.refresh();
    expect(normalizeLanguage('German')).toBe(Languages.GERMAN);
    expect(offeredLanguagesList()).toHaveLength(9);
    // The eight languages of before are read as before.
    expect(normalizeLanguage('Arabic')).toBe(Languages.ARABIC);

    // A start without a connection: known from the cached profile, before any fetch.
    mockPhone.answers.set(A, 'down');
    const offline = open();
    expect(mockPhone.fetches).toHaveLength(2);
    expect(offline.patientLanguages.normalizeLanguage('German')).toBe(Languages.GERMAN);

    // The server switches it off again.
    mockPhone.answers.set(A, PROFILE);
    await offline.profiles.refresh();
    expect(offline.patientLanguages.normalizeLanguage('German')).toBe(Languages.ENGLISH);
  });

  it('does not depend on the build: a build without marks learns it too', async () => {
    mockPhone.marked = false;
    mockPhone.answers.set(A, { ...ALL, patientDraftLanguages: ['German'] });
    const run = open();
    await run.profiles.refresh();
    expect(run.drafts.switchedOnPatientDraftLanguages()).toEqual(['German']);
    // The staff languages stay off in such a build, whatever the server offers.
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(run.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
  });
});

describe('the build’s own languages (the build constant of the bundle)', () => {
  const NAME = '__FIRSTLINE_UI_LANGUAGES__';
  const madeWith = (value: string) => ((globalThis as Json)[NAME] = value);
  afterEach(() => {
    delete (globalThis as Json)[NAME];
  });

  it('a build made for English and German, a server that offers three: Arabic is never offered', async () => {
    madeWith('en,de');
    mockPhone.deviceTags = ['ar-JO'];
    mockPhone.answers.set(A, ALL);
    // Arabic was chosen under an earlier build that had it.
    mockPhone.storage.set('ui_language', 'ar');
    const first = open();
    await first.profiles.refresh();
    expect(first.langs.offeredLanguagesNow()).toEqual(['en', 'de']);
    // The server's own list is stored as sent: the next build may carry Arabic again.
    expect(cachedProfile(A)?.uiLanguages).toEqual(['en', 'ar', 'de']);

    const next = open();
    expect(next.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(next.langs.chooseLanguage('ar')).toBe(false);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
    expect(next.langs.chooseLanguage('de')).toBe(true);
    expect(next.facade.getLanguage()).toBe('de');
  });

  it('a build made for English only: English, whatever the marks, the server and the phone say', async () => {
    madeWith('en');
    mockPhone.deviceTags = ['ar-JO'];
    mockPhone.storage.set('ui_language', 'ar');
    mockPhone.answers.set(A, ALL);
    const first = open();
    await first.profiles.refresh();
    const next = open();
    expect(next.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(next.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(next.langs.chooseLanguage('de')).toBe(false);
  });

  it('a build made for three and a server that offers three: all three', async () => {
    madeWith('en,ar,de');
    mockPhone.answers.set(A, ALL);
    const first = open();
    await first.profiles.refresh();
    expect(first.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);
  });
});

describe('a profile that is broken or hostile', () => {
  it('offers nothing it should not, switches nothing on, and is stored without the bad values', async () => {
    mockPhone.deviceTags = ['ar-JO'];
    mockPhone.answers.set(A, {
      ...PROFILE,
      uiLanguages: ['fr', 'AR', { code: 'ar' }, ['de'], 7, null, 'xx'],
      patientDraftLanguages: 'German',
    });
    const run = open();
    await run.profiles.refresh();
    expect(run.langs.offeredLanguagesNow()).toEqual(['en']);
    expect(run.drafts.switchedOnPatientDraftLanguages()).toEqual([]);
    const stored = cachedProfile(A) as Json;
    expect(stored.displayName).toBe('Example Clinic');
    expect('uiLanguages' in stored).toBe(false);
    expect('patientDraftLanguages' in stored).toBe(false);
    expect(open().langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
  });

  it('a damaged copy in the phone’s storage: English, no crash, and the next good answer repairs it', async () => {
    mockPhone.storage.set(`@fajr_emr:orgProfile:${A}`, '{"profile":{"displayName":"X","uiLanguages":["ar"');
    mockPhone.answers.set(A, ALL);
    const run = open();
    expect(run.langs.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    await run.profiles.refresh();
    expect(run.langs.offeredLanguagesNow()).toEqual(['en', 'ar', 'de']);
  });
});
