// The two language fields of the organization profile, as the phone reads them
// (utils/orgProfile.ts): `uiLanguages` (staff languages the server offers) and
// `patientDraftLanguages` (draft patient languages it has switched on).
//
// A profile comes from whichever server the phone points at, or from a cached copy. Whatever
// it holds, only values this app knows are kept, the rest of the profile is read as before,
// and nothing can offer a language the build lacks or make the reader fail.
// The table of inputs is copied into docs/features/languages/testing.md.
import { switchedOnPatientDraftLanguages } from '@firstline/shared/constants/patientDraftLanguages';
import type { UiLanguage } from '@firstline/shared/i18n';
import { offeredOnPhone, serverLanguagesOf } from '../../i18n/language';
import {
  parseCachedOrgProfile,
  parseOrgProfile,
  parsePatientDraftLanguageNames,
  parseUiLanguages,
} from '../orgProfile';

const BASE = { name: 'Example Clinic', displayName: 'Example Clinic', logoHash: null, logoUrls: null };

/** A value that fails whenever anything about it is read. No server can send one. */
const failsWhenRead = new Proxy([], {
  get() {
    throw new Error('read');
  },
});

const many = (count: number, entry: unknown) => Array.from({ length: count }, () => entry);

// What a server (or a damaged cache) could put in `uiLanguages`, and what is kept.
const UI_CASES: { name: string; input: unknown; kept: UiLanguage[] | undefined }[] = [
  { name: 'the three languages', input: ['en', 'ar', 'de'], kept: ['en', 'ar', 'de'] },
  { name: 'another order: the server’s order is kept', input: ['de', 'ar', 'en'], kept: ['de', 'ar', 'en'] },
  { name: 'English only', input: ['en'], kept: ['en'] },
  { name: 'an empty list', input: [], kept: undefined },
  { name: 'text instead of a list', input: 'en,ar,de', kept: undefined },
  { name: 'an object instead of a list', input: { ar: true, de: true }, kept: undefined },
  { name: 'an object that looks like a list', input: { 0: 'ar', length: 1 }, kept: undefined },
  { name: 'null', input: null, kept: undefined },
  { name: 'a number', input: 7, kept: undefined },
  { name: 'true', input: true, kept: undefined },
  { name: 'other spellings of our codes', input: ['AR', ' de', 'de ', 'ar-JO', 'ar_EG', 'arabic', 'Deutsch', 'DE'], kept: undefined },
  { name: 'codes of languages this app does not have', input: ['en', 'fr', 'xx', 'tr', 'ar'], kept: ['en', 'ar'] },
  { name: 'the same code many times', input: ['ar', 'ar', 'ar', 'de', 'ar', 'de'], kept: ['ar', 'de'] },
  { name: 'entries that are not text', input: [7, null, true, {}, ['ar'], undefined, 'de'], kept: ['de'] },
  { name: 'a list inside the list', input: [['en', 'ar', 'de']], kept: undefined },
  { name: 'names every object has', input: ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'de'], kept: ['de'] },
  { name: 'markup and control characters', input: ['ar"><script>', 'ar\u0000', 'ar\n', '\u202Ear', 'de'], kept: ['de'] },
  { name: 'look-alike letters', input: ['\u0430r', '\uff41\uff52', 'd\u0435'], kept: undefined },
  { name: 'one entry of 100,000 characters, then a code', input: ['a'.repeat(100_000), 'de'], kept: ['de'] },
  { name: '100,000 entries, all one code', input: many(100_000, 'ar'), kept: ['ar'] },
  { name: '19 unknown codes, then ours: still inside the part that is read', input: [...many(19, 'fr'), 'ar'], kept: ['ar'] },
  { name: '20 unknown codes, then ours: after the cut, not read', input: [...many(20, 'fr'), 'ar', 'de'], kept: undefined },
  { name: 'a list of a million holes', input: new Array(1_000_000), kept: undefined },
  { name: 'a value that fails when it is read', input: failsWhenRead, kept: undefined },
];

// The same for `patientDraftLanguages`. Today the only draft patient language is German.
const DRAFT_CASES: { name: string; input: unknown; kept: string[] | undefined }[] = [
  { name: 'German, as the server writes it', input: ['German'], kept: ['German'] },
  { name: 'German twice', input: ['German', 'German'], kept: ['German'] },
  { name: 'other spellings', input: ['german', 'GERMAN', ' German ', 'de', 'Deutsch'], kept: undefined },
  { name: 'languages that are not drafts cannot be switched by this field', input: ['English', 'Arabic', 'French'], kept: undefined },
  { name: 'a language nobody has', input: ['Klingon', 'German'], kept: ['German'] },
  { name: 'text instead of a list', input: 'German', kept: undefined },
  { name: 'an object instead of a list', input: { German: true }, kept: undefined },
  { name: 'an empty list', input: [], kept: undefined },
  { name: 'null', input: null, kept: undefined },
  { name: 'entries that are not text', input: [1, null, {}, ['German']], kept: undefined },
  { name: '100,000 entries', input: many(100_000, 'German'), kept: ['German'] },
  { name: '20 other names, then German: after the cut, not read', input: [...many(20, 'French'), 'German'], kept: undefined },
  { name: 'a value that fails when it is read', input: failsWhenRead, kept: undefined },
];

describe('uiLanguages of a profile', () => {
  it.each(UI_CASES)('$name', ({ input, kept }) => {
    expect(parseUiLanguages(input)).toEqual(kept);
    const profile = parseOrgProfile({ ...BASE, uiLanguages: input });
    expect(profile).not.toBeNull();
    expect(profile?.uiLanguages).toEqual(kept);
    // Absent means absent: no key with an empty value is stored.
    expect('uiLanguages' in (profile as object)).toBe(kept !== undefined);
  });

  it('a profile without the field (an older server, or the setting unset) has no such key', () => {
    const profile = parseOrgProfile(BASE);
    expect(profile).not.toBeNull();
    expect('uiLanguages' in (profile as object)).toBe(false);
    expect('patientDraftLanguages' in (profile as object)).toBe(false);
  });

  it('whatever the field holds, the rest of the profile is read as without it', () => {
    const full = {
      ...BASE,
      shortName: 'EC',
      contactEmail: 'office@example.org',
      betaFeatures: ['anesthesia_record'],
      blockScreenshots: false,
      dataShape: 3,
      services: { powersync: 'https://sync.example.org', livekit: null },
    };
    const plain = parseOrgProfile(full);
    for (const { input } of UI_CASES) {
      for (const drafts of DRAFT_CASES) {
        const withFields = parseOrgProfile({ ...full, uiLanguages: input, patientDraftLanguages: drafts.input });
        const rest: Record<string, unknown> = { ...withFields };
        delete rest.uiLanguages;
        delete rest.patientDraftLanguages;
        expect(rest).toEqual(plain);
      }
    }
  });

  it('what is kept is a new list of plain codes: nothing of the answer itself is held on to', () => {
    const sent = ['en', 'ar', 'de'];
    const kept = parseUiLanguages(sent);
    expect(kept).not.toBe(sent);
    sent.push('fr');
    expect(kept).toEqual(['en', 'ar', 'de']);
  });
});

describe('a profile can never offer a language the build lacks', () => {
  const builds: UiLanguage[][] = [['en'], ['en', 'de'], ['en', 'ar'], ['en', 'ar', 'de']];

  it.each(UI_CASES)('$name', ({ input }) => {
    const profile = parseOrgProfile({ ...BASE, uiLanguages: input });
    for (const carried of builds) {
      const offered = offeredOnPhone({ marked: true, carried, server: serverLanguagesOf(profile) });
      expect(offered[0]).toBe('en');
      for (const code of offered) expect(carried).toContain(code);
      // And never more than the server said.
      for (const code of offered) if (code !== 'en') expect(profile?.uiLanguages).toContain(code);
    }
    // A build without marks offers English whatever the profile says.
    expect(offeredOnPhone({ marked: false, carried: ['en', 'ar', 'de'], server: serverLanguagesOf(profile) })).toEqual(['en']);
  });

  it('a server that knows a language this app does not: the app offers what both know', () => {
    const profile = parseOrgProfile({ ...BASE, uiLanguages: ['en', 'fr', 'de', 'tr'] });
    expect(profile?.uiLanguages).toEqual(['en', 'de']);
    expect(offeredOnPhone({ marked: true, carried: ['en', 'ar', 'de'], server: serverLanguagesOf(profile) })).toEqual(['en', 'de']);
  });
});

describe('patientDraftLanguages of a profile', () => {
  it.each(DRAFT_CASES)('$name', ({ input, kept }) => {
    expect(parsePatientDraftLanguageNames(input)).toEqual(kept);
    const profile = parseOrgProfile({ ...BASE, patientDraftLanguages: input });
    expect(profile).not.toBeNull();
    expect(profile?.patientDraftLanguages).toEqual(kept);
    expect('patientDraftLanguages' in (profile as object)).toBe(kept !== undefined);
  });
});

describe('the cached copy', () => {
  const cached = (profile: unknown) => JSON.stringify({ profile, logoFile: null, logoHash: null, fetchedAt: 1 });

  it('keeps both fields, so the phone knows them offline', () => {
    const entry = parseCachedOrgProfile(cached({ ...BASE, uiLanguages: ['en', 'ar', 'de'], patientDraftLanguages: ['German'] }));
    expect(entry?.profile?.uiLanguages).toEqual(['en', 'ar', 'de']);
    expect(entry?.profile?.patientDraftLanguages).toEqual(['German']);
  });

  it('a profile stored by a build from before the fields: nothing is offered', () => {
    const entry = parseCachedOrgProfile(cached(BASE));
    expect(serverLanguagesOf(entry?.profile)).toBeNull();
  });

  it('a damaged copy is read through the same rules', () => {
    const entry = parseCachedOrgProfile(cached({ ...BASE, uiLanguages: ['xx', { ar: 1 }, 'de'], patientDraftLanguages: 'German' }));
    expect(entry?.profile?.uiLanguages).toEqual(['de']);
    expect(entry?.profile?.patientDraftLanguages).toBeUndefined();
    // Not JSON at all: no profile, so English only.
    expect(parseCachedOrgProfile('{"profile": {"displayName": "X", "uiLanguages": ["ar"')).toBeNull();
  });
});

describe('reading a profile does not switch anything by itself', () => {
  it('the patient draft languages change only when the profile store says so', () => {
    parseOrgProfile({ ...BASE, patientDraftLanguages: ['German'] });
    expect(switchedOnPatientDraftLanguages()).toEqual([]);
  });
});
