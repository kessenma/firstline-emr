// The marks for the translators of the phone's Anesthesia settings page
// (utils/anesthesia/settingsWords.ts) against the shared words the page draws.
//
// Held here:
//   1. Every sentence the page draws through `said()` has a mark, and every mark is one of
//      those sentences: nothing is marked that the page does not say, nothing is reworded.
//   2. Every `said(…)` in the page's files is one this test knows, so a sentence drawn later
//      without a mark fails here.
//   3. With no translation English comes out as the shared file spells it; with one, the page's
//      sentence is the translated one, and a sentence without a mark stays as it came.
//   4. The date of the last change reads as before in English.
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
  ADD_A_PLACE,
  ADD_PLACE_BUTTON,
  ADMIN_HOLDS_TITLE,
  ASKING_THE_SERVER,
  DESTINATIONS_DRAFT_NOTE,
  DESTINATIONS_NEED_ONE,
  DRUGS_LINK_NOT_YET,
  DRUGS_LINK_TITLE,
  HELD_CHANGED_WHERE,
  LEVELS_NEED_A_CONNECTION,
  LEVEL_IS_A_LABEL,
  LIST_KEPT_AS_OWN,
  LOCAL_STAFF_TITLE,
  MINUTES_WORD,
  NEEDS_A_CONNECTION,
  NO_MISSION_TEAM,
  NO_SPECIALTY_ON_ACCOUNT,
  READ_ONLY_COMPLETED,
  READ_ONLY_MEMBER,
  REMOVE_PLACE_BUTTON,
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  SAVE_SETTINGS,
  SAVING_SETTINGS,
  SETTINGS_ARE_DEFAULTS,
  SETTINGS_FOR_MISSION,
  SETTINGS_FOR_ORGANIZATION,
  SETTINGS_PAGE_TITLE,
  SETTINGS_SAVED,
  SETTING_WORDS,
  SWITCH_OFF,
  SWITCH_ON,
  TEAM_EMPTY,
  TEAM_TITLE,
  TRY_AGAIN,
  USE_LIST_AS_IT_IS,
} from '@firstline/shared/anesthesia';
import { createI18n, setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { event, reading, record, at } from '@firstline/shared/anesthesia/testing';
import { MINUTE_MS } from '@firstline/shared/anesthesia';
import { afterView } from '../anesthesia/after';
import { said } from '../anesthesia/reader';
import { formatWhen } from '../anesthesia/settingsPage';
import { SETTINGS_SENTENCES } from '../anesthesia/settingsWords';

/** The shared names the page's files give to `said()`, each with its sentence. */
const SAID_BY_NAME: Record<string, string> = {
  ADD_A_PLACE,
  ADD_PLACE_BUTTON,
  ADMIN_HOLDS_TITLE,
  ASKING_THE_SERVER,
  DESTINATIONS_DRAFT_NOTE,
  DRUGS_LINK_NOT_YET,
  DRUGS_LINK_TITLE,
  LIST_KEPT_AS_OWN,
  LOCAL_STAFF_TITLE,
  MINUTES_WORD,
  NEEDS_A_CONNECTION,
  NO_MISSION_TEAM,
  NO_SPECIALTY_ON_ACCOUNT,
  READ_ONLY_COMPLETED,
  REMOVE_PLACE_BUTTON,
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  SAVE_SETTINGS,
  SAVING_SETTINGS,
  SETTINGS_ARE_DEFAULTS,
  SETTINGS_PAGE_TITLE,
  SETTINGS_SAVED,
  TEAM_EMPTY,
  TEAM_TITLE,
  TRY_AGAIN,
  USE_LIST_AS_IT_IS,
};

/** What `said()` is given that is not one shared name: each form with the sentences it can be. */
const SAID_BY_FORM: Record<string, string[]> = {
  'words.label': [SETTING_WORDS.dripFigure.label, SETTING_WORDS.listLastRound.label],
  'words.help': [SETTING_WORDS.dripFigure.help, SETTING_WORDS.listLastRound.help],
  'minutes.label': [SETTING_WORDS.recoveryRoundMinutes.label],
  'minutes.help': [SETTING_WORDS.recoveryRoundMinutes.help],
  'places.label': [SETTING_WORDS.destinations.label],
  'places.help': [SETTING_WORDS.destinations.help],
  'switchStateWord(checked)': [SWITCH_ON, SWITCH_OFF],
  'settingsBlockTitle(mission.id)': [SETTINGS_FOR_MISSION, SETTINGS_FOR_ORGANIZATION],
  'levelsKnown ? LEVEL_IS_A_LABEL : LEVELS_NEED_A_CONNECTION': [LEVEL_IS_A_LABEL, LEVELS_NEED_A_CONNECTION],
  'line.where': Object.values(HELD_CHANGED_WHERE),
  // A sentence of the form's own check; anything else in that list comes back as it came.
  line: [DESTINATIONS_NEED_ONE],
};

const DRAWN = [...Object.values(SAID_BY_NAME), ...Object.values(SAID_BY_FORM).flat()];
const MARKED = SETTINGS_SENTENCES.map((mark) => mark.message);

const SRC = join(__dirname, '..', '..');
const PAGE_DIR = join(SRC, 'components', 'anesthesia-settings');
const PAGE_FILES = [
  ...readdirSync(PAGE_DIR)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(PAGE_DIR, name)),
  join(SRC, 'screens', 'anesthesia', 'MissionAnesthesiaSettingsScreen.tsx'),
  join(SRC, 'hooks', 'useAnesthesiaMissionSettings.ts'),
];

afterEach(() => {
  setActiveI18n(null);
});

describe('the marks of the Anesthesia settings page', () => {
  it('says where the drugs sheet is: on the web and in the phone app', () => {
    expect(DRUGS_LINK_NOT_YET).toBe('The drugs sheet of a mission is on the web and in the phone app.');
    expect(MARKED).toContain(DRUGS_LINK_NOT_YET);
    // The sentences from before the sheet was built, and from before the phone had it, are gone from the page's marks.
    expect(MARKED.filter((sentence) => /not built yet|will be reached from here|has none yet/i.test(sentence))).toEqual([]);
  });

  it('marks every sentence the page draws through said()', () => {
    for (const sentence of DRAWN) expect(MARKED).toContain(sentence);
  });

  it('marks nothing else, and nothing twice', () => {
    for (const sentence of MARKED) expect(DRAWN).toContain(sentence);
    expect(new Set(MARKED).size).toBe(MARKED.length);
    expect(SETTINGS_SENTENCES.every((mark) => mark.context === undefined)).toBe(true);
  });

  it('leaves the sentence that names the mission mark to the file that spells it', () => {
    expect(MARKED).not.toContain(READ_ONLY_MEMBER);
  });

  it('knows every said() in the files of the page', () => {
    const given: string[] = [];
    for (const file of PAGE_FILES) {
      const source = readFileSync(file, 'utf8');
      for (const call of source.matchAll(/\b(?:said|inWords)\(((?:[^()]|\([^()]*\))*)\)/g)) given.push(call[1].trim());
    }
    expect(given.length).toBeGreaterThan(40);
    const known = new Set([...Object.keys(SAID_BY_NAME), ...Object.keys(SAID_BY_FORM)]);
    expect([...new Set(given)].filter((what) => !known.has(what))).toEqual([]);
    // And the other way: each name and form listed above is drawn somewhere.
    expect([...known].filter((what) => !given.includes(what))).toEqual([]);
  });
});

describe('what the page says in a language', () => {
  it('is the shared English when there is no translation', () => {
    for (const sentence of DRAWN) expect(said(sentence)).toBe(sentence);
    setLanguage('de', {});
    for (const sentence of DRAWN) expect(said(sentence)).toBe(sentence);
  });

  it('is the translation when there is one, and only for that sentence', () => {
    setLanguage('de', { [SAVE_SETTINGS]: 'made-up words for the save button' });
    expect(said(SAVE_SETTINGS)).toBe('made-up words for the save button');
    expect(said(SETTINGS_SAVED)).toBe(SETTINGS_SAVED);
    // What a person typed and what the server said in its own words come back as they came.
    expect(said('A made-up place someone typed')).toBe('A made-up place someone typed');
  });
});

describe('the time of the last change', () => {
  it('reads in English as it did before the page was marked', () => {
    const when = new Date(2027, 0, 1, 3, 40);
    expect(formatWhen(when.toISOString())).toBe('1 Jan 2027, 03:40');
    expect(formatWhen('not a time')).toBe('');
    expect(formatWhen(null)).toBe('');
  });

  it("is written in the person's own formats once they are not the defaults", () => {
    setActiveI18n(createI18n('en', null, { date: 'iso' }));
    const shown = formatWhen(new Date(2027, 0, 1, 3, 40).toISOString());
    expect(shown).toContain('2027-01-01');
    expect(shown).toContain('03:40');
  });
});

// The help of "Minutes between rounds in recovery" says: "The After tab in the phone app counts
// with it." Held here against the code, so the sentence cannot go stale unseen again.
describe("what the settings page says of the minutes between rounds is true of this app", () => {
  it('says so in the shared words', () => {
    expect(SETTING_WORDS.recoveryRoundMinutes.help).toContain('The After tab in the phone app counts with it.');
  });

  it("the After tab counts when the next round is due with the mission's minutes", () => {
    // Anesthesia ended 14:50, the last round was charted 15:00, and it is 15:05 (test times).
    const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:50')], readings: [reading('15:00')] });
    expect(afterView(ended, at('15:05'), 20).nextRoundInMs).toBe(15 * MINUTE_MS);
    expect(afterView(ended, at('15:05'), 45).nextRoundInMs).toBe(40 * MINUTE_MS);
  });

  it("the case screen hands the After tab the mission's own figure, and the tab counts with it", () => {
    const screen = readFileSync(join(SRC, 'screens', 'anesthesia', 'AnesthesiaCaseScreen.tsx'), 'utf8');
    expect(screen).toMatch(/const settings = useCaseMissionSettings\(/);
    expect(screen).toContain('recoveryRoundMinutes={settings.recoveryRoundMinutes}');
    const tab = readFileSync(join(SRC, 'components', 'patient-chart', 'anesthesia', 'AfterView.tsx'), 'utf8');
    expect(tab).toContain('afterView(record, nowMs, recoveryRoundMinutes)');
  });
});
