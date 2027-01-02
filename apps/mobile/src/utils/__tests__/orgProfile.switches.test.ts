// apps/mobile/src/utils/__tests__/orgProfile.switches.test.ts
//
// The two organization-wide language switches as the phone reads the profile
// (docs/features/languages D22, D23): known values only, and absent means the default.
import { parseOrgProfile } from '../orgProfile';
import { setPatientLanguagesOff, patientLanguagesOff } from '@firstline/shared/constants/patientDraftLanguages';
import { normalizeLanguage } from '@firstline/shared/constants/languages';

const BASE = { name: 'Clinic', displayName: 'Clinic', staffDocumentVersions: {} };

afterEach(() => setPatientLanguagesOff([]));

describe('the language switches in a profile', () => {
  it('absent: no keys, so all patient languages on and the Egypt and Gulf month names', () => {
    const p = parseOrgProfile(BASE)!;
    expect('patientLanguagesOff' in p).toBe(false);
    expect('arabicMonthNames' in p).toBe(false);
  });

  it('keeps only machine-written languages, written exactly so, each once', () => {
    const p = parseOrgProfile({ ...BASE, patientLanguagesOff: ['Farsi', 'Arabic', 'english', 'farsi', 'French', 'Farsi', 7] })!;
    expect(p.patientLanguagesOff).toEqual(['Farsi', 'French']);
  });

  it('keeps a known month set only', () => {
    expect(parseOrgProfile({ ...BASE, arabicMonthNames: 'levant' })!.arabicMonthNames).toBe('levant');
    expect(parseOrgProfile({ ...BASE, arabicMonthNames: 'both' })!.arabicMonthNames).toBe('both');
    expect('arabicMonthNames' in parseOrgProfile({ ...BASE, arabicMonthNames: 'gulf' })!).toBe(false);
    expect('arabicMonthNames' in parseOrgProfile({ ...BASE, arabicMonthNames: '<b>' })!).toBe(false);
  });

  it('a language switched off reads as English on the phone', () => {
    const p = parseOrgProfile({ ...BASE, patientLanguagesOff: ['Urdu'] })!;
    setPatientLanguagesOff(p.patientLanguagesOff ?? []);
    expect(patientLanguagesOff()).toEqual(['Urdu']);
    expect(normalizeLanguage('Urdu')).toBe('English');
  });
});
