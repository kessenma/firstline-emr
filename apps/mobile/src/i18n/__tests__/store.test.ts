// The language store (index.ts): what a start reads, what it sets, what a pick stores, and
// that nothing but its own two keys is ever written. Each `open()` is a fresh start of the
// app with the phone's storage kept.
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

export {};

type Json = Record<string, unknown>;

const AR = { Save: 'حفظ', Language: 'اللغة' };
const DE = { Save: 'Speichern', Language: 'Sprache' };

// The phone as the store sees it. Kept outside the modules, so it outlives a restart.
const mockPhone = {
  storage: new Map<string, string>(),
  storageLog: [] as string[],
  storageFails: false,
  marked: true,
  profile: { uiLanguages: ['en', 'ar', 'de'] } as Json | null,
  deviceTags: ['en-US'] as string[],
  deviceReads: 0,
  catalogs: { ar: AR, de: DE } as Record<string, Json | null>,
  catalogReads: [] as string[],
};

jest.mock('../../utils/mmkv', () => ({
  storage: {
    getString: (key: string) => {
      mockPhone.storageLog.push(`get ${key}`);
      if (mockPhone.storageFails) throw new Error('storage unreadable');
      return mockPhone.storage.get(key);
    },
    set: (key: string, value: string) => {
      mockPhone.storageLog.push(`set ${key}`);
      mockPhone.storage.set(key, String(value));
    },
    remove: (key: string) => {
      mockPhone.storageLog.push(`remove ${key}`);
      mockPhone.storage.delete(key);
    },
  },
}));
jest.mock('../../services/OrgProfileService', () => ({
  orgProfileStore: {
    getSnapshot: () => ({ profile: mockPhone.profile, logoUri: null }),
    subscribe: () => () => undefined,
  },
}));
jest.mock('../buildMark', () => ({ buildIsMarked: () => mockPhone.marked }));
jest.mock('../device', () => ({
  deviceLanguageTags: () => {
    mockPhone.deviceReads += 1;
    return mockPhone.deviceTags;
  },
}));
jest.mock('../catalogs', () => ({
  CARRIED_LANGUAGES: ['en', 'ar', 'de'],
  bundledCatalog: (lang: string) => {
    mockPhone.catalogReads.push(lang);
    return lang === 'en' ? null : (mockPhone.catalogs[lang] ?? {});
  },
  reviewStatusFile: () => ({}),
}));

interface Run {
  store: typeof import('../index');
  facade: typeof import('@firstline/shared/i18n');
  auto: typeof import('@firstline/shared/i18n/auto');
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
  const store = require('../index');
  return { store, facade: require('@firstline/shared/i18n'), auto: require('@firstline/shared/i18n/auto'), native };
}

const realFetch = global.fetch;
const fetchSpy = jest.fn(() => Promise.reject(new Error('the network must not be asked')));

beforeEach(() => {
  mockPhone.storage.clear();
  mockPhone.storageLog.length = 0;
  mockPhone.storageFails = false;
  mockPhone.marked = true;
  mockPhone.profile = { uiLanguages: ['en', 'ar', 'de'] };
  mockPhone.deviceTags = ['en-US'];
  mockPhone.deviceReads = 0;
  mockPhone.catalogs = { ar: AR, de: DE };
  mockPhone.catalogReads.length = 0;
  fetchSpy.mockClear();
  global.fetch = fetchSpy as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

const writes = () => mockPhone.storageLog.filter((line) => !line.startsWith('get '));

describe('start', () => {
  it('first start takes the device’s language when it is offered', () => {
    mockPhone.deviceTags = ['ar-JO', 'en-JO'];
    const { store, facade } = open();
    expect(store.startLanguage()).toEqual({ lang: 'ar', from: 'device' });
    expect(facade.getLanguage()).toBe('ar');
    expect(facade.isRtl()).toBe(true);
    expect(facade.t('Save')).toBe('حفظ');
    // A start never writes: the device's language is not stored as if it were a choice.
    expect(writes()).toEqual([]);
  });

  it('first start on a French phone is English, and nothing of the feature is loaded for it', () => {
    mockPhone.deviceTags = ['fr-FR'];
    const { store, facade } = open();
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(facade.getLanguage()).toBe('en');
    expect(mockPhone.catalogReads).toEqual([]);
  });

  it('is done when the call returns: nothing awaited, no network, the catalog already in place', () => {
    mockPhone.storage.set('ui_language', 'de');
    const { store, facade, auto } = open();
    const result = store.startLanguage();
    // Not a promise, and the very next line already reads German.
    expect(result).toEqual({ lang: 'de', from: 'choice' });
    expect(facade.t('Save')).toBe('Speichern');
    expect(auto.__t('Language')).toBe('Sprache');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mockPhone.catalogReads).toEqual(['de']);
  });

  it('runs once: a second call gives the same answer without reading again', () => {
    mockPhone.storage.set('ui_language', 'ar');
    const { store } = open();
    const first = store.startLanguage();
    const reads = mockPhone.storageLog.length;
    mockPhone.storage.set('ui_language', 'de');
    expect(store.startLanguage()).toBe(first);
    expect(mockPhone.storageLog.length).toBe(reads);
  });

  it('asks the device only when its answer can matter', () => {
    mockPhone.deviceTags = ['ar-JO'];
    open().store.startLanguage();
    expect(mockPhone.deviceReads).toBe(1);
    // A usable choice: the device is not asked.
    mockPhone.deviceReads = 0;
    mockPhone.storage.set('ui_language', 'de');
    expect(open().store.startLanguage()).toEqual({ lang: 'de', from: 'choice' });
    expect(mockPhone.deviceReads).toBe(0);
    // English only offered: neither.
    mockPhone.storage.delete('ui_language');
    mockPhone.profile = { uiLanguages: ['en'] };
    expect(open().store.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(mockPhone.deviceReads).toBe(0);
  });

  it('the server’s cached answer decides what is offered: nothing said means English only', () => {
    mockPhone.storage.set('ui_language', 'ar');
    mockPhone.deviceTags = ['ar-JO'];
    mockPhone.profile = null;
    const silent = open();
    expect(silent.store.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(silent.store.offeredLanguagesNow()).toEqual(['en']);
    // The choice is passed over, not erased: it counts again once the server offers it.
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
    mockPhone.profile = { uiLanguages: ['en', 'ar', 'de'] };
    expect(open().store.startLanguage()).toEqual({ lang: 'ar', from: 'choice' });
  });

  it('a server that offers German only: an Arabic choice falls back, German can be picked', () => {
    mockPhone.storage.set('ui_language', 'ar');
    mockPhone.profile = { uiLanguages: ['en', 'de'] };
    const { store } = open();
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'device' });
    expect(store.offeredLanguagesNow()).toEqual(['en', 'de']);
    expect(store.chooseLanguage('ar')).toBe(false);
    expect(mockPhone.storage.get('ui_language')).toBe('ar');
  });
});

describe('what can go wrong at start', () => {
  it('a damaged stored choice counts as none and is left alone', () => {
    mockPhone.storage.set('ui_language', '{"lang":"ar"}');
    const { store, facade } = open();
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'device' });
    expect(facade.getLanguage()).toBe('en');
    expect(writes()).toEqual([]);
  });

  it('storage that cannot be read: English, no crash', () => {
    mockPhone.storageFails = true;
    const { store, facade } = open();
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'device' });
    expect(() => store.settleDirectionAtStart()).not.toThrow();
    expect(facade.getLanguage()).toBe('en');
  });

  it('a catalog with nothing in it: the language and its direction stay, the text is English', () => {
    mockPhone.storage.set('ui_language', 'ar');
    mockPhone.catalogs = { ar: null };
    const { store, facade } = open();
    expect(store.startLanguage().lang).toBe('ar');
    expect(facade.isRtl()).toBe(true);
    // English for lack of a translation is one left-to-right run on a right-to-left screen.
    expect(facade.t('Save')).toBe(`${facade.LRI}Save${facade.PDI}`);
  });
});

describe('a pick', () => {
  it('is stored, used at once, and still there after the app is closed and opened', () => {
    const first = open();
    first.store.startLanguage();
    expect(first.store.chooseLanguage('de')).toBe(true);
    expect(mockPhone.storage.get('ui_language')).toBe('de');
    expect(first.facade.t('Save')).toBe('Speichern');
    expect(first.store.startLanguage()).toEqual({ lang: 'de', from: 'choice' });

    const second = open();
    expect(second.store.startLanguage()).toEqual({ lang: 'de', from: 'choice' });
    expect(second.facade.t('Save')).toBe('Speichern');
  });

  it('tells its listeners, so the picker draws again', () => {
    const { store } = open();
    store.startLanguage();
    // The same subscription React uses through useLanguageState.
    const seen: string[] = [];
    const React = require('react');
    const spy = jest.spyOn(React, 'useSyncExternalStore').mockImplementation(((subscribe: (l: () => void) => () => void, get: () => { lang: string }) => {
      subscribe(() => seen.push(get().lang));
      return get();
    }) as never);
    expect(store.useLanguageState().lang).toBe('en');
    store.chooseLanguage('ar');
    store.chooseLanguage('de');
    expect(seen).toEqual(['ar', 'de']);
    spy.mockRestore();
  });

  it('Arabic: asks React Native for right to left, records it, shows the notice once, in Arabic’s own run', () => {
    const { store, facade, native } = open();
    store.settleDirectionAtStart();
    native.allowRTL.mockClear();
    native.forceRTL.mockClear();
    expect(store.chooseLanguage('ar')).toBe(true);
    expect(native.allowRTL.mock.calls).toEqual([[true]]);
    expect(native.forceRTL.mock.calls).toEqual([[true]]);
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('rtl');
    expect(native.alert).toHaveBeenCalledTimes(1);
    expect(native.alert).toHaveBeenCalledWith('Close and reopen the app', 'The change of language is complete after that.');
    // The language was switched before the notice was built.
    expect(facade.getLanguage()).toBe('ar');
  });

  it('German from English: no change of direction, the notice all the same (open screens keep their text)', () => {
    const { store, native } = open();
    store.settleDirectionAtStart();
    store.chooseLanguage('de');
    expect(native.forceRTL.mock.calls.every(([value]) => value === false)).toBe(true);
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('ltr');
    expect(native.alert).toHaveBeenCalledTimes(1);
  });

  it('the language already in use: nothing happens, no notice', () => {
    mockPhone.storage.set('ui_language', 'de');
    const { store, native } = open();
    store.settleDirectionAtStart();
    const before = writes().length;
    expect(store.chooseLanguage('de')).toBe(true);
    expect(writes().length).toBe(before);
    expect(native.alert).not.toHaveBeenCalled();
  });

  it('the device’s language picked by hand becomes a choice, with no notice', () => {
    mockPhone.deviceTags = ['de-DE'];
    const { store, native } = open();
    expect(store.startLanguage()).toEqual({ lang: 'de', from: 'device' });
    store.settleDirectionAtStart();
    expect(store.chooseLanguage('de')).toBe(true);
    expect(mockPhone.storage.get('ui_language')).toBe('de');
    expect(store.startLanguage()).toEqual({ lang: 'de', from: 'choice' });
    expect(native.alert).not.toHaveBeenCalled();
  });

  it('a language that is not offered is refused and nothing is stored', () => {
    mockPhone.profile = { uiLanguages: ['en', 'de'] };
    const { store, native } = open();
    store.startLanguage();
    expect(store.chooseLanguage('ar')).toBe(false);
    expect(writes()).toEqual([]);
    expect(native.forceRTL).not.toHaveBeenCalled();
    expect(native.alert).not.toHaveBeenCalled();
  });
});

describe('direction at start', () => {
  it('Arabic chosen, app killed, opened again right to left: nothing more to do', () => {
    const first = open(false);
    first.store.settleDirectionAtStart();
    first.store.chooseLanguage('ar');
    const second = open(true);
    second.store.settleDirectionAtStart();
    expect(second.native.forceRTL).not.toHaveBeenCalled();
    expect(second.native.allowRTL).not.toHaveBeenCalled();
    expect(second.native.alert).not.toHaveBeenCalled();
    expect(second.facade.isRtl()).toBe(true);
  });

  it('first start on an Arabic phone that starts left to right: asks, records, shows the notice', () => {
    mockPhone.deviceTags = ['ar-JO'];
    const { store, native } = open(false);
    store.settleDirectionAtStart();
    expect(native.forceRTL.mock.calls).toEqual([[true]]);
    expect(mockPhone.storage.get('ui_direction_asked')).toBe('rtl');
    expect(native.alert).toHaveBeenCalledTimes(1);
  });

  it('is settled once per run', () => {
    mockPhone.deviceTags = ['ar-JO'];
    const { store, native } = open(false);
    store.settleDirectionAtStart();
    store.settleDirectionAtStart();
    expect(native.alert).toHaveBeenCalledTimes(1);
  });
});

describe('an English-only build (UI_LANGUAGES unset when the bundle was made)', () => {
  beforeEach(() => {
    mockPhone.marked = false;
  });

  it('is English whatever is stored, set on the device or offered by the server', () => {
    mockPhone.storage.set('ui_language', 'ar');
    mockPhone.deviceTags = ['ar-JO'];
    const { store, facade, native } = open();
    const english = facade.currentI18n();
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    store.settleDirectionAtStart();
    expect(store.offeredLanguagesNow()).toEqual(['en']);
    expect(store.chooseLanguage('ar')).toBe(false);
    // The facade was never given a language: it is the one every test and main has.
    expect(facade.currentI18n()).toBe(english);
    expect(mockPhone.catalogReads).toEqual([]);
    expect(mockPhone.deviceReads).toBe(0);
    expect(native.allowRTL).not.toHaveBeenCalled();
    expect(native.forceRTL).not.toHaveBeenCalled();
    expect(native.alert).not.toHaveBeenCalled();
    // One look at its own direction record, nothing written.
    expect(mockPhone.storageLog).toEqual(['get ui_direction_asked']);
  });

  it('after a build with Arabic: React Native gets its defaults back and the record goes', () => {
    mockPhone.storage.set('ui_direction_asked', 'rtl');
    const { store, native } = open(true);
    store.startLanguage();
    store.settleDirectionAtStart();
    expect(native.allowRTL.mock.calls).toEqual([[true]]);
    expect(native.forceRTL.mock.calls).toEqual([[false]]);
    expect(mockPhone.storage.has('ui_direction_asked')).toBe(false);
    expect(native.alert).not.toHaveBeenCalled();
  });
});

describe('storage', () => {
  it('only two keys are ever read or written, whatever happens', () => {
    mockPhone.deviceTags = ['ar-JO'];
    let run = open(false);
    run.store.settleDirectionAtStart();
    for (const lang of ['de', 'ar', 'en', 'ar'] as const) run.store.chooseLanguage(lang);
    run = open(true);
    run.store.settleDirectionAtStart();
    run.store.chooseLanguage('en');
    mockPhone.marked = false;
    run = open(true);
    run.store.settleDirectionAtStart();

    const keys = new Set(mockPhone.storageLog.map((line) => line.split(' ')[1]));
    expect([...keys].sort()).toEqual(['ui_direction_asked', 'ui_language']);
    // The choice itself is never removed by the app.
    expect(mockPhone.storageLog).not.toContain('remove ui_language');
  });
});

describe('App.tsx', () => {
  const file = path.resolve(__dirname, '../../../App.tsx');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const isStartCall = (node: ts.Node): boolean =>
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'startLanguage';

  it('starts the language while the file loads, before anything else it runs and before any component', () => {
    const statements = [...source.statements];
    const at = statements.findIndex(isStartCall);
    expect(at).toBeGreaterThan(-1);
    // Everything before it is an import: no other code of this file has run yet.
    expect(statements.slice(0, at).every((node) => ts.isImportDeclaration(node))).toBe(true);
    // The component React draws is defined after it, so it cannot be drawn before it.
    const component = statements.findIndex(
      (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'App',
    );
    expect(component).toBeGreaterThan(at);
    // It is called as a plain statement: not awaited, not inside a callback.
    expect(statements.filter(isStartCall)).toHaveLength(1);
  });

  it('settles the direction in an effect, after the first screen is up', () => {
    const text = source.getFullText();
    expect(text).toMatch(/useEffect\(\(\) => \{\s*settleDirectionAtStart\(\);\s*\}, \[\]\);/);
  });
});
