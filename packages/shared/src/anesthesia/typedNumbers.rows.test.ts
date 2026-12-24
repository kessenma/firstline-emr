// Typed numbers of the anesthesia record and its settings that were stored as a different
// number: the own limit table (2,500 kept as 2.5, at save and at every check), drug list
// strengths split inside 0,5%, and the record's number pad (1.000 charted as 1).
import { describe, expect, test } from 'bun:test';
import { validateLimitTableChoice } from './api';
import { readDose, readFluid, doseDraftFor } from './forms';
import { drugByKey } from './catalog';
import { activeTable, emptyOwnRow, readOwnRow, readPositive, volumeDose } from './localAnestheticLimits';
import { ALL_ROUND_FIELDS, padNumber, readRound } from './rounds';
import { splitStrengths } from './webAdminLists';

const HELP = 'type a plain number, such as 2.5 or 2500, without thousands separators.';
const row = (name: string, maxMg: string) => ({ ...emptyOwnRow(), name, maxMg });

describe('own limit table (readPositive, readOwnRow)', () => {
  test('2,500 and 2.500 are refused, not read as 2.5', () => {
    expect(readPositive('2,500')).toBeNull();
    expect(readPositive('2.500')).toBeNull();
    expect(readOwnRow(row('Lidocaine', '2,500'))).toEqual({ ok: false, error: `Lidocaine: ${HELP}` });
  });

  test('a decimal comma and Arabic-Indic digits are read', () => {
    expect(readPositive('2,5')).toBe(2.5);
    expect(readPositive('٤٫٥')).toBe(4.5);
    expect(readPositive('٣٠٠')).toBe(300);
    expect(readPositive('4.5')).toBe(4.5);
    expect(readPositive('300')).toBe(300);
  });

  test('a volume of 1,500 ml is not read as 1.5 ml', () => {
    expect(volumeDose('1,500', '1', '%')).toBeNull();
    expect(volumeDose('20', '0,5', '%')?.mg).toBe(100);
  });
});

describe('own limit table rows saved earlier that are refused now', () => {
  const settings = { tableId: 'own' as const, ownRows: [row('Lidocaine', '2,500'), row('Bupivacaine', '175')] };

  test('the readable rows are used, and the table says which row is not checked', () => {
    const table = activeTable(settings);
    expect(table?.rows.map((r) => r.key)).toEqual(['bupivacaine']);
    expect(table?.unreadable).toEqual([{ key: 'lidocaine', name: 'Lidocaine' }]);
    expect(table?.notes.join(' ')).toContain('Lidocaine');
    expect(table?.notes.join(' ')).toContain('not checked');
  });

  test('when no row can be read, the check says so instead of going quiet', () => {
    const table = activeTable({ tableId: 'own', ownRows: [row('Lidocaine', '2,500')] });
    expect(table).not.toBeNull();
    expect(table?.rows).toEqual([]);
    expect(table?.unreadable).toEqual([{ key: 'lidocaine', name: 'Lidocaine' }]);
  });

  test('an own table with no row at all is still off', () => {
    expect(activeTable({ tableId: 'own', ownRows: [] })).toBeNull();
  });

  test('the server refuses a row it would store as a different number', () => {
    const read = validateLimitTableChoice({ tableId: 'own', ownRows: [row('Lidocaine', '2,500'), row('Bupivacaine', '175')] });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.errors).toContain(`Lidocaine: ${HELP}`);
  });
});

describe('admin drug list strengths (splitStrengths)', () => {
  test('a decimal comma stays inside its strength', () => {
    expect(splitStrengths('0,5%, 50 mg/ml')).toEqual(['0,5%', '50 mg/ml']);
    expect(splitStrengths('٠,٥%, 1%')).toEqual(['٠,٥%', '1%']);
  });

  test('a comma that is not between two digits still splits', () => {
    expect(splitStrengths('0.5%, 50 mg/ml\n 1:200 000 ')).toEqual(['0.5%', '50 mg/ml', '1:200 000']);
    expect(splitStrengths('1%,2%')).toEqual(['1%', '2%']);
    expect(splitStrengths(' , ')).toEqual([]);
  });
});

describe("the record's number pad (padNumber, readRound, readDose, readFluid)", () => {
  test('1.000 is refused, not charted as 1', () => {
    expect(padNumber('1.000')).toBeNull();
    const draft = { ...doseDraftFor(drugByKey('fentanyl')!), dose: '1.000' };
    expect(readDose(draft)).toEqual({ ok: false, error: `Dose: ${HELP}` });
  });

  test('a round value of 36.500 is refused with the sentence', () => {
    const fields = ALL_ROUND_FIELDS.filter((f) => f.key === 'temperature');
    const draft = { pulse: '', systolic: '', diastolic: '', spo2: '', etco2: '', respiration: '', temperature: '36.500', respondsToVoice: null };
    const read = readRound(draft, fields, false);
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error).toBe(`${fields[0].label}: ${HELP}`);
  });

  test('a dose by volume of 1.000 ml is refused with the sentence', () => {
    const draft = { ...doseDraftFor(drugByKey('lidocaine')!) };
    const local = { withEpinephrine: false, byVolume: true, volume: null, typed: { volume: '1.000', strength: '1' } };
    expect(readDose(draft, local)).toEqual({ ok: false, error: `Volume: ${HELP}` });
  });

  test('what the pad types otherwise reads as before', () => {
    expect(padNumber('36.5')).toBe(36.5);
    expect(padNumber('120')).toBe(120);
    expect(padNumber('0.25')).toBe(0.25);
    expect(padNumber('')).toBeNull();
    expect(readFluid('fluid_in', '500', '')).toEqual({ ok: true, value: { kind: 'fluid_in', volumeMl: 500, label: null } });
  });
});
