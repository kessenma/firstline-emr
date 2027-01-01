// The catalogs that travel in the bundle (catalogs.ts), read from the real files.
export {};

const AR_FILE = '../../../../../packages/shared/src/i18n/catalogs/ar.json';

afterEach(() => {
  jest.resetModules();
  jest.dontMock(AR_FILE);
});

describe('bundledCatalog', () => {
  it('English has none; Arabic and German give text entries only', () => {
    const { CARRIED_LANGUAGES, bundledCatalog } = require('../catalogs') as typeof import('../catalogs');
    expect(CARRIED_LANGUAGES).toEqual(['en', 'ar', 'de']);
    expect(bundledCatalog('en')).toBeNull();
    for (const lang of ['ar', 'de'] as const) {
      const catalog = bundledCatalog(lang);
      expect(catalog).not.toBeNull();
      for (const value of Object.values(catalog ?? {})) {
        expect(typeof value).toBe('string');
        expect(value).not.toBe('');
      }
    }
  });

  it('keeps text entries and drops everything else', () => {
    jest.doMock(AR_FILE, () => ({ Save: 'حفظ', Empty: '', Count: 3, Nested: { a: 'b' }, Nothing: null }));
    const { bundledCatalog } = require('../catalogs') as typeof import('../catalogs');
    expect({ ...bundledCatalog('ar') }).toEqual({ Save: 'حفظ' });
  });

  it('a file that is not a catalog, or cannot be read, gives an empty catalog and no crash', () => {
    jest.doMock(AR_FILE, () => ['not', 'a', 'catalog']);
    expect({ ...(require('../catalogs') as typeof import('../catalogs')).bundledCatalog('ar') }).toEqual({});
    jest.resetModules();
    jest.doMock(AR_FILE, () => {
      throw new Error('unreadable');
    });
    expect({ ...(require('../catalogs') as typeof import('../catalogs')).bundledCatalog('ar') }).toEqual({});
  });

  it('the review status file is readable', () => {
    const { reviewStatusFile } = require('../catalogs') as typeof import('../catalogs');
    expect(typeof reviewStatusFile()).toBe('object');
  });
});
