// Which languages this phone offers and which one it starts in: the rules of language.ts.
import type { UiLanguage } from '@firstline/shared/i18n';
import {
  LANGUAGE_KEY,
  deviceLanguage,
  draftLanguages,
  languageAtStart,
  offeredOnPhone,
  serverLanguagesOf,
  storedChoice,
} from '../language';

const ALL: UiLanguage[] = ['en', 'ar', 'de'];

describe('offered languages: the build and the server must agree', () => {
  const cases: {
    name: string;
    marked: boolean;
    carried?: UiLanguage[];
    server: UiLanguage[] | null;
    want: UiLanguage[];
  }[] = [
    { name: 'English-only build, server says nothing (every phone today)', marked: false, server: null, want: ['en'] },
    { name: 'English-only build, server offers three', marked: false, server: ALL, want: ['en'] },
    { name: 'build with marks, server says nothing (no profile yet, or an older server)', marked: true, server: null, want: ['en'] },
    { name: 'build with marks, server offers English only', marked: true, server: ['en'], want: ['en'] },
    { name: 'build with marks, server offers an empty list', marked: true, server: [], want: ['en'] },
    { name: 'build with marks, server offers three', marked: true, server: ALL, want: ['en', 'ar', 'de'] },
    { name: 'build with marks, server offers German only', marked: true, server: ['de'], want: ['en', 'de'] },
    { name: 'the server’s order is kept, English first', marked: true, server: ['de', 'ar', 'en'], want: ['en', 'de', 'ar'] },
    { name: 'a language the bundle does not carry is not offered', marked: true, carried: ['en', 'de'], server: ALL, want: ['en', 'de'] },
  ];
  it.each(cases)('$name', ({ marked, carried, server, want }) => {
    expect(offeredOnPhone({ marked, carried: carried ?? ALL, server })).toEqual(want);
  });

  it('reads the server’s list from its profile and drops what is not one of our codes', () => {
    expect(serverLanguagesOf({ uiLanguages: ['en', 'ar', 'de'] })).toEqual(['en', 'ar', 'de']);
    expect(serverLanguagesOf({ uiLanguages: ['en', 'AR', ' de', 'fr', 7, null, 'de', 'de'] })).toEqual(['en', 'de']);
    expect(serverLanguagesOf({ uiLanguages: [] })).toEqual([]);
    // Nothing said: no profile, an older server, or a field of another shape.
    for (const silent of [null, undefined, 'en,ar', 42, [], {}, { uiLanguages: 'en,ar' }, { uiLanguages: { ar: true } }]) {
      expect(serverLanguagesOf(silent)).toBeNull();
    }
  });
});

describe('the stored choice', () => {
  it('is kept under one key', () => {
    expect(LANGUAGE_KEY).toBe('ui_language');
  });

  it('counts only when it is exactly one of our codes', () => {
    expect(storedChoice('en')).toBe('en');
    expect(storedChoice('ar')).toBe('ar');
    expect(storedChoice('de')).toBe('de');
    for (const damaged of [undefined, null, '', 'AR', ' ar', 'ar ', 'ar-JO', 'arabic', 'fr', '__proto__', 'toString', 1, true, {}, ['ar']]) {
      expect(storedChoice(damaged)).toBeNull();
    }
  });
});

describe('the device’s language', () => {
  it('takes the first preferred language that is offered', () => {
    expect(deviceLanguage(['ar-JO', 'en-JO'], ALL)).toBe('ar');
    expect(deviceLanguage(['ar_EG'], ALL)).toBe('ar');
    expect(deviceLanguage(['de-AT', 'en'], ALL)).toBe('de');
    expect(deviceLanguage(['DE'], ALL)).toBe('de');
    expect(deviceLanguage(['fr-FR', 'ar-LB', 'en'], ALL)).toBe('ar');
    expect(deviceLanguage(['fr-FR', 'en-GB', 'ar'], ALL)).toBe('en');
    expect(deviceLanguage(['en-US'], ALL)).toBe('en');
  });

  it('gives nothing when none is offered or the tags cannot be read', () => {
    expect(deviceLanguage(['fr-FR', 'es'], ALL)).toBeNull();
    expect(deviceLanguage(['ar-JO'], ['en', 'de'])).toBeNull();
    expect(deviceLanguage([], ALL)).toBeNull();
    expect(deviceLanguage([null, 5, {}, '', 'arabic', 'a'.repeat(500)], ALL)).toBeNull();
  });
});

describe('the language at start', () => {
  const cases: {
    name: string;
    stored: unknown;
    device: unknown[];
    offered: UiLanguage[];
    want: { lang: UiLanguage; from: 'choice' | 'device' | 'default' };
  }[] = [
    { name: 'first start, Arabic phone', stored: undefined, device: ['ar-JO', 'en-JO'], offered: ALL, want: { lang: 'ar', from: 'device' } },
    { name: 'first start, German phone', stored: undefined, device: ['de-DE'], offered: ALL, want: { lang: 'de', from: 'device' } },
    { name: 'first start, English phone', stored: undefined, device: ['en-US'], offered: ALL, want: { lang: 'en', from: 'device' } },
    { name: 'first start, French phone', stored: undefined, device: ['fr-FR'], offered: ALL, want: { lang: 'en', from: 'default' } },
    { name: 'first start, device language unknown', stored: undefined, device: [], offered: ALL, want: { lang: 'en', from: 'default' } },
    { name: 'a choice wins over the device', stored: 'de', device: ['ar-JO'], offered: ALL, want: { lang: 'de', from: 'choice' } },
    { name: 'English chosen on an Arabic phone', stored: 'en', device: ['ar-JO'], offered: ALL, want: { lang: 'en', from: 'choice' } },
    { name: 'a damaged choice counts as none', stored: 'xx', device: ['de-DE'], offered: ALL, want: { lang: 'de', from: 'device' } },
    { name: 'a choice that is not offered here is passed over (device next)', stored: 'ar', device: ['de-DE'], offered: ['en', 'de'], want: { lang: 'de', from: 'device' } },
    { name: 'a choice that is not offered here, device neither', stored: 'ar', device: ['ar-JO'], offered: ['en', 'de'], want: { lang: 'en', from: 'default' } },
    { name: 'English only offered: English, whatever is stored or set', stored: 'ar', device: ['ar-JO'], offered: ['en'], want: { lang: 'en', from: 'default' } },
    { name: 'English only offered, English phone', stored: undefined, device: ['en-US'], offered: ['en'], want: { lang: 'en', from: 'device' } },
  ];
  it.each(cases)('$name', ({ stored, device, offered, want }) => {
    expect(languageAtStart({ stored, deviceTags: device, offered })).toEqual(want);
  });

  it('is always one of the offered languages', () => {
    const offers: UiLanguage[][] = [['en'], ['en', 'ar'], ['en', 'de'], ALL];
    for (const offered of offers) {
      for (const stored of [undefined, 'en', 'ar', 'de', 'zz']) {
        for (const device of [[], ['ar'], ['de'], ['en'], ['fr']]) {
          expect(offered).toContain(languageAtStart({ stored, deviceTags: device, offered }).lang);
        }
      }
    }
  });
});

describe('draft languages', () => {
  it('a language is a draft until the status file says it is not', () => {
    expect(draftLanguages({}, ALL)).toEqual(['ar', 'de']);
    expect(draftLanguages(null, ALL)).toEqual(['ar', 'de']);
    expect(draftLanguages({ languages: { de: { draft: false } } }, ALL)).toEqual(['ar']);
    expect(draftLanguages({ de: { draft: false }, ar: { draft: false } }, ALL)).toEqual([]);
    expect(draftLanguages({ languages: { de: { draft: 'no' } } }, ALL)).toEqual(['ar', 'de']);
    expect(draftLanguages({}, ['en'])).toEqual([]);
  });
});
