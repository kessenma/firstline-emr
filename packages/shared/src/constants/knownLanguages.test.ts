import { describe, expect, it } from 'bun:test';
import { LanguagesList } from './languages';
import {
  KNOWN_LANGUAGES,
  KNOWN_LANGUAGE_NAMES,
  LANGUAGE_LEVELS,
  checkKnownLanguages,
  checkLanguageLevels,
  knownLanguage,
  languageChipLabel,
  languagesLine,
  languagesToAdd,
  parseLanguageLevels,
  parseLanguageList,
  pruneLanguageLevels,
  speaksLine,
} from './knownLanguages';

describe('the known-languages list (board Q10)', () => {
  it('is the eight old names plus German and Dari, stored by English name', () => {
    expect(KNOWN_LANGUAGE_NAMES).toEqual([...LanguagesList.slice(0, 3), 'Dari', ...LanguagesList.slice(3), 'German']);
    for (const name of LanguagesList) expect(knownLanguage(name)).toBeDefined();
  });

  it('gives each a unique code, its own name and a direction', () => {
    const codes = KNOWN_LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(knownLanguage('Dari')).toEqual({ code: 'fa-AF', name: 'Dari', nativeName: 'دری', rtl: true });
    expect(knownLanguage('German')?.code).toBe('de');
    expect(KNOWN_LANGUAGES.filter((l) => l.rtl).map((l) => l.name)).toEqual([
      'Arabic',
      'Farsi',
      'Dari',
      'Pashto',
      'Urdu',
    ]);
    for (const l of KNOWN_LANGUAGES) expect(l.nativeName.length).toBeGreaterThan(0);
  });

  it('has exactly three levels (board Q12)', () => {
    expect([...LANGUAGE_LEVELS]).toEqual(['native', 'fluent', 'basic']);
  });
});

describe('checkKnownLanguages', () => {
  it('keeps listed names in the order sent, trimmed, without duplicates', () => {
    expect(checkKnownLanguages([' German', 'Arabic', 'German'], [])).toEqual({
      ok: true,
      value: ['German', 'Arabic'],
    });
  });

  it('keeps an old free-text value the person already has, and leaves out new unknown ones', () => {
    expect(checkKnownLanguages(['Kurdish (Sorani)', 'Klingon', 'English'], ['Kurdish (Sorani)'])).toEqual({
      ok: true,
      value: ['Kurdish (Sorani)', 'English'],
    });
  });

  it('refuses what is not a list of names', () => {
    expect(checkKnownLanguages('English', []).ok).toBe(false);
    expect(checkKnownLanguages([3], []).ok).toBe(false);
  });
});

describe('checkLanguageLevels', () => {
  it('accepts listed names with the three levels', () => {
    expect(checkLanguageLevels({ Arabic: 'native', English: 'fluent' }, ['Arabic', 'English'])).toEqual({
      ok: true,
      value: { Arabic: 'native', English: 'fluent' },
    });
  });

  it('drops the level of a language the person no longer has; none left is null', () => {
    expect(checkLanguageLevels({ Arabic: 'basic' }, ['English'])).toEqual({ ok: true, value: null });
    expect(checkLanguageLevels({}, ['English'])).toEqual({ ok: true, value: null });
    expect(checkLanguageLevels(null, ['English'])).toEqual({ ok: true, value: null });
  });

  it('refuses unlisted names, other levels and non-objects', () => {
    expect(checkLanguageLevels({ Klingon: 'native' }, ['Klingon']).ok).toBe(false);
    expect(checkLanguageLevels({ Arabic: 'expert' }, ['Arabic']).ok).toBe(false);
    expect(checkLanguageLevels(['Arabic'], ['Arabic']).ok).toBe(false);
    expect(checkLanguageLevels('native', ['Arabic']).ok).toBe(false);
  });

  it('prunes stored levels when languages change', () => {
    expect(pruneLanguageLevels({ Arabic: 'native', Farsi: 'basic' }, ['Arabic'])).toEqual({ Arabic: 'native' });
    expect(pruneLanguageLevels(null, ['Arabic'])).toBeNull();
  });
});

describe('reading and showing', () => {
  it('reads levels from jsonb or the phone JSON text, skipping bad entries', () => {
    expect(parseLanguageLevels({ Arabic: 'native', English: 'x' })).toEqual({ Arabic: 'native' });
    expect(parseLanguageLevels('{"German":"basic"}')).toEqual({ German: 'basic' });
    expect(parseLanguageLevels('not json')).toEqual({});
    expect(parseLanguageLevels(null)).toEqual({});
  });

  it('reads a language list from JSON text or an array', () => {
    expect(parseLanguageList('["English","Arabic"]')).toEqual(['English', 'Arabic']);
    expect(parseLanguageList(['English', '', 4])).toEqual(['English']);
    expect(parseLanguageList(null)).toEqual([]);
  });

  it('labels chips "Arabic · native" and lists the rest', () => {
    expect(languageChipLabel('Arabic', 'native')).toBe('Arabic · native');
    expect(languageChipLabel('Kurdish', undefined)).toBe('Kurdish');
    expect(languagesLine(['Arabic', 'English'], { Arabic: 'native' })).toBe('Arabic · native, English');
    expect(languagesToAdd(['English', 'Arabic'])[0].name).toBe('Farsi');
  });
});

describe('the staff directory line', () => {
  it('says which languages a person speaks, with levels', () => {
    expect(speaksLine(['Arabic', 'Kurdish'], { Arabic: 'native' })).toBe('Speaks Arabic · native, Kurdish');
    expect(speaksLine([], null)).toBe('');
    expect(speaksLine(null, null)).toBe('');
  });
});
