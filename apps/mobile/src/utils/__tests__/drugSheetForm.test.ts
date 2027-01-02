// The form of one row of a mission's drugs sheet on the phone, and what a save writes on this
// phone (utils/drugSheet/form.ts; drugs-on-a-mission, phase DR3, D11). Made-up drugs and
// people; every number is a test value.
import {
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  type DrugSheetRow,
} from '@firstline/shared/anesthesia';
import { changedParts, draftAfter, draftOf, draftProblems, partsOfDraft, questionOf, saveStatements, type SheetDraft } from '../drugSheet/form';
import { typedId, type TypedPart } from '../drugSheet/rows';

const M = '11111111-1111-4111-8111-111111111111';
const TYPED_AT = '2027-01-02T11:00:00.000Z';
const BY = { id: 'u-keeper', name: 'Test Keeper' };

const stored = (more: Partial<DrugSheetRow> = {}): DrugSheetRow => ({
  id: 'r1',
  missionId: M,
  scopeKey: M,
  drugKey: null,
  name: 'Testdrug A',
  strength: null,
  amountUnit: 'boxes',
  onSite: 'yes',
  amount: 20,
  amountNote: null,
  onSiteByName: 'Test Sara',
  onSiteAt: '2027-01-01T09:00:00.000Z',
  needed: true,
  neededAmount: 40,
  neededNote: null,
  neededByName: 'Test Sara',
  neededAt: '2027-01-01T09:00:00.000Z',
  note: null,
  source: 'team',
  reportedByName: null,
  updatedById: null,
  updatedByName: 'Test Sara',
  updatedAt: '2027-01-01T09:00:00.000Z',
  createdAt: '2027-01-01T09:00:00.000Z',
  ...more,
});

const yes = () => true;
const no = () => false;

describe("the editor's checks", () => {
  const draft = (more: Partial<SheetDraft> = {}): SheetDraft => ({ ...draftOf(stored()), ...more });

  it('opens on the row as it is stored: a number as its own digits', () => {
    expect(draftOf(stored())).toEqual({ rowId: 'r1', amountUnit: 'boxes', onSite: 'yes', amount: '20', amountNote: '', needed: true, neededAmount: '40', neededNote: '', note: '' });
    expect(draftProblems(draftOf(stored()))).toEqual([]);
  });

  it.each(['0', '20.5', '-3', '1000000', '020', '2e1', 'twenty', '20 boxes'])('refuses "%s" as a number, and changes it into nothing', (typed) => {
    expect(draftProblems(draft({ amount: typed }))).toEqual([SHEET_NUMBER_MESSAGE]);
    expect(draftProblems(draft({ neededAmount: typed }))).toEqual([SHEET_NUMBER_MESSAGE]);
    // What is sent for a number that cannot be read is no number: never a rounded or cut one.
    expect(partsOfDraft(draft({ amount: typed })).on_site.amount).toBeNull();
  });

  it('keeps a number exactly as typed', () => {
    expect(partsOfDraft(draft({ amount: '999999', neededAmount: '1' }))).toMatchObject({ on_site: { amount: 999999 }, needed: { neededAmount: 1 } });
  });

  it('asks for the unit before a number, for Yes with a number on site, and for the tick with a needed number', () => {
    expect(draftProblems(draft({ amountUnit: '  ' }))).toEqual([SHEET_NUMBER_NEEDS_UNIT_MESSAGE]);
    expect(draftProblems(draft({ onSite: 'no' }))).toEqual([SHEET_ON_SITE_NUMBER_MESSAGE]);
    expect(draftProblems(draft({ needed: false }))).toEqual([SHEET_NEEDED_NUMBER_MESSAGE]);
  });

  it('asks before another unit clears both numbers, and a "no" leaves the form as it was', () => {
    expect(questionOf(draft(), { amountUnit: 'bags' })).toBe('unit');
    expect(draftAfter(draft(), { amountUnit: 'bags' }, no)).toBeNull();
    expect(draftAfter(draft(), { amountUnit: 'bags' }, yes)).toMatchObject({ amountUnit: 'bags', amount: '', neededAmount: '' });
    // Nothing is converted into the new unit: the numbers are gone, not changed.
    expect(partsOfDraft(draftAfter(draft(), { amountUnit: 'bags' }, yes)!)).toMatchObject({ on_site: { amount: null }, needed: { neededAmount: null } });
    // A first unit on a row without one clears nothing.
    expect(questionOf(draft({ amountUnit: '' }), { amountUnit: 'bags' })).toBeNull();
    expect(draftAfter(draft({ amountUnit: '' }), { amountUnit: 'bags' }, no)).toMatchObject({ amount: '20', neededAmount: '40' });
  });

  it('asks before On site leaves Yes with a number, and before the tick comes off a needed number', () => {
    expect(questionOf(draft(), { onSite: 'no' })).toBe('on_site');
    expect(draftAfter(draft(), { onSite: 'no' }, yes)).toMatchObject({ onSite: 'no', amount: '' });
    expect(questionOf(draft(), { needed: false })).toBe('needed');
    expect(draftAfter(draft(), { needed: false }, yes)).toMatchObject({ needed: false, neededAmount: '' });
    expect(questionOf(draft(), { amountNote: 'a made-up note' })).toBeNull();
  });

  it('typing a needed number ticks Needed, where the person sees it', () => {
    expect(draftAfter(draft({ needed: false, neededAmount: '' }), { neededAmount: '7' }, no)).toMatchObject({ needed: true, neededAmount: '7' });
  });
});

describe('what a save writes on this phone', () => {
  const save = (draft: SheetDraft, pending: TypedPart[] = [], row = stored()) => saveStatements({ row, draft, typedAt: TYPED_AT, by: BY, pending });

  it('writes nothing when no part changed', () => {
    expect(save(draftOf(stored()))).toEqual([]);
    expect(changedParts(draftOf(stored()), stored())).toEqual([]);
  });

  it('changes only the part that was changed, with who typed it and when, and notes what was seen', () => {
    const statements = save({ ...draftOf(stored()), amount: '12' });
    expect(statements).toEqual([
      {
        sql: 'UPDATE mission_drug_sheet_rows SET on_site = ?, amount = ?, amount_note = ?, on_site_by_name = ?, on_site_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?',
        params: ['yes', 12, null, 'Test Keeper', TYPED_AT, 'u-keeper', 'Test Keeper', TYPED_AT, 'r1'],
      },
      {
        sql: 'INSERT INTO drug_sheet_typed (id, row_id, scope_key, part, seen, unit, typed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        params: [typedId('r1', 'on_site'), 'r1', M, 'on_site', JSON.stringify({ onSite: 'yes', amount: 20, amountNote: null }), 'boxes', TYPED_AT],
      },
      { sql: 'DELETE FROM drug_sheet_said WHERE row_id = ? AND part = ?', params: ['r1', 'on_site'] },
    ]);
    // The needed part and the rest of the row are not touched: someone else's change to them stands.
    expect(statements[0].sql).not.toMatch(/needed|amount_unit/);
  });

  it('a part changed a second time before it was sent keeps what was seen the first time, with the last typing', () => {
    const pending: TypedPart[] = [{ id: typedId('r1', 'on_site'), rowId: 'r1', part: 'on_site', seen: { onSite: 'yes', amount: 20, amountNote: null }, unit: 'boxes', typedAt: '2027-01-02T10:00:00.000Z' }];
    // The row on the phone already shows the first change (12); the person now types 15.
    const statements = save({ ...draftOf(stored({ amount: 12 })), amount: '15' }, pending, stored({ amount: 12 }));
    expect(statements[0].params.slice(0, 3)).toEqual(['yes', 15, null]);
    expect(statements[1]).toEqual({ sql: 'UPDATE drug_sheet_typed SET unit = ?, typed_at = ? WHERE id = ?', params: ['boxes', TYPED_AT, typedId('r1', 'on_site')] });
    // No second note, and the first note's `seen` (20) is not overwritten with the phone's own 12.
    expect(statements.filter((s) => /INSERT INTO drug_sheet_typed/.test(s.sql))).toEqual([]);
  });

  it('"on site" and "needed" are two parts: each is written and noted by itself', () => {
    const statements = save({ ...draftOf(stored()), amountNote: 'in the test cupboard', neededNote: 'ask Test Omar' });
    expect(statements[0].sql).toBe(
      'UPDATE mission_drug_sheet_rows SET on_site = ?, amount = ?, amount_note = ?, on_site_by_name = ?, on_site_at = ?, needed = ?, needed_amount = ?, needed_note = ?, needed_by_name = ?, needed_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?',
    );
    expect(statements.filter((s) => /INSERT INTO drug_sheet_typed/.test(s.sql)).map((s) => s.params[3])).toEqual(['on_site', 'needed']);
  });

  it('the rest of the row (the unit, the note) is a part of its own and carries no unit of a number', () => {
    const statements = save({ ...draftOf(stored({ amount: null, neededAmount: null })), note: 'a made-up note' }, [], stored({ amount: null, neededAmount: null }));
    expect(statements[0]).toEqual({
      sql: 'UPDATE mission_drug_sheet_rows SET amount_unit = ?, note = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?',
      params: ['boxes', 'a made-up note', 'u-keeper', 'Test Keeper', TYPED_AT, 'r1'],
    });
    expect(statements[1].params).toEqual([typedId('r1', 'row'), 'r1', M, 'row', JSON.stringify({ amountUnit: 'boxes', note: null }), null, TYPED_AT]);
  });

  it('a number goes with the unit the person saw beside it: the one in the form', () => {
    // A first unit typed together with a first number.
    const row = stored({ amountUnit: null, amount: null, neededAmount: null, needed: false, onSite: 'not_known' });
    const statements = save({ ...draftOf(row), amountUnit: 'vials', onSite: 'yes', amount: '3' }, [], row);
    const notes = statements.filter((s) => /INSERT INTO drug_sheet_typed/.test(s.sql));
    expect(notes.map((s) => [s.params[3], s.params[5]])).toEqual([
      ['on_site', 'vials'],
      ['row', null],
    ]);
  });

  it('a new save of a part puts away what the server said about the earlier one', () => {
    const statements = save({ ...draftOf(stored()), amount: '12' });
    expect(statements[statements.length - 1]).toEqual({ sql: 'DELETE FROM drug_sheet_said WHERE row_id = ? AND part = ?', params: ['r1', 'on_site'] });
  });
});
