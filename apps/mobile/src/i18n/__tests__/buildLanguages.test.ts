// The build constant (buildLanguages.ts, catalogs.ts, LanguagePicker.tsx, rspack.config.mjs):
// a bundle knows which languages it was made for. In a bundle the name
// `__FIRSTLINE_UI_LANGUAGES__` is replaced by text; here a global of that name stands for it.
import fs from 'fs';
import path from 'path';

export {};

type Json = Record<string, unknown>;

const NAME = '__FIRSTLINE_UI_LANGUAGES__';
const AR_FILE = '../../../../../packages/shared/src/i18n/catalogs/ar.json';
const DE_FILE = '../../../../../packages/shared/src/i18n/catalogs/de.json';
const STATUS_FILE = '../../../../../packages/shared/src/i18n/review/status.json';

const mockBuild = { marked: true, filesRead: [] as string[], rowLoaded: false, profile: null as Json | null };

jest.mock('../buildMark', () => ({ buildIsMarked: () => mockBuild.marked }));
jest.mock('../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => {
        memory.set(key, String(value));
      },
      remove: (key: string) => {
        memory.delete(key);
      },
    },
  };
});
jest.mock('../../services/OrgProfileService', () => {
  let snapshot = { profile: mockBuild.profile, logoUri: null };
  return {
    orgProfileStore: {
      getSnapshot: () => {
        if (snapshot.profile !== mockBuild.profile) snapshot = { profile: mockBuild.profile, logoUri: null };
        return snapshot;
      },
      subscribe: () => () => undefined,
    },
  };
});
jest.mock('../device', () => ({ deviceLanguageTags: () => ['ar-JO'] }));
jest.mock('../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

/** A bundle made with this value of the constant; undefined: no bundler ran. */
function built(value: unknown) {
  jest.resetModules();
  mockBuild.filesRead.length = 0;
  mockBuild.rowLoaded = false;
  if (value === undefined) delete (globalThis as Json)[NAME];
  else (globalThis as Json)[NAME] = value;
  const file = (name: string, content: Json) => () => {
    mockBuild.filesRead.push(name);
    return content;
  };
  jest.doMock(AR_FILE, file('ar', { Save: 'حفظ' }));
  jest.doMock(DE_FILE, file('de', { Save: 'Speichern' }));
  jest.doMock(STATUS_FILE, file('status', { languages: { de: { draft: false } } }));
  jest.doMock('../LanguageRow', () => {
    mockBuild.rowLoaded = true;
    return jest.requireActual('../LanguageRow');
  });
}

beforeEach(() => {
  mockBuild.marked = true;
  mockBuild.profile = { uiLanguages: ['en', 'ar', 'de'] };
});
afterEach(() => {
  delete (globalThis as Json)[NAME];
  for (const file of [AR_FILE, DE_FILE, STATUS_FILE, '../LanguageRow']) jest.dontMock(file);
});

describe('the build’s own languages', () => {
  const cases: { constant: unknown; want: string[] | null }[] = [
    { constant: undefined, want: null },
    { constant: 'en', want: ['en'] },
    { constant: 'en,ar,de', want: ['en', 'ar', 'de'] },
    { constant: 'en,de', want: ['en', 'de'] },
    { constant: 'en,ar', want: ['en', 'ar'] },
    { constant: 'de', want: ['en', 'de'] },
    // Empty reads like an unset setting: every language (on by default). A real bundle never
    // holds it: rspack.config.mjs writes the list the setting offers.
    { constant: '', want: ['en', 'ar', 'de'] },
    { constant: 'en,fr,xx', want: ['en'] },
    // Not text: the build says nothing.
    { constant: 7, want: null },
    { constant: ['en', 'ar'], want: null },
  ];
  it.each(cases)('constant $constant', ({ constant, want }) => {
    built(constant);
    const { buildLanguages } = require('../buildLanguages') as typeof import('../buildLanguages');
    expect(buildLanguages()).toEqual(want);
  });
});

describe('what the bundle carries', () => {
  it('a build that was not told (tests) carries every language that has a catalog file', () => {
    built(undefined);
    const { CARRIED_LANGUAGES } = require('../catalogs') as typeof import('../catalogs');
    expect(CARRIED_LANGUAGES).toEqual(['en', 'ar', 'de']);
  });

  it('an English-only build carries English, and reads no catalog and no status file', () => {
    built('en');
    const catalogs = require('../catalogs') as typeof import('../catalogs');
    expect(catalogs.CARRIED_LANGUAGES).toEqual(['en']);
    expect(catalogs.bundledCatalog('en')).toBeNull();
    expect({ ...catalogs.bundledCatalog('ar') }).toEqual({});
    expect({ ...catalogs.bundledCatalog('de') }).toEqual({});
    expect(catalogs.reviewStatusFile()).toBeNull();
    expect(mockBuild.filesRead).toEqual([]);
  });

  it('a build made with en,de carries German and never reads the Arabic file', () => {
    built('en,de');
    const catalogs = require('../catalogs') as typeof import('../catalogs');
    expect(catalogs.CARRIED_LANGUAGES).toEqual(['en', 'de']);
    expect({ ...catalogs.bundledCatalog('de') }).toEqual({ Save: 'Speichern' });
    expect({ ...catalogs.bundledCatalog('ar') }).toEqual({});
    expect(catalogs.reviewStatusFile()).toEqual({ languages: { de: { draft: false } } });
    expect(mockBuild.filesRead).toEqual(['de', 'status']);
  });

  it('a build made with en,ar,de carries all three', () => {
    built('en,ar,de');
    const catalogs = require('../catalogs') as typeof import('../catalogs');
    expect(catalogs.CARRIED_LANGUAGES).toEqual(['en', 'ar', 'de']);
    expect({ ...catalogs.bundledCatalog('ar') }).toEqual({ Save: 'حفظ' });
  });
});

describe('offered: the build’s languages and the server’s', () => {
  const offeredBy = (constant: unknown, server: unknown) => {
    built(constant);
    mockBuild.profile = server === undefined ? null : { uiLanguages: server };
    return (require('../index') as typeof import('../index')).offeredLanguagesNow();
  };

  it('a build made with en,de and a server that offers three: English and German', () => {
    expect(offeredBy('en,de', ['en', 'ar', 'de'])).toEqual(['en', 'de']);
  });

  it('a build made with en,ar and a server that offers German only: English', () => {
    expect(offeredBy('en,ar', ['en', 'de'])).toEqual(['en']);
  });

  it('a build made with three and a server that offers Arabic: English and Arabic', () => {
    expect(offeredBy('en,ar,de', ['en', 'ar'])).toEqual(['en', 'ar']);
  });

  it('an English-only constant offers English even if the marker had run', () => {
    expect(offeredBy('en', ['en', 'ar', 'de'])).toEqual(['en']);
  });

  it('a server that says nothing: English, whatever the build', () => {
    expect(offeredBy('en,ar,de', undefined)).toEqual(['en']);
  });

  it('an Arabic phone with a build made with en,de starts in English and cannot pick Arabic', () => {
    built('en,de');
    mockBuild.profile = { uiLanguages: ['en', 'ar', 'de'] };
    const store = require('../index') as typeof import('../index');
    expect(store.startLanguage()).toEqual({ lang: 'en', from: 'default' });
    expect(store.chooseLanguage('ar')).toBe(false);
    expect(mockBuild.filesRead).not.toContain('ar');
  });
});

describe('the language row and the constant', () => {
  // After `built()` every module is new, React too: the row is drawn with that React, and
  // read as text before it is taken down again.
  function drawPicker(): string {
    const FreshReact = require('react') as typeof import('react');
    const { render } = require('@testing-library/react-native/pure') as typeof import('@testing-library/react-native');
    const { LanguagePicker } = require('../LanguagePicker') as typeof import('../LanguagePicker');
    const screen = render(FreshReact.createElement(LanguagePicker));
    const drawn = JSON.stringify(screen.toJSON());
    screen.unmount();
    return drawn;
  }

  it('an English-only build draws nothing and never loads the row, even with marks and three offered', () => {
    built('en');
    expect(drawPicker()).toBe('null');
    expect(mockBuild.rowLoaded).toBe(false);
  });

  it('a build made with en,de lists English and German only', () => {
    built('en,de');
    const drawn = drawPicker();
    expect(mockBuild.rowLoaded).toBe(true);
    expect(drawn).toContain('English');
    expect(drawn).toContain('Deutsch');
    expect(drawn).not.toContain('العربية');
  });

  it('a build made with three lists all three', () => {
    built('en,ar,de');
    const drawn = drawPicker();
    for (const name of ['English', 'العربية', 'Deutsch']) expect(drawn).toContain(name);
  });
});

describe('the bundler config and the app name the same constant', () => {
  const mobile = path.resolve(__dirname, '../../..');
  const read = (file: string) => fs.readFileSync(path.join(mobile, file), 'utf8');

  it('rspack.config.mjs defines it from UI_LANGUAGES, every language when unset', () => {
    const config = read('rspack.config.mjs');
    expect(config).toContain(`${NAME}: JSON.stringify(uiLanguages.join(','))`);
    expect(config).toMatch(/const uiLanguages = require\('@firstline\/shared\/i18n-tools\/setting'\)\.offeredLanguages\(process\.env\.UI_LANGUAGES\);/);
    // The marker and the constant come from the one list.
    expect(config).toContain('uiLanguages.length > 1 ? require.resolve(');
    expect(config).toMatch(/plugins: \[\s*new Repack\.RepackPlugin\(\),\s*i18nBuildConstant,/);
  });

  it('the files that leave something out of an English-only bundle test the constant itself', () => {
    // The bundler drops a `require` only when the `if` around it holds the constant by name.
    const condition = `if (typeof ${NAME} === 'string' && ${NAME} === 'en') {`;
    expect(read('src/i18n/catalogs.ts').split(condition)).toHaveLength(3);
    expect(read('src/i18n/LanguagePicker.tsx').split(condition)).toHaveLength(2);
    expect(read('src/i18n/buildLanguages.ts')).toContain(`typeof ${NAME} !== 'string'`);
  });

  it('nothing else in the app reads the constant', () => {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) {
          if (name !== '__tests__' && name !== 'node_modules') walk(full);
        } else if (/\.(ts|tsx|js)$/.test(name) && fs.readFileSync(full, 'utf8').includes(NAME)) {
          found.push(path.relative(mobile, full));
        }
      }
    };
    walk(path.join(mobile, 'src'));
    expect(found.sort()).toEqual(['src/i18n/LanguagePicker.tsx', 'src/i18n/buildLanguages.ts', 'src/i18n/catalogs.ts']);
  });
});
