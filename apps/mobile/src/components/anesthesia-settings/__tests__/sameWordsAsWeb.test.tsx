// The phone's Anesthesia settings page says what the web page says, in the web page's order
// (round 2, phase 13: "same words, same order as the web; no second wording").
//
// Three things are held here:
//   1. No file of the phone's page types a sentence of its own: every word a person reads comes
//      from the shared files. Read from the source, so a sentence typed later fails here.
//      (The marks for the translators write the fixed sentences out once more, in
//      utils/anesthesia/settingsWords.ts; its own test holds them to the shared words.)
//   2. Every shared word the phone's page draws is one the web page draws too, apart from the
//      short list of sentences only a phone needs (no connection, where a list is edited).
//      The web page writes its small words (a button, a mark) in its own file, where the
//      build-time marker for translation reads them: those are read from that file here,
//      letter for letter, with the name of a value in them, so one row of the translators'
//      list serves both apps.
//   3. The blocks, and the four settings inside the first, come in the web page's order, on the
//      drawn page and in the web page's own file.
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import React from 'react';
import { render } from '@testing-library/react-native';
import * as shared from '@firstline/shared/anesthesia';
import {
  ADMIN_HOLDS_TITLE,
  DRUGS_LINK_TITLE,
  SAVE_SETTINGS,
  SETTING_WORDS,
  TEAM_TITLE,
  adminHeldLines,
  missionAnesthesiaDefaults,
  settingsBlockTitle,
  settingsDraftOf,
} from '@firstline/shared/anesthesia';
import { setActiveI18n, setLanguage } from '@firstline/shared/i18n';

let mockRecordOn = true;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({
    profile: { betaFeatures: mockRecordOn ? [require('@firstline/shared/beta-features').ANESTHESIA_RECORD_FEATURE] : [] },
    displayName: 'Made-up clinic',
  }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import type { MissionSettingsOnPhone } from '../../../hooks/useAnesthesiaMissionSettings';
import { MissionAnesthesiaSettingsView } from '../MissionAnesthesiaSettingsView';
import { defaultMarkShown, offerPlaceShown, removePlaceShown } from '../../../utils/anesthesia/settingsWords';

const SRC = join(__dirname, '..', '..', '..');
const REPO = join(SRC, '..', '..', '..');
const PAGE_DIR = join(SRC, 'components', 'anesthesia-settings');
const PHONE_FILES = [
  ...readdirSync(PAGE_DIR)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(PAGE_DIR, name)),
  join(SRC, 'screens', 'anesthesia', 'MissionAnesthesiaSettingsScreen.tsx'),
];
const WEB_VIEW = readFileSync(join(REPO, 'apps', 'web', 'components', 'anesthesia-settings', 'MissionAnesthesiaSettingsView.tsx'), 'utf8');

/** The source without its comments. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

/** The names a file imports from the shared anesthesia words. */
function sharedNames(source: string): string[] {
  const names: string[] = [];
  for (const block of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@firstline\/shared\/anesthesia['"]/g)) {
    for (const part of block[1].split(',')) {
      const name = part.trim().replace(/^type\s+/, '');
      if (name && !part.trim().startsWith('type ')) names.push(name);
    }
  }
  return names;
}

/**
 * Words only a phone needs: the web page always has a connection. (Where a list an admin holds
 * is edited is one more: HELD_CHANGED_WHERE, put on its line by utils/anesthesia/settingsPage.ts.)
 */
const PHONE_ONLY = ['ASKING_THE_SERVER', 'NEEDS_A_CONNECTION', 'LEVELS_NEED_A_CONNECTION'];
/** Shared names that are not words on the page: types of rule, helpers of the form. */
const NOT_WORDS = ['missionAnesthesiaDefaults'];

/** The web page's file as a person would read its words (`&apos;` is an apostrophe there). */
const WEB_WORDS = code(WEB_VIEW).replace(/&apos;/g, "'");
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** True when the web page's file writes this text whole: between two tags, on a line of its own, or in quotes. */
function writtenOnWeb(text: string): boolean {
  return new RegExp(`(^|["'\`>])[ \\t]*${escaped(text)}[ \\t]*($|["'\`<])`, 'm').test(WEB_WORDS);
}
/** True when the web page's file writes this sentence with the same name for each value: "Offer {label}" is `Offer ${place.label}` there. */
function writtenOnWebWithValues(message: string): boolean {
  const shape = escaped(message).replace(/\\\{(\w+)\\\}/g, (_whole, name: string) => `\\$\\{(?:\\w+\\.)*${name}\\}`);
  return new RegExp(`\`${shape}\``).test(WEB_WORDS);
}
/** The sentences a shared name stands for: its own text, or each text its function can give. */
const TEXTS_OF: Record<string, string[]> = {
  settingsBlockTitle: [settingsBlockTitle('made-up-mission'), settingsBlockTitle(null)],
  switchStateWord: [shared.switchStateWord(true), shared.switchStateWord(false)],
};
function textsOf(name: string): string[] {
  const value = (shared as Record<string, unknown>)[name];
  return TEXTS_OF[name] ?? (typeof value === 'string' ? [value] : []);
}

describe('no sentence is typed on the phone', () => {
  it.each(PHONE_FILES.map((file) => [file.replace(`${SRC}/`, ''), file]))('%s draws shared words only', (_name, file) => {
    const source = code(readFileSync(file, 'utf8'));
    // Text between two tags: `>Some words<`. Everything drawn is `{A_SHARED_NAME}`.
    const typedInJsx = [...source.matchAll(/>\s*([A-Za-z][^<>{}\n]*[a-z][^<>{}\n]*)\s*</g)].map((m) => m[1].trim()).filter((text) => /\s/.test(text));
    expect(typedInJsx).toEqual([]);
    // A quoted sentence: two words or more, starting with a capital letter.
    const typedInQuotes = [...source.matchAll(/(['"`])([A-Z][a-z]+(?: [A-Za-z']+)+[.:]?)\1/g)].map((m) => m[2]);
    expect(typedInQuotes).toEqual([]);
  });

  it('the one word typed on the phone is the name of the Back button, as on every screen of the record', () => {
    const screen = code(readFileSync(PHONE_FILES[PHONE_FILES.length - 1], 'utf8'));
    expect(screen.match(/accessibilityLabel="([^"]+)"/g)).toEqual(['accessibilityLabel="Back"']);
  });
});

describe('every shared word on the phone is on the web page too', () => {
  const onWeb = new Set(sharedNames(WEB_VIEW));
  const onPhone = [...new Set(PHONE_FILES.flatMap((file) => sharedNames(readFileSync(file, 'utf8'))))].sort();

  it('reads its words from the shared file the web page reads', () => {
    expect(onPhone.length).toBeGreaterThan(30);
    for (const name of onPhone) expect([name, name in shared]).toEqual([name, true]);
  });

  /** Shared names the phone draws that the web page does not read from the shared file. */
  const notRead = onPhone.filter((name) => !onWeb.has(name) && !NOT_WORDS.includes(name));
  /** Of those, the ones whose every sentence the web page writes itself, letter for letter. */
  const written = notRead.filter((name) => textsOf(name).length > 0 && textsOf(name).every(writtenOnWeb));

  it('draws nothing the web page does not, apart from the sentences only a phone needs', () => {
    expect(notRead.filter((name) => !written.includes(name)).sort()).toEqual([...PHONE_ONLY].sort());
  });

  it('says the small words the web page writes in its own file, letter for letter', () => {
    expect(written.sort()).toEqual(
      [
        'ADD_A_PLACE',
        'ADD_PLACE_BUTTON',
        'LIST_KEPT_AS_OWN',
        'MINUTES_WORD',
        'NO_SPECIALTY_ON_ACCOUNT',
        'REMOVE_PLACE_BUTTON',
        'SAVE_SETTINGS',
        'SAVING_SETTINGS',
        'SETTINGS_SAVED',
        'TRY_AGAIN',
        'USE_LIST_AS_IT_IS',
        'settingsBlockTitle',
        'switchStateWord',
      ].sort(),
    );
    // A sentence the web page does not write is not found (the check can fail).
    expect(writtenOnWeb('A made-up sentence no page says')).toBe(false);
  });

  it('says a sentence with a value in it as the web page does, with the same name for the value', () => {
    const source = readFileSync(join(SRC, 'utils', 'anesthesia', 'settingsWords.ts'), 'utf8');
    const withValues = [...code(source).matchAll(/\bt\('([^']*\{\w+\}[^']*)'/g)].map((m) => m[1]).sort();
    expect(withValues).toEqual(['Default: {words}', 'Offer {label}', 'Remove {label}']);
    for (const message of withValues) expect([message, writtenOnWebWithValues(message)]).toEqual([message, true]);
    expect(writtenOnWebWithValues('Offer {place}')).toBe(false);
    expect(writtenOnWeb(defaultMarkShown(true, 'made-up words'))).toBe(true);
    // In English each reads as the shared file spells it.
    expect(defaultMarkShown(true, 'made-up words')).toBe(shared.defaultMarkWords(true, 'made-up words'));
    expect(defaultMarkShown(false, 'made-up words')).toBe(shared.defaultMarkWords(false, 'made-up words'));
    expect(offerPlaceShown('Made-up place')).toBe(shared.offerPlaceLabel('Made-up place'));
    expect(removePlaceShown('Made-up place')).toBe(shared.removePlaceLabel('Made-up place'));
  });

  it('leaves out only what the web page needs for itself', () => {
    const missing = [...onWeb].filter((name) => !onPhone.includes(name)).sort();
    // The web's failed and loading states of a block it loads itself, and the draft's types.
    // (That the team could not be loaded is a sentence the web page writes in its own file.)
    expect(missing).toEqual(['ADMIN_HELD_UNKNOWN', 'LOAD_FAILED', 'RECOVERY_ROUND_MINUTES', 'leadLabelsOnPage'].sort());
  });
});

describe('the same order as the web page', () => {
  const defaults = missionAnesthesiaDefaults();
  const noop = () => undefined;
  const page: MissionSettingsOnPhone = {
    mission: { id: 'made-up-mission', name: 'Made-up mission', completed: false },
    organization: 'Made-up clinic',
    inForce: { settings: defaults, ownRow: false, changedByName: null, changedAt: null },
    draft: settingsDraftOf(defaults),
    confirmList: false,
    ask: { phase: 'answered', canEdit: true },
    canEdit: true,
    canSave: false,
    unsaved: false,
    save: { phase: 'idle' },
    team: [],
    levelsKnown: true,
    localStaff: [],
    held: adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: 'triage' }).map((line) => ({ ...line, where: null })),
    newPlace: '',
    placeError: null,
    on: { change: noop, togglePlace: noop, removePlace: noop, typePlace: noop, addPlace: noop, confirmList: noop, save: noop, retry: noop },
  };

  const inOrder = (text: string, parts: string[]) => {
    const places = parts.map((part) => text.indexOf(part));
    expect(places.every((at) => at >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  };

  it('the blocks: settings, team, what an admin holds, drugs', () => {
    const drawn = JSON.stringify(render(<MissionAnesthesiaSettingsView page={page} />).toJSON());
    inOrder(drawn, [settingsBlockTitle(page.mission.id), TEAM_TITLE, ADMIN_HOLDS_TITLE, DRUGS_LINK_TITLE]);
    // The web page's narrow column lists its blocks in this order in its file.
    const webPage = WEB_VIEW.slice(WEB_VIEW.indexOf('export function MissionAnesthesiaSettingsView'));
    inOrder(webPage, ['<SettingsBlock', '<TeamBlock', '<HeldBlock', '<DrugsBlock']);
  });

  it('the four settings: the drip figure, the last round, the minutes, the places', () => {
    const words = [SETTING_WORDS.dripFigure, SETTING_WORDS.listLastRound, SETTING_WORDS.recoveryRoundMinutes, SETTING_WORDS.destinations];
    const drawn = JSON.stringify(render(<MissionAnesthesiaSettingsView page={page} />).toJSON());
    inOrder(drawn, words.map((w) => JSON.stringify(w.label).slice(1, -1)));
    const webBlock = WEB_VIEW.slice(WEB_VIEW.indexOf('function SettingsBlock'), WEB_VIEW.indexOf('function TeamBlock'));
    inOrder(webBlock, ['words={SETTING_WORDS.dripFigure}', 'words={SETTING_WORDS.listLastRound}', 'data-setting="recoveryRoundMinutes"', 'data-setting="destinations"']);
  });

  it("draws the web page's rows: a made-up translation of them is what the page then says", () => {
    // Made-up words, not a translation: only that the page asks for these rows is held here.
    setLanguage('de', {
      Default: 'made-up default mark',
      'Default: {words}': 'made-up mark with {words}',
      'Offer {label}': 'made-up offer of {label}',
      [SAVE_SETTINGS]: 'made-up save words',
    });
    try {
      const own = { ...page, inForce: { ...page.inForce, settings: { ...defaults, dripFigure: !defaults.dripFigure } } };
      const drawn = render(<MissionAnesthesiaSettingsView page={{ ...own, draft: settingsDraftOf(own.inForce.settings) }} />);
      const text = JSON.stringify(drawn.toJSON());
      expect(text).toContain('made-up default mark');
      expect(text).toContain(`made-up mark with ${SETTING_WORDS.dripFigure.defaultWords}`);
      expect(text).toContain('made-up save words');
      expect(drawn.getAllByLabelText(/^made-up offer of /).length).toBe(own.draft.destinations.length);
    } finally {
      setActiveI18n(null);
    }
  });

  it('with the record switched off the page draws nothing at all', () => {
    mockRecordOn = false;
    try {
      expect(render(<MissionAnesthesiaSettingsView page={page} />).toJSON()).toBeNull();
    } finally {
      mockRecordOn = true;
    }
  });
});
