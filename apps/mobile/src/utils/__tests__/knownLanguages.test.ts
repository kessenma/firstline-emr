// The phone's side of the languages a person speaks: the picker's options, the synced users row,
// level changes, and what the profile save sends (utils/knownLanguages.ts, utils/profileSync.ts,
// utils/adminUserEdit.ts).
import {
  languagePickerOptions,
  languagesOfRow,
  levelsForLanguages,
  withLanguageLevel,
} from '../knownLanguages';
import { profilePatchBody } from '../profileSync';
import { CLINICIAN } from '@firstline/shared/user';
import { adminUserEdit, adminUserFormFromAnswer } from '../adminUserEdit';

describe('languagePickerOptions', () => {
  it('lists the ten languages with their own names, German and Dari included', () => {
    const options = languagePickerOptions([]);
    expect(options.map((o) => o.value)).toEqual([
      'English',
      'Arabic',
      'Farsi',
      'Dari',
      'Pashto',
      'Turkish',
      'Urdu',
      'Spanish',
      'French',
      'German',
    ]);
    expect(options.find((o) => o.value === 'Dari')?.description).toBe('دری');
    expect(options.find((o) => o.value === 'English')?.description).toBeUndefined();
  });

  it('keeps an old free-text value as a ticked option', () => {
    const options = languagePickerOptions(['Kurdish (Sorani)', 'English']);
    expect(options[options.length - 1]).toEqual({
      label: 'Kurdish (Sorani)',
      value: 'Kurdish (Sorani)',
      description: 'Kept from before',
    });
  });
});

describe('the synced users row', () => {
  it('reads languages and levels from their JSON text', () => {
    expect(languagesOfRow({ languages: '["Arabic","English"]', language_levels: '{"Arabic":"native"}' })).toEqual({
      languages: ['Arabic', 'English'],
      languageLevels: { Arabic: 'native' },
    });
  });

  it('a row synced before the columns existed reads as none', () => {
    expect(languagesOfRow({ languages: null, language_levels: null })).toEqual({ languages: [], languageLevels: null });
    expect(languagesOfRow({})).toEqual({ languages: [], languageLevels: null });
  });
});

describe('levels', () => {
  it('sets, changes and clears one level', () => {
    const one = withLanguageLevel(null, 'Arabic', 'native');
    expect(one).toEqual({ Arabic: 'native' });
    expect(withLanguageLevel(one, 'Arabic', 'basic')).toEqual({ Arabic: 'basic' });
    expect(withLanguageLevel(one, 'Arabic', null)).toBeNull();
  });

  it('drops the levels of languages no longer chosen', () => {
    expect(levelsForLanguages({ Arabic: 'native', Farsi: 'basic' }, ['Arabic'])).toEqual({ Arabic: 'native' });
    expect(levelsForLanguages({ Farsi: 'basic' }, ['Arabic'])).toBeNull();
  });
});

describe('what a save sends', () => {
  const loaded = { languages: ['Arabic', 'English'], languageLevels: { Arabic: 'native' as const } };

  it('a new level is sent next to unchanged languages, nothing else', () => {
    expect(profilePatchBody(loaded, { ...loaded, languageLevels: { Arabic: 'native', English: 'fluent' } })).toEqual({
      languageLevels: { Arabic: 'native', English: 'fluent' },
    });
  });

  it('the same levels in another order, or {} for null, send nothing', () => {
    const two = { ...loaded, languageLevels: { Arabic: 'native' as const, English: 'basic' as const } };
    expect(profilePatchBody(two, { ...two, languageLevels: { English: 'basic', Arabic: 'native' } })).toEqual({});
    expect(profilePatchBody({ languageLevels: null }, { languageLevels: {} })).toEqual({});
  });

  it("round trip through the admin's person sheet: answer -> form -> changes", () => {
    const answer = {
      id: 'u1',
      email: 'x@example.test',
      firstName: 'Made',
      lastName: 'Up',
      accountType: CLINICIAN,
      doctorSpecialty: ['Spine'],
      languages: ['Arabic', 'Kurdish (Sorani)'],
      languageLevels: { Arabic: 'native', Kurdish: 'weird' },
    };
    const form = adminUserFormFromAnswer(answer);
    expect(form.languages).toEqual(['Arabic', 'Kurdish (Sorani)']);
    expect(form.languageLevels).toEqual({ Arabic: 'native' });
    expect(adminUserEdit(form, { ...form })).toEqual({ kind: 'unchanged' });
    expect(adminUserEdit(form, { ...form, languageLevels: { Arabic: 'fluent' } })).toEqual({
      kind: 'changes',
      changes: { languageLevels: { Arabic: 'fluent' } },
    });
  });
});
