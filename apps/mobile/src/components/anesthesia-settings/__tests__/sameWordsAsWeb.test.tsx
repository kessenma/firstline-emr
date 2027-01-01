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
  SETTING_WORDS,
  TEAM_TITLE,
  adminHeldLines,
  missionAnesthesiaDefaults,
  settingsBlockTitle,
  settingsDraftOf,
} from '@firstline/shared/anesthesia';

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

  it('draws nothing the web page does not, apart from the sentences only a phone needs', () => {
    const extra = onPhone.filter((name) => !onWeb.has(name) && !NOT_WORDS.includes(name));
    expect(extra.sort()).toEqual([...PHONE_ONLY].sort());
  });

  it('leaves out only what the web page needs for itself', () => {
    const missing = [...onWeb].filter((name) => !onPhone.includes(name)).sort();
    // The web's failed and loading states of a block it loads itself, and the draft's types.
    expect(missing).toEqual(['ADMIN_HELD_UNKNOWN', 'LOAD_FAILED', 'RECOVERY_ROUND_MINUTES', 'TEAM_LOAD_FAILED', 'leadLabelsOnPage'].sort());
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

  it('with the record switched off the page draws nothing at all', () => {
    mockRecordOn = false;
    try {
      expect(render(<MissionAnesthesiaSettingsView page={page} />).toJSON()).toBeNull();
    } finally {
      mockRecordOn = true;
    }
  });
});
