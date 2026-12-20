// packages/shared/src/anesthesia/limitChoiceSave.test.ts
// Saving the choice of limit table: nothing is saved that was not chosen, nothing empty.
import { describe, expect, test } from 'bun:test';
import { validateLimitTableChoice } from './api';
import {
  LIMIT_CHOICE_UNCHANGED,
  OWN_TABLE_NEEDS_A_ROW,
  OWN_TABLE_SOURCE_LINE,
  limitChoiceConfirm,
  limitChoiceProblem,
  sameLimitChoice,
} from './limitChoiceSave';
import {
  DEFAULT_LIMIT_SETTINGS,
  PUBLISHED_TABLES,
  emptyOwnRow,
  rowText,
  type LimitSettings,
} from './localAnestheticLimits';

const row = { ...emptyOwnRow(), name: 'Madeupcaine', mgPerKg: '4' };
const own = (rows = [row]): LimitSettings => ({ tableId: 'own', ownRows: rows });
const OFF = DEFAULT_LIMIT_SETTINGS;

describe('the same choice', () => {
  test('is the same table; rows count only for the own table', () => {
    expect(sameLimitChoice(OFF, { tableId: null, ownRows: [row] })).toBe(true);
    expect(sameLimitChoice({ tableId: 'statpearls', ownRows: [] }, { tableId: 'statpearls', ownRows: [row] })).toBe(true);
    expect(sameLimitChoice({ tableId: 'statpearls', ownRows: [] }, { tableId: 'load_calc', ownRows: [] })).toBe(false);
    expect(sameLimitChoice(own(), own([{ ...row }]))).toBe(true);
    expect(sameLimitChoice(own(), own([{ ...row, maxMg: '280' }]))).toBe(false);
    expect(sameLimitChoice(own(), own([row, row]))).toBe(false);
  });
});

describe('what can be saved', () => {
  test('nobody has picked and nothing is chosen: there is nothing to save', () => {
    expect(limitChoiceProblem(OFF, OFF)).toBe(LIMIT_CHOICE_UNCHANGED);
  });

  test('the choice in use is not saved again', () => {
    const inUse: LimitSettings = { tableId: 'load_calc', ownRows: [] };
    expect(limitChoiceProblem({ tableId: 'load_calc', ownRows: [] }, inUse)).toBe(LIMIT_CHOICE_UNCHANGED);
    expect(limitChoiceProblem(own(), own())).toBe(LIMIT_CHOICE_UNCHANGED);
  });

  test('a published table that is not in use can be saved; so can switching the check off', () => {
    for (const table of PUBLISHED_TABLES) expect(limitChoiceProblem({ tableId: table.id, ownRows: [] }, OFF)).toBeNull();
    expect(limitChoiceProblem(OFF, { tableId: 'statpearls', ownRows: [] })).toBeNull();
  });

  test('our own table is never saved empty or with a row that cannot be read', () => {
    expect(limitChoiceProblem(own([]), OFF)).toBe(OWN_TABLE_NEEDS_A_ROW);
    expect(limitChoiceProblem(own([emptyOwnRow()]), OFF)).toBe('Type the drug.');
    expect(limitChoiceProblem(own([{ ...row, mgPerKg: '' }]), OFF)).toBe('Madeupcaine: type mg per kg, a maximum in mg, or both.');
    // An empty own table that an older build saved is still refused, not called "in use".
    expect(limitChoiceProblem(own([]), own([]))).toBe(OWN_TABLE_NEEDS_A_ROW);
    expect(limitChoiceProblem(own(), OFF)).toBeNull();
    expect(limitChoiceProblem(own([{ ...row, maxMg: '280' }]), own())).toBeNull();
  });

  test('the server refuses an empty own table too, with the same sentence; "off" it reads, and stores only after a table', () => {
    expect(validateLimitTableChoice({ id: null, tableId: 'own', ownRows: [] })).toEqual({ ok: false, errors: [OWN_TABLE_NEEDS_A_ROW] });
    expect(validateLimitTableChoice({ id: null, tableId: null, ownRows: [] }).ok).toBe(true);
  });
});

describe('the question before a save', () => {
  test('a published table: its name, its source and its address, as the table file has them', () => {
    for (const table of PUBLISHED_TABLES) {
      const asked = limitChoiceConfirm({ tableId: table.id, ownRows: [] });
      expect(asked.title).toBe('Use this table for the whole organization?');
      expect(asked.yes).toBe('Yes, use this table');
      expect(asked.lines.slice(0, 3)).toEqual([table.name, `Source: ${table.source}`, table.sourceUrl!]);
      for (const note of table.notes) expect(asked.lines).toContain(note);
    }
  });

  test('our own table: whose it is, and the rows that would be used', () => {
    const asked = limitChoiceConfirm(own());
    expect(asked.lines).toEqual(['Our own table', OWN_TABLE_SOURCE_LINE, 'Madeupcaine: 4 mg per kg']);
    expect(asked.lines.slice(2)).toEqual(rowText({ key: 'madeupcaine', name: 'Madeupcaine', plain: { mgPerKg: 4, maxMg: null }, withEpinephrine: null }));
  });

  test('off: says the check goes off for everyone', () => {
    const asked = limitChoiceConfirm(OFF);
    expect(asked.title).toBe('Switch the limit check off for the whole organization?');
    expect(asked.yes).toBe('Yes, switch the check off');
    expect(asked.lines).toEqual(['No table: no dose will show a share of a limit.']);
  });

  test('no question proposes a dose', () => {
    const all = [OFF, own(), ...PUBLISHED_TABLES.map((t) => ({ tableId: t.id, ownRows: [] }))].map(limitChoiceConfirm);
    for (const asked of all) expect([asked.title, asked.yes].join(' ')).not.toMatch(/recommend|suggest|give \d/i);
  });
});
