// The words of a mission's drugs sheet on the phone (utils/drugSheet/words.ts; drugs-on-a-mission,
// phase DR3): the one "short by" line from the shared function, the clash line for a number,
// the message for a unit that changed, a refusal in the server's own words, and the web's
// sentences letter for letter. Made-up drugs and people; every number is a test value.
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { shortBy, type DrugSheetChange, type DrugSheetRow } from '@firstline/shared/anesthesia';
import { setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import {
  SHEET_SENTENCES,
  SHEET_SENTENCE_CONSTANTS,
  changeWords,
  filterWord,
  partValueWords,
  questionWords,
  rowPartWords,
  rowStampWords,
  saidNoteLines,
  shortByWords,
} from '../drugSheet/words';
import type { SaidNote } from '../drugSheet/rows';

const NOW = new Date('2027-01-02T12:00:00.000Z');

const row = (more: Partial<DrugSheetRow> = {}): DrugSheetRow => ({
  id: 'r1',
  missionId: 'm1',
  scopeKey: 'm1',
  drugKey: null,
  name: 'Testdrug A',
  strength: null,
  amountUnit: 'ampoules',
  onSite: 'yes',
  amount: 20,
  amountNote: null,
  onSiteByName: 'Test Omar',
  onSiteAt: '2026-12-27T12:00:00.000Z',
  needed: true,
  neededAmount: 40,
  neededNote: null,
  neededByName: 'Test Sara',
  neededAt: '2026-12-31T12:00:00.000Z',
  note: null,
  source: 'team',
  reportedByName: null,
  updatedById: null,
  updatedByName: 'Test Sara',
  updatedAt: '2027-01-01T12:00:00.000Z',
  createdAt: '2026-12-20T12:00:00.000Z',
  ...more,
});

afterEach(() => {
  setActiveI18n(null);
});

describe('what a row says', () => {
  it('draws a value as it was typed: the number in its own digits with the unit beside it, then the note', () => {
    expect(rowPartWords(row({ amountNote: 'in the test cupboard' }), 'on_site')).toBe('Yes · 20 ampoules · in the test cupboard');
    expect(rowPartWords(row(), 'needed')).toBe('Needed · 40 ampoules');
    expect(rowPartWords(row({ onSite: 'not_known', amount: null }), 'on_site')).toBe('Not known');
    expect(rowPartWords(row({ needed: false, neededAmount: null }), 'needed')).toBe('Not needed');
    // Nothing is converted or rounded: a large number stays every digit, a typed unit stays as typed.
    expect(rowPartWords(row({ amount: 999999, amountUnit: 'test crates' }), 'on_site')).toBe('Yes · 999999 test crates');
  });

  it('says who typed a value and how long ago, in the same words whatever the age', () => {
    expect(rowStampWords(row(), 'on_site', NOW)).toBe('Test Omar · 6 days ago');
    expect(rowStampWords(row(), 'needed', NOW)).toBe('Test Sara · 2 days ago');
    expect(rowStampWords(row({ onSiteAt: '2026-09-30T12:00:00.000Z' }), 'on_site', NOW)).toMatch(/^Test Omar · .+ ago$/);
    expect(rowStampWords(row({ onSiteAt: null }), 'on_site', NOW)).toBeNull();
  });
});

describe('the one line the app works out is the shared function\'s', () => {
  it('"short by" with the age of both numbers, where needed is the larger', () => {
    expect(shortByWords(row(), NOW)).toBe('short by 20 ampoules · needed typed 2 days ago, on site typed 6 days ago');
  });

  it('says nothing where the shared function gives nothing', () => {
    const quiet = [
      row({ amount: 40 }),
      row({ amount: 60 }),
      row({ onSite: 'no', amount: null }),
      row({ onSite: 'not_known', amount: null }),
      row({ neededAmount: null }),
      row({ needed: false, neededAmount: null }),
      row({ amountUnit: null }),
    ];
    for (const r of quiet) {
      expect(shortBy(r)).toBeNull();
      expect(shortByWords(r, NOW)).toBeNull();
    }
  });

  it('the number in the line is the shared answer, for any pair', () => {
    for (const [amount, neededAmount] of [
      [1, 2],
      [20, 40],
      [5, 999999],
    ]) {
      const r = row({ amount, neededAmount });
      expect(shortByWords(r, NOW)).toContain(`short by ${shortBy(r)} ampoules`);
    }
  });

  it('the Short filter is named as on the web', () => {
    expect(['all', 'needed', 'needed_not_on_site', 'short'].map((f) => filterWord(f as Parameters<typeof filterWord>[0]))).toEqual(['All', 'Needed', 'Needed, not on site', 'Short']);
  });
});

describe('a clash, as the row says it for a day', () => {
  const line = (more: Partial<DrugSheetChange> = {}): DrugSheetChange => ({
    id: 'c1',
    rowId: 'r1',
    part: 'on_site',
    before: { onSite: 'yes', amount: 15, amountNote: null, unit: 'ampoules', byName: 'Test Sara', at: '2027-01-02T11:10:00.000Z' },
    after: { onSite: 'yes', amount: 12, amountNote: null, unit: 'ampoules' },
    byName: 'Test Omar',
    typedAt: '2027-01-02T11:02:00.000Z',
    at: '2027-01-02T11:30:00.000Z',
    via: 'web',
    kept: false,
    ...more,
  });

  it('the number that was not kept: both values, who typed each, and when', () => {
    expect(changeWords(line(), NOW)).toEqual({
      head: 'On site: Yes · 12 ampoules (not kept: an entry typed later stands)',
      was: 'Stands: Yes · 15 ampoules · Test Sara',
      stamp: 'Test Omar · 58 min ago',
      clock: null,
    });
  });

  it('the number that was kept over one the person had not seen', () => {
    const kept = line({ kept: true, before: { onSite: 'yes', amount: 12, amountNote: null, unit: 'ampoules', byName: 'Test Omar', at: '2027-01-02T11:02:00.000Z', unseen: true }, after: { onSite: 'yes', amount: 15, amountNote: null, unit: 'ampoules' }, byName: 'Test Sara', typedAt: '2027-01-02T11:10:00.000Z' });
    expect(changeWords(kept, NOW)).toMatchObject({
      head: 'On site: Yes · 15 ampoules (typed while someone else had changed it)',
      was: 'Before: Yes · 12 ampoules · Test Omar',
      stamp: 'Test Sara · 50 min ago',
    });
  });

  it('never a sum or an average of the two: 12 and 15 are said, and no other number', () => {
    const said = Object.values(changeWords(line(), NOW)).join(' ');
    expect(said.match(/\d+/g)).toEqual(['12', '15', '58']);
  });

  it("says so when the device's clock was ahead and the time it arrived is shown", () => {
    expect(changeWords(line({ typedAt: null }), NOW).clock).toBe("The device's clock was ahead, so the time it arrived is shown.");
    expect(changeWords(line({ typedAt: null }), NOW).stamp).toBe('Test Omar · 30 min ago');
  });
});

describe('what the server did not store', () => {
  const note = (more: Partial<SaidNote> = {}): SaidNote => ({
    id: 'r1:on_site',
    rowId: 'r1',
    part: 'on_site',
    kind: 'unit_changed',
    typed: { values: { onSite: 'yes', amount: 20, amountNote: null }, unit: 'ampoules', typedAt: '2027-01-02T11:00:00.000Z' },
    message: null,
    unit: 'boxes',
    at: '2027-01-02T11:30:00.000Z',
    ...more,
  });

  it('a unit that changed: the unit now, and what was typed, to type again', () => {
    expect(saidNoteLines(note())).toEqual([
      'On site: the unit of this row is now boxes. Your number was not stored. Type it again in that unit. What you typed is in the history.',
      'You typed: Yes · 20 ampoules',
    ]);
    expect(saidNoteLines(note({ unit: null }))[0]).toBe('On site: this row has no unit any more. Your number was not stored. What you typed is in the history.');
  });

  it("a refusal: the server's sentence as it came, and what was typed", () => {
    expect(saidNoteLines(note({ kind: 'refused', message: 'A made-up sentence from the server.' }))).toEqual(['Not saved on the server', 'A made-up sentence from the server.', 'You typed: Yes · 20 ampoules']);
  });

  it("in another language the phone's own words are looked up; the server's sentence, a name, a unit and a note are not", () => {
    setLanguage('de', {
      'Not saved on the server': 'ZZ nicht gespeichert',
      'You typed: {value}': 'ZZ getippt: {value}',
      Yes: 'ZZ ja',
      'A made-up sentence from the server.': 'ZZ MUST NOT SHOW',
      ampoules: 'ZZ MUST NOT SHOW',
      'in the test cupboard': 'ZZ MUST NOT SHOW',
      'Test Omar': 'ZZ MUST NOT SHOW',
    });
    const typed = { values: { onSite: 'yes', amount: 20, amountNote: 'in the test cupboard' }, unit: 'ampoules', typedAt: null };
    expect(saidNoteLines(note({ kind: 'refused', message: 'A made-up sentence from the server.', typed }))).toEqual([
      'ZZ nicht gespeichert',
      'A made-up sentence from the server.',
      'ZZ getippt: ZZ ja · 20 ampoules · in the test cupboard',
    ]);
    expect(rowStampWords(row(), 'on_site', NOW)).toContain('Test Omar');
  });
});

describe("the web's sentences, letter for letter", () => {
  const SRC = join(__dirname, '..', '..');
  const REPO = join(SRC, '..', '..', '..');
  const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8');
  const WEB = ['MissionDrugSheetView.tsx', 'MissionDrugSheetPage.tsx', 'DrugSheetLink.tsx'].map((name) => read(REPO, 'apps', 'web', 'components', 'anesthesia-drugs', name)).join('\n') + read(REPO, 'apps', 'web', 'components', 'anesthesia-settings', 'MissionAnesthesiaSettingsView.tsx');
  const PHONE_FILES = [
    join(SRC, 'utils', 'drugSheet', 'words.ts'),
    join(SRC, 'hooks', 'useMissionDrugSheet.ts'),
    join(SRC, 'screens', 'anesthesia', 'MissionDrugsScreen.tsx'),
    ...readdirSync(join(SRC, 'components', 'anesthesia-drugs'))
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => join(SRC, 'components', 'anesthesia-drugs', name)),
  ];
  /** Every sentence a file marks: the text of each `t(...)` and `msg(...)`. */
  const marked = (source: string): string[] => [...source.matchAll(/\b(?:t|msg)\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2].replace(/\\(['"])/g, '$1'));
  /**
   * The sentences only the phone says. Each was in the translators' list before this screen
   * except the first, which is new with it.
   */
  const PHONE_ONLY = ['You typed: {value}', 'Not saved on the server', 'Waiting to sync', 'Dismiss', 'Back', 'OK'];

  it('every sentence the phone marks is one the web page marks, or one of the few only a phone says', () => {
    const all = PHONE_FILES.flatMap((file) => marked(read(file)));
    expect(all.length).toBeGreaterThan(40);
    const own = [...new Set(all.filter((text) => !WEB.includes(`"${text}"`) && !WEB.includes(`'${text}'`)))];
    // The shared constants written out for the translators are held against the constants below.
    const constants = new Set(SHEET_SENTENCE_CONSTANTS);
    expect(own.filter((text) => !constants.has(text)).sort()).toEqual([...PHONE_ONLY].sort());
  });

  it('the constants drawn through said() are written out once each, as the shared file has them', () => {
    expect(SHEET_SENTENCES.map((m) => m.message)).toEqual([...SHEET_SENTENCE_CONSTANTS]);
  });

  it('the row and the form come in the web page\'s order', () => {
    const inOrder = (source: string, texts: string[]) => {
      let at = -1;
      for (const text of texts) {
        const next = Math.min(...[`"${text}"`, `'${text}'`].map((q) => source.indexOf(q, at + 1)).filter((i) => i !== -1));
        expect({ text, found: Number.isFinite(next) }).toEqual({ text, found: true });
        at = next;
      }
    };
    const form = [
      'Count unit of this row, for a number',
      'How many are on site, as a whole number (leave empty for none)',
      'A short note on what is on site',
      'Needed on this mission',
      'How many are needed, as a whole number (leave empty for none)',
      'A short note on what is needed',
      'Note for this row',
    ];
    const view = read(SRC, 'components', 'anesthesia-drugs', 'MissionDrugSheetView.tsx');
    inOrder(view, form);
    inOrder(WEB, form);
    const page = ['The sheet', 'Nothing is on this sheet yet.', 'No row of the sheet answers this.'];
    const keepers = ['Who keeps this sheet', 'Everyone on the mission can read the sheet.'];
    inOrder(view.slice(view.indexOf('export function MissionDrugSheetView')), [...page, ...keepers]);
    // The web page draws who keeps the sheet in a block of its own, under the sheet.
    const webPage = WEB.slice(WEB.indexOf('export function MissionDrugSheetView'));
    inOrder(webPage, page);
    expect(webPage.indexOf('<KeepersBlock')).toBeGreaterThan(webPage.indexOf('"No row of the sheet answers this."'));
    inOrder(WEB.slice(WEB.indexOf('function KeepersBlock')), keepers);
  });

  it('asks the web form\'s three questions', () => {
    for (const question of ['unit', 'on_site', 'needed'] as const) expect(WEB).toContain(`"${questionWords(question)}"`);
  });

  it('a history line reads as on the web for every kind of part', () => {
    expect(partValueWords('row', { amountUnit: 'boxes', note: null })).toBe('unit: boxes · no note');
    expect(partValueWords('row', { amountUnit: null, note: 'a made-up note' })).toBe('no unit · a made-up note');
    expect(partValueWords('on_site', { onSite: 'yes', amount: null, amountNote: null, unitChangedTo: 'bags' })).toBe('Yes · number cleared: the unit is now bags');
    expect(partValueWords('needed', { needed: true, neededAmount: null, neededNote: null, unitChangedTo: null })).toBe('Needed · number cleared: the row has no unit now');
  });
});
