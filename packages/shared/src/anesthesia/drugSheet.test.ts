// A mission's drugs sheet, the pure part (docs/features/anesthesia/drugs-on-a-mission, D1, D7,
// D11): who may read and keep it, the body of a save, the filters and the clash rule.
// The same rules against the real route and a real database: apps/web/lib/anesthesia/drugSheet.db.test.ts.
import { describe, expect, test } from 'bun:test';
import {
  DRUG_SHEET_LIMITS,
  SHEET_FILTERS,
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
        onSite: { values: { onSite: 'yes', amount: null, amountNote: 'made-up note' }, typedAt, seen: { onSite: 'not_known', amount: null, amountNote: null } },
        needed: { values: { needed: true, neededAmount: null, neededNote: null }, typedAt, seen: null },
        rest: { values: { amountUnit: null, note: null }, typedAt, seen: null },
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
  test('a filter asks about the tick and the on-site value, never about a number', () => {
    expect([...SHEET_FILTERS]).toEqual(['all', 'needed', 'needed_not_on_site']);
    const rows = [
      { needed: true, onSite: 'yes' },
      { needed: true, onSite: 'no' },
      { needed: true, onSite: 'not_known' },
      { needed: false, onSite: 'no' },
    ] as const;
    expect(rows.map((r) => sheetRowPasses('all', r))).toEqual([true, true, true, true]);
    expect(rows.map((r) => sheetRowPasses('needed', r))).toEqual([true, true, true, false]);
    expect(rows.map((r) => sheetRowPasses('needed_not_on_site', r))).toEqual([false, true, true, false]);
    // The same row with numbers on it answers every filter the same way.
    const numbered = { needed: true, onSite: 'yes', amount: 1, neededAmount: 999999 } as const;
    expect(SHEET_FILTERS.map((f) => sheetRowPasses(f, numbered))).toEqual(SHEET_FILTERS.map((f) => sheetRowPasses(f, rows[0])));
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
