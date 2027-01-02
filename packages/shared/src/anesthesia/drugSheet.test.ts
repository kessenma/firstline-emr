// A mission's drugs sheet, the pure part (docs/features/anesthesia/drugs-on-a-mission, D1, D7,
// D11): who may read and keep it, the body of a save, the filters and the clash rule.
// The same rules against the real route and a real database: apps/web/lib/anesthesia/drugSheet.db.test.ts.
import { describe, expect, test } from 'bun:test';
import {
  DRUG_SHEET_LIMITS,
  SHEET_FILTERS,
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  SHEET_UNITS,
  SHEET_UNITS_NOTE,
  readSheetNumber,
  shortBy,
  SHEET_KEEPERS_WORDS,
  SHEET_PART_FIELDS,
  allowedSheetMoves,
  drugSheetPagePath,
  mayKeepDrugSheet,
  mayReadDrugSheet,
  partStamp,
  partValuesOf,
  partsOfSave,
  samePartValues,
  sheetRowPasses,
  typedLast,
  validateDrugSheetSave,
  type DrugSheetRow,
  type SheetStanding,
} from './drugSheet';
import { SHEET_KEEPERS } from './missionSettings';

const LEAD = 'anesthesia_lead';
const standing = (over: Partial<SheetStanding>): SheetStanding => ({ isAdmin: false, markers: [], isCurrentMember: false, missionCompleted: false, holdsAnesthesia: false, ...over });

/** Every caller the rule tells apart, with what they get for each choice of who keeps the sheet. */
const CALLERS: [string, SheetStanding, { lead: string[] | null; anesthesia_staff: string[] | null }][] = [
  ['an admin on no mission', standing({ isAdmin: true }), { lead: ['keep', 'choose_keepers'], anesthesia_staff: ['keep', 'choose_keepers'] }],
  ['an admin, the mission completed', standing({ isAdmin: true, missionCompleted: true }), { lead: ['keep', 'choose_keepers'], anesthesia_staff: ['keep', 'choose_keepers'] }],
  ["the mission's head of anesthesia", standing({ markers: [LEAD], isCurrentMember: true }), { lead: ['keep', 'choose_keepers'], anesthesia_staff: ['keep', 'choose_keepers'] }],
  ['the head of anesthesia of another mission', standing({ markers: [], isCurrentMember: false, holdsAnesthesia: true }), { lead: null, anesthesia_staff: null }],
  ['marked, then gone from the mission', standing({ markers: [LEAD], isCurrentMember: false }), { lead: null, anesthesia_staff: null }],
  ['marked, a member, the mission completed', standing({ markers: [LEAD], isCurrentMember: true, missionCompleted: true }), { lead: [], anesthesia_staff: [] }],
  ['a member who holds Anesthesia', standing({ isCurrentMember: true, holdsAnesthesia: true }), { lead: [], anesthesia_staff: ['keep'] }],
  ['a member who holds Anesthesia, the mission completed', standing({ isCurrentMember: true, holdsAnesthesia: true, missionCompleted: true }), { lead: [], anesthesia_staff: [] }],
  ['holds Anesthesia, on no mission', standing({ holdsAnesthesia: true }), { lead: null, anesthesia_staff: null }],
  ['a surgeon on the mission', standing({ isCurrentMember: true }), { lead: [], anesthesia_staff: [] }],
  ['a planner on the mission', standing({ markers: ['planner'], isCurrentMember: true }), { lead: [], anesthesia_staff: [] }],
  ['a planner who is not a member', standing({ markers: ['planner'] }), { lead: null, anesthesia_staff: null }],
  ['a head of surgery on the mission', standing({ markers: ['surgical_lead'], isCurrentMember: true }), { lead: [], anesthesia_staff: [] }],
  ['a hundred markers that are not the one', standing({ markers: Array.from({ length: 100 }, (_, i) => `marker_${i}`), isCurrentMember: true }), { lead: [], anesthesia_staff: [] }],
];

describe('who may read and who may keep the sheet', () => {
  for (const keepers of SHEET_KEEPERS) {
    test.each(CALLERS)(`keepers = ${keepers}: %s`, (_name, who, want) => {
      const expected = want[keepers];
      expect(mayReadDrugSheet(who)).toBe(expected !== null);
      expect(allowedSheetMoves(who, keepers)).toEqual(expected ?? []);
      expect(mayKeepDrugSheet(who, keepers)).toBe((expected ?? []).includes('keep'));
    });
  }

  test('nobody keeps a sheet they may not read, whatever else is true of them', () => {
    const gone = standing({ markers: [LEAD], holdsAnesthesia: true, isCurrentMember: false });
    for (const keepers of SHEET_KEEPERS) expect(mayKeepDrugSheet(gone, keepers)).toBe(false);
  });

  test('both choices have their words, and the words name no kind of account', () => {
    expect(Object.keys(SHEET_KEEPERS_WORDS).sort()).toEqual([...SHEET_KEEPERS].sort());
    for (const words of Object.values(SHEET_KEEPERS_WORDS)) {
      expect(words).toContain('head of anesthesia');
      expect(words).not.toMatch(/licensed|verified|certified|qualified/i);
    }
  });
});

describe('the body of a save', () => {
  const typedAt = '2027-01-02T10:00:00.000Z';
  const rowId = '11111111-2222-4333-8444-555555555555';

  test('a stored row with its three parts, each whole', () => {
    const read = validateDrugSheetSave({
      rowId,
      onSite: { onSite: 'yes', amountNote: ' made-up note ', typedAt, seen: { onSite: 'not_known', amountNote: null } },
      needed: { needed: true, typedAt },
      rest: { note: '', typedAt },
    });
    expect(read).toEqual({
      ok: true,
      value: {
        rowId,
        add: null,
        onSite: { values: { onSite: 'yes', amount: null, amountNote: 'made-up note' }, typedAt, seen: { onSite: 'not_known', amount: null, amountNote: null }, unit: null },
        needed: { values: { needed: true, neededAmount: null, neededNote: null }, typedAt, seen: null, unit: null },
        rest: { values: { amountUnit: null, note: null }, typedAt, seen: null, unit: null },
      },
    });
  });

  test('a phone sends snake_case and 0 or 1 for a tick: read the same way', () => {
    const read = validateDrugSheetSave({ row_id: rowId, needed: { needed: 1, needed_note: 'made-up', typed_at: typedAt } });
    expect(read.ok && read.value.needed?.values).toEqual({ needed: true, neededAmount: null, neededNote: 'made-up' });
  });

  test('a new row is a name, with a strength as typed and the key of the list or none', () => {
    const read = validateDrugSheetSave({ add: { name: ' Testdrug One ', strength: '9 test/ml', drugKey: 'testdrug_one' } });
    expect(read).toEqual({ ok: true, value: { rowId: null, add: { drugKey: 'testdrug_one', name: 'Testdrug One', strength: '9 test/ml' } } });
    expect(validateDrugSheetSave({ add: { name: 'Testdrug Typed' } })).toEqual({ ok: true, value: { rowId: null, add: { drugKey: null, name: 'Testdrug Typed', strength: null } } });
  });

  const refused: [string, unknown][] = [
    ['no body', null],
    ['neither a row nor a new one', { rest: { note: 'n', typedAt } }],
    ['both a row and a new one', { rowId, add: { name: 'Testdrug' } }],
    ['a row with no part', { rowId }],
    ['a row id that is none', { rowId: 'nope', rest: { note: 'n', typedAt } }],
    ['an on-site value that is not one of the three', { rowId, onSite: { onSite: 'some', typedAt } }],
    ['a tick that is neither', { rowId, needed: { needed: 'maybe', typedAt } }],
    ['no time', { rowId, rest: { note: 'n' } }],
    ['a time that is not a time', { rowId, rest: { note: 'n', typedAt: 'this morning' } }],
    ['a dose', { rowId, onSite: { onSite: 'yes', typedAt, dose: '9 test units' } }],
    ['a rate', { rowId, needed: { needed: true, typedAt, rate: '9 test/h' } }],
    ['a patient', { rowId, patientId: rowId, rest: { note: 'n', typedAt } }],
    ['a case', { rowId, rest: { note: 'n', typedAt, caseId: rowId } }],
    ['a field of another part', { rowId, rest: { note: 'n', typedAt, onSite: 'yes' } }],
    ['a name that is empty', { add: { name: '  ' } }],
    ['a name that is too long', { add: { name: 'x'.repeat(DRUG_SHEET_LIMITS.name + 1) } }],
    ['a strength that is too long', { add: { name: 'Testdrug', strength: 'x'.repeat(DRUG_SHEET_LIMITS.strength + 1) } }],
    ['an on-site note that is too long', { rowId, onSite: { onSite: 'yes', amountNote: 'x'.repeat(DRUG_SHEET_LIMITS.amountNote + 1), typedAt } }],
    ['a needed note that is too long', { rowId, needed: { needed: true, neededNote: 'x'.repeat(DRUG_SHEET_LIMITS.neededNote + 1), typedAt } }],
    ['a row note that is too long', { rowId, rest: { note: 'x'.repeat(DRUG_SHEET_LIMITS.note + 1), typedAt } }],
    ['a seen value that is not one', { rowId, onSite: { onSite: 'yes', typedAt, seen: { onSite: 'lots' } } }],
  ];
  test.each(refused)('refused: %s', (_name, body) => {
    const read = validateDrugSheetSave(body);
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.errors.length).toBeGreaterThan(0);
  });

  test('the notes hold exactly what the table holds', () => {
    const fits = validateDrugSheetSave({
      rowId,
      onSite: { onSite: 'no', amountNote: 'x'.repeat(40), typedAt },
      needed: { needed: false, neededNote: 'x'.repeat(40), typedAt },
      rest: { note: 'x'.repeat(200), typedAt },
    });
    expect(fits.ok).toBe(true);
  });

  test('the parts of a save are stored in one order: the rest of the row, on site, needed', () => {
    const read = validateDrugSheetSave({ rowId, needed: { needed: true, typedAt }, onSite: { onSite: 'no', typedAt }, rest: { note: 'n', typedAt } });
    expect(read.ok && partsOfSave(read.value).map((p) => p.part)).toEqual(['row', 'on_site', 'needed']);
  });
});

describe('the parts of a row', () => {
  const row = {
    onSite: 'yes',
    amount: null,
    amountNote: 'made-up',
    onSiteByName: 'Made-up One',
    onSiteAt: '2027-01-01T08:00:00.000Z',
    needed: true,
    neededAmount: null,
    neededNote: null,
    neededByName: 'Made-up Two',
    neededAt: '2027-01-02T08:00:00.000Z',
    amountUnit: null,
    note: 'made-up row note',
    updatedByName: 'Made-up Three',
    updatedAt: '2027-01-02T09:00:00.000Z',
  } as DrugSheetRow;

  test('every field that can be typed belongs to exactly one part', () => {
    const all = Object.values(SHEET_PART_FIELDS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(['amount', 'amountNote', 'amountUnit', 'needed', 'neededAmount', 'neededNote', 'note', 'onSite']);
  });

  test('a part is read off a row whole, and two parts are the same only field by field', () => {
    expect(partValuesOf(row, 'on_site')).toEqual({ onSite: 'yes', amount: null, amountNote: 'made-up' });
    expect(partValuesOf(row, 'needed')).toEqual({ needed: true, neededAmount: null, neededNote: null });
    expect(partValuesOf(row, 'row')).toEqual({ amountUnit: null, note: 'made-up row note' });
    expect(samePartValues('on_site', row, { onSite: 'yes', amountNote: 'made-up' })).toBe(true);
    expect(samePartValues('on_site', row, { onSite: 'yes', amountNote: 'Made-up' })).toBe(false);
    expect(samePartValues('on_site', row, { onSite: 'no', amountNote: 'made-up' })).toBe(false);
    expect(samePartValues('needed', row, { needed: true })).toBe(true);
    expect(samePartValues('row', row, { note: null })).toBe(false);
  });

  test('each part says who typed it last and when', () => {
    expect(partStamp(row, 'on_site')).toEqual({ byName: 'Made-up One', at: '2027-01-01T08:00:00.000Z' });
    expect(partStamp(row, 'needed')).toEqual({ byName: 'Made-up Two', at: '2027-01-02T08:00:00.000Z' });
    expect(partStamp(row, 'row')).toEqual({ byName: 'Made-up Three', at: '2027-01-02T09:00:00.000Z' });
  });
});

describe('the filters and the clash rule', () => {
  test('All, Needed and Needed, not on site ask about the tick and the on-site value, never about a number', () => {
    expect([...SHEET_FILTERS]).toEqual(['all', 'needed', 'needed_not_on_site', 'short']);
    const none = { amountUnit: null, amount: null, neededAmount: null };
    const rows = [
      { needed: true, onSite: 'yes', ...none },
      { needed: true, onSite: 'no', ...none },
      { needed: true, onSite: 'not_known', ...none },
      { needed: false, onSite: 'no', ...none },
    ] as const;
    expect(rows.map((r) => sheetRowPasses('all', r))).toEqual([true, true, true, true]);
    expect(rows.map((r) => sheetRowPasses('needed', r))).toEqual([true, true, true, false]);
    expect(rows.map((r) => sheetRowPasses('needed_not_on_site', r))).toEqual([false, true, true, false]);
    // The same row with numbers on it answers those three the same way. Short is the one filter that reads them.
    const numbered = { needed: true, onSite: 'yes', amountUnit: 'testboxes', amount: 1, neededAmount: 999999 } as const;
    const three = ['all', 'needed', 'needed_not_on_site'] as const;
    expect(three.map((f) => sheetRowPasses(f, numbered))).toEqual(three.map((f) => sheetRowPasses(f, rows[0])));
    expect([sheetRowPasses('short', rows[0]), sheetRowPasses('short', numbered)]).toEqual([false, true]);
  });

  test('the one typed last is kept, whichever arrived first', () => {
    expect(typedLast(2000, null)).toBe(true);
    expect(typedLast(2000, 1000)).toBe(true);
    expect(typedLast(1000, 1000)).toBe(true);
    expect(typedLast(999, 1000)).toBe(false);
  });

  test('the page has one address per mission, and one for an organization without missions', () => {
    expect(drugSheetPagePath('abc')).toBe('/anesthesia-drugs/abc');
    expect(drugSheetPagePath(null)).toBe('/anesthesia-drugs/org');
  });
});

describe('a number on the sheet (phase DR2A)', () => {
  const typedAt = '2027-01-02T10:00:00.000Z';
  const rowId = '11111111-2222-4333-8444-555555555555';

  // Plainly test values: counts of containers, never a dose.
  const taken: [unknown, number | null][] = [
    [1, 1],
    [20, 20],
    [999999, 999999],
    ['1', 1],
    ['40', 40],
    [' 40 ', 40],
    ['999999', 999999],
    [null, null],
    [undefined, null],
    ['', null],
    ['   ', null],
  ];
  test.each(taken)('taken as typed: %p', (typed, want) => {
    expect(readSheetNumber(typed)).toBe(want);
  });

  const refusedNumbers: unknown[] = [0, '0', -3, '-3', 20.5, '20.5', '20,5', '20.0', 1000000, '1000000', 1e21, '2e1', '020', '+20', '20 ampoules', 'twenty', '٢٠', NaN, Infinity, true, {}, [20]];
  test.each(refusedNumbers.map((v) => [v]))('refused, never rounded or cut to fit: %p', (typed) => {
    expect(readSheetNumber(typed)).toBeUndefined();
  });

  test('what is stored is the number that was typed: no digit is added, dropped or changed', () => {
    for (const typed of ['1', '7', '19', '20', '21', '99', '100', '101', '999', '1000', '54321', '999998', '999999']) {
      expect(String(readSheetNumber(typed))).toBe(typed);
    }
  });

  test('a number comes with the unit the sender saw, on site and needed alike', () => {
    const read = validateDrugSheetSave({
      rowId,
      rest: { amountUnit: ' ampoules ', note: null, typedAt },
      onSite: { onSite: 'yes', amount: '20', unit: 'ampoules', typedAt },
      needed: { needed: true, neededAmount: 40, neededNote: 'made-up', unit: 'ampoules', typedAt },
    });
    expect(read.ok && read.value.rest).toEqual({ values: { amountUnit: 'ampoules', note: null }, typedAt, seen: null, unit: null });
    expect(read.ok && read.value.onSite).toEqual({ values: { onSite: 'yes', amount: 20, amountNote: null }, typedAt, seen: null, unit: 'ampoules' });
    expect(read.ok && read.value.needed).toEqual({ values: { needed: true, neededAmount: 40, neededNote: 'made-up' }, typedAt, seen: null, unit: 'ampoules' });
  });

  test('a note instead of a number, both, or neither: each is a row the sheet takes', () => {
    for (const onSite of [
      { onSite: 'yes', amountNote: 'a few, made-up', typedAt },
      { onSite: 'yes', amount: 20, amountNote: 'made-up', unit: 'vials', typedAt },
      { onSite: 'yes', typedAt },
      { onSite: 'no', amountNote: 'made-up', typedAt },
    ]) {
      expect({ onSite, ok: validateDrugSheetSave({ rowId, onSite }).ok }).toEqual({ onSite, ok: true });
    }
  });

  const errorsOf = (body: unknown) => {
    const read = validateDrugSheetSave(body);
    return read.ok ? [] : read.errors;
  };

  test('a number without the unit the sender saw is refused, with the sentence that says what to do', () => {
    expect(errorsOf({ rowId, onSite: { onSite: 'yes', amount: 20, typedAt } })).toEqual([`onSite: ${SHEET_NUMBER_NEEDS_UNIT_MESSAGE}`]);
    expect(errorsOf({ rowId, needed: { needed: true, neededAmount: 40, unit: '', typedAt } })).toEqual([`needed: ${SHEET_NUMBER_NEEDS_UNIT_MESSAGE}`]);
  });

  test('an on-site number goes with Yes only: No and Not known are not read as a number', () => {
    for (const onSite of ['no', 'not_known']) {
      expect(errorsOf({ rowId, onSite: { onSite, amount: 20, unit: 'ampoules', typedAt } })).toEqual([`onSite.amount: ${SHEET_ON_SITE_NUMBER_MESSAGE}`]);
    }
  });

  test('a needed number goes with the tick: the reader ticks nothing by itself', () => {
    expect(errorsOf({ rowId, needed: { needed: false, neededAmount: 40, unit: 'ampoules', typedAt } })).toEqual([`needed.neededAmount: ${SHEET_NEEDED_NUMBER_MESSAGE}`]);
    const ticked = validateDrugSheetSave({ rowId, needed: { needed: true, neededAmount: 40, unit: 'ampoules', typedAt } });
    expect(ticked.ok && ticked.value.needed?.values.needed).toBe(true);
  });

  test('a number that is not whole and in range is refused in either part, with the one sentence', () => {
    for (const bad of [0, 20.5, -1, 1000000, 'lots']) {
      expect(errorsOf({ rowId, onSite: { onSite: 'yes', amount: bad, unit: 'ampoules', typedAt } })).toEqual([`onSite.amount: ${SHEET_NUMBER_MESSAGE}`]);
      expect(errorsOf({ rowId, needed: { needed: true, neededAmount: bad, unit: 'ampoules', typedAt } })).toEqual([`needed.neededAmount: ${SHEET_NUMBER_MESSAGE}`]);
    }
  });

  test('the unit is one word of the draft list or a typed one, at most as long as the column', () => {
    expect([...SHEET_UNITS]).toEqual(['ampoules', 'vials', 'bottles', 'bags', 'tablets', 'tubes', 'boxes']);
    expect(SHEET_UNITS_NOTE).toBe('Draft, not yet checked by a clinician');
    for (const unit of SHEET_UNITS) expect(unit.length).toBeLessThanOrEqual(DRUG_SHEET_LIMITS.amountUnit);
    expect(validateDrugSheetSave({ rowId, rest: { amountUnit: 'made-up word', typedAt } }).ok).toBe(true);
    expect(validateDrugSheetSave({ rowId, rest: { amountUnit: 'x'.repeat(17), typedAt } }).ok).toBe(false);
    // No unit of a dose is on the list.
    expect(SHEET_UNITS.join(' ')).not.toMatch(/\b(mg|mcg|ml|g|kg|units?|iu)\b/i);
  });

  test('a number changes nothing about what All, Needed and Needed, not on site show', () => {
    const plain = { needed: true, onSite: 'yes', amountUnit: 'testboxes', amount: null, neededAmount: null } as const;
    const three = ['all', 'needed', 'needed_not_on_site'] as const;
    for (const numbers of [{ amount: 1, neededAmount: 999999 }, { amount: 999999, neededAmount: 1 }, { amount: 30, neededAmount: 30 }, { amount: null, neededAmount: 40 }]) {
      expect(three.map((f) => sheetRowPasses(f, { ...plain, ...numbers }))).toEqual(three.map((f) => sheetRowPasses(f, plain)));
    }
    // One filter is about the numbers, and only the one of D13: no "enough", no "low".
    expect([...SHEET_FILTERS]).toEqual(['all', 'needed', 'needed_not_on_site', 'short']);
  });
});

describe('short by: the one comparison, on one row (D13)', () => {
  // Plainly test values: counts of made-up containers.
  const row = (over: Partial<Parameters<typeof shortBy>[0]> = {}) => ({ onSite: 'yes' as const, amount: 20 as number | null, needed: true, neededAmount: 40 as number | null, amountUnit: 'testboxes' as string | null, ...over });

  // Every row of the plan's table ("What the app does with a number", the edge cases, the phase's tests).
  const TABLE: [string, Parameters<typeof shortBy>[0], number | null][] = [
    ['both numbers, needed is more (the plan: needed 40, on site 20)', row(), 20],
    ['both numbers, needed is more by one', row({ amount: 39 }), 1],
    ['both numbers at the ends of the range', row({ amount: 1, neededAmount: 999999 }), 999998],
    ['both numbers, the same', row({ amount: 30, neededAmount: 30 }), null],
    ['both numbers, on site is more', row({ amount: 61, neededAmount: 9 }), null],
    ['both numbers, on site is more by one', row({ amount: 41 }), null],
    ['the on-site number is missing (a note instead)', row({ amount: null }), null],
    ['the needed number is missing (a tick and a note)', row({ neededAmount: null }), null],
    ['both numbers are missing', row({ amount: null, neededAmount: null }), null],
    ['on site "no", needed 40: not read as zero', row({ onSite: 'no', amount: null }), null],
    ['on site "not known", needed 40: not read as zero', row({ onSite: 'not_known', amount: null }), null],
    ['on site "no" with a number left on the row: the number is not read', row({ onSite: 'no', amount: 5 }), null],
    ['on site "not known" with a number left on the row', row({ onSite: 'not_known', amount: 5 }), null],
    ['not ticked needed, with a number left on the row', row({ needed: false }), null],
    ['no unit on the row', row({ amountUnit: null }), null],
  ];
  test.each(TABLE)('%s', (_what, given, want) => {
    const before = JSON.stringify(given);
    expect(shortBy(given)).toBe(want);
    // It changes nothing it was given.
    expect(JSON.stringify(given)).toBe(before);
  });

  test('the answer is the difference exactly, a whole number of one or more, or nothing: never zero, never negative', () => {
    for (const [onSite, needed] of [[1, 2], [7, 19], [20, 40], [99, 100], [100, 1000], [54321, 999999]] as const) {
      expect(shortBy(row({ amount: onSite, neededAmount: needed }))).toBe(needed - onSite);
    }
    for (const [onSite, needed] of [[2, 1], [2, 2], [999999, 1], [999999, 999999]] as const) {
      expect(shortBy(row({ amount: onSite, neededAmount: needed }))).toBeNull();
    }
  });

  test('it reads one row: it takes one row and has no way to be given two', () => {
    expect(shortBy.length).toBe(1);
  });

  test('the filter Short lists exactly the rows that carry the line; Needed, not on site finds the rows it cannot speak of', () => {
    for (const [what, given, want] of TABLE) {
      expect({ what, short: sheetRowPasses('short', given) }).toEqual({ what, short: want !== null });
    }
    const notOnSite = row({ onSite: 'no', amount: null });
    expect([sheetRowPasses('short', notOnSite), sheetRowPasses('needed_not_on_site', notOnSite)]).toEqual([false, true]);
    const shortRow = row();
    expect([sheetRowPasses('short', shortRow), sheetRowPasses('needed_not_on_site', shortRow), sheetRowPasses('needed', shortRow), sheetRowPasses('all', shortRow)]).toEqual([true, false, true, true]);
  });
});
