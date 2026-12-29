// Typed numbers that were stored as a different number (2,500 kept as 2.5). Each reader below
// must read a decimal comma and Arabic-Indic digits, and refuse what could be read two ways
// with one plain sentence, so nothing is saved.
import { describe, expect, test } from 'bun:test';
import { parseMeasureNumber, readMeasureEntry, readTypedMeasures } from './units';

const HELP = 'type a plain number, such as 2.5 or 2500, without thousands separators.';

describe('vitals and Patient Info height and weight (parseMeasureNumber, readMeasureEntry)', () => {
  test('2,500 and 2.500 are not read as 2.5', () => {
    expect(parseMeasureNumber('2,500')).toBeNaN();
    expect(parseMeasureNumber('2.500')).toBeNaN();
    expect(parseMeasureNumber('1.250')).toBeNaN();
  });

  test('a refused number says what to type, and nothing is read', () => {
    expect(readMeasureEntry({ unit: 'kg', value: '2,500' }, 'Weight')).toEqual({ ok: false, error: `Weight: ${HELP}` });
    expect(readMeasureEntry({ unit: 'ft_in', value: '', feet: '5', inches: '1.500' }, 'Height')).toEqual({
      ok: false,
      error: `Height: ${HELP}`,
    });
  });

  test('a decimal comma and Arabic-Indic or Persian digits are read', () => {
    expect(parseMeasureNumber('36,8')).toBe(36.8);
    expect(parseMeasureNumber('0,500')).toBe(0.5);
    expect(parseMeasureNumber('٣٦٫٨')).toBe(36.8);
    expect(parseMeasureNumber('٧٢')).toBe(72);
    expect(parseMeasureNumber('۷۲,۵')).toBe(72.5);
    expect(readMeasureEntry({ unit: 'kg', value: '٨١٫٥' }, 'Weight')).toEqual({ ok: true, value: 81.5, unit: 'kg' });
  });

  test('English input reads as before', () => {
    for (const [typed, value] of [['2.5', 2.5], ['2', 2], ['36.5', 36.5], ['120', 120], ['2500', 2500], ['.5', 0.5]] as const) {
      expect(parseMeasureNumber(typed)).toBe(value);
    }
    expect(parseMeasureNumber('  ')).toBeNull();
    expect(parseMeasureNumber('tall')).toBeNaN();
    expect(readMeasureEntry({ unit: 'kg', value: 'tall' }, 'Weight')).toEqual({ ok: false, error: 'Weight: enter a number' });
  });
});

describe("the server's reading of a height or weight sent as text (readTypedMeasures)", () => {
  test('2,500 is refused, not stored as 2.5', () => {
    const read = readTypedMeasures({ weightValue: '2,500', weightUnit: 'kg' });
    expect(read).toEqual({ ok: false, error: `weightValue: ${HELP}` });
  });

  test('a decimal comma and Arabic-Indic digits are read', () => {
    expect(readTypedMeasures({ weightValue: '81,5', weightUnit: 'kg' })).toEqual({ ok: true, value: { weightValue: 81.5, weightUnit: 'kg' } });
    expect(readTypedMeasures({ heightValue: '١٧٦', heightUnit: 'cm' })).toEqual({ ok: true, value: { heightValue: 176, heightUnit: 'cm' } });
  });
});
