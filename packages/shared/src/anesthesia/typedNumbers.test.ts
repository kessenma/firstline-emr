import { describe, expect, test } from 'bun:test';
import { createI18n } from '../i18n';
import { readOwnRow, readOwnRows, readPositive, volumeDose } from './localAnestheticLimits';
import { splitStrengths } from './webAdminLists';

// Numbers an admin types into the organization's own limit table, and the strengths stocked,
// go through the strict reader (plan D8): a decimal comma and Arabic digits are read, a number
// that could be 2.5 or 2500 is refused instead of being read as 2.5.

// main's sentence (plainNumberHelp, visits/typedNumber.ts)
const HELP = 'Lidocaine: type a plain number, such as 2.5 or 2500, without thousands separators.';
const row = (maxMg: string, mgPerKg = '') => ({ name: 'Lidocaine', mgPerKg, maxMg, epiMgPerKg: '', epiMaxMg: '' });

describe('readPositive', () => {
  test('reads what it read before the same way', () => {
    for (const [typed, value] of [['4.5', 4.5], ['300', 300], ['4,5', 4.5], [' 7 ', 7], ['0.25', 0.25]] as const) {
      expect(readPositive(typed)).toBe(value);
    }
    expect(readPositive('0')).toBeNull();
    expect(readPositive('abc')).toBeNull();
  });

  test('reads Arabic digits, refuses a number that could be read two ways', () => {
    expect(readPositive('\u0664\u066b\u0665')).toBe(4.5);
    expect(readPositive('2,500')).toBeNull();
    expect(readPositive('2.500')).toBeNull();
  });
});

describe('readOwnRow', () => {
  test('2,500 is refused with the help sentence instead of checked as 2.5', () => {
    expect(readOwnRow(row('2,500'))).toEqual({ ok: false, error: HELP });
    expect(readOwnRows([row('2.500')]).rows).toEqual([]);
  });

  test('what was refused before keeps its sentence; what was read is read the same', () => {
    expect(readOwnRow(row('abc'))).toEqual({ ok: false, error: 'Lidocaine: use numbers above 0.' });
    const ok = readOwnRow(row('300', '4,5'));
    expect(ok.ok && ok.row.plain).toEqual({ mgPerKg: 4.5, maxMg: 300 });
  });

  test("a reader's translator gives the sentences in its language", () => {
    const de = createI18n('de', {
      '{label}: type a plain number, such as 2.5 or 2500, without thousands separators.': '{label}: einfache Zahl wie 2.5 oder 2500',
      '{name}: use numbers above 0.': '{name}: Zahlen über 0 verwenden.',
    });
    expect(readOwnRow(row('2,500'), de)).toEqual({ ok: false, error: expect.stringContaining('einfache Zahl') });
    expect(readOwnRow(row('abc'), de)).toEqual({ ok: false, error: expect.stringContaining('Zahlen über 0') });
  });
});

describe('volumeDose (the phone types volume and strength)', () => {
  test('a decimal comma is read, an unclear number gives no dose', () => {
    expect(volumeDose('20', '0,5', '%')?.mg).toBe(100);
    expect(volumeDose('2,500', '0.5', '%')).toBeNull();
  });
});

describe('splitStrengths', () => {
  // main's splitStrengths: a strength is kept as typed (main wins over the branch's rewrite
  // of "0,5%" as "0.5%"); a comma between two digits stays inside its strength.
  test('a comma between two digits is a decimal mark, not a new strength', () => {
    expect(splitStrengths('0,5%, 50 mg/ml')).toEqual(['0,5%', '50 mg/ml']);
    expect(splitStrengths('0,5%,1%')).toEqual(['0,5%', '1%']);
    expect(splitStrengths('\u0660\u066b\u0665%')).toEqual(['\u0660\u066b\u0665%']);
  });

  test('a number that could be read two ways is kept as typed, in one piece', () => {
    expect(splitStrengths('5,000 units/mL, 1%')).toEqual(['5,000 units/mL', '1%']);
  });

  test('lists typed with a point stay exactly as before', () => {
    expect(splitStrengths('0.5%, 50 mg/ml')).toEqual(['0.5%', '50 mg/ml']);
    expect(splitStrengths('1%,2%\n0.50%')).toEqual(['1%', '2%', '0.50%']);
    expect(splitStrengths(' , ')).toEqual([]);
  });
});
