import { describe, expect, test } from 'bun:test';
import { isUnclearNumber, latinDigits, plainNumberHelp, readTypedNumber } from './typedNumber';

const value = (text: string) => {
  const read = readTypedNumber(text);
  return read.ok ? read.value : read.unclear ? 'unclear' : 'not a number';
};

describe('readTypedNumber', () => {
  test('English numbers read as typed', () => {
    for (const [typed, n] of [['2.5', 2.5], ['2', 2], ['36.5', 36.5], ['120', 120], ['2500', 2500], ['0.125', 0.125], ['.5', 0.5], ['5.', 5], ['-3', -3], ['+4', 4], [' 98 ', 98], ['1000.5', 1000.5], ['36.55', 36.55], ['12.3456', 12.3456]] as const) {
      expect(value(typed)).toBe(n);
    }
  });

  test('a decimal comma reads when it cannot be a thousands mark', () => {
    expect(value('2,5')).toBe(2.5);
    expect(value('36,8')).toBe(36.8);
    expect(value('0,5')).toBe(0.5);
    expect(value('0,500')).toBe(0.5);
    expect(value('1234,567')).toBe(1234.567);
  });

  test('Arabic-Indic and Persian digits read, with the Arabic decimal mark', () => {
    expect(value('٢٫٥')).toBe(2.5);
    expect(value('٣٦,٨')).toBe(36.8);
    expect(value('۱۲۰')).toBe(120);
    expect(value('٢٫٥٠٠')).toBe(2.5);
    expect(value('\u200f٧٢\u200f')).toBe(72);
  });

  test('a number that could be read two ways is refused as unclear', () => {
    for (const typed of ['2,500', '2.500', '1.250', '12,500', '120.000', '36.500', '٢,٥٠٠', '-1.500']) {
      expect([typed, value(typed)]).toEqual([typed, 'unclear']);
    }
  });

  test('grouped numbers, two marks and mixed digits are refused as unclear', () => {
    for (const typed of ['1 000', '1,234.5', '1.234,5', '1,000,000', "1'000", '1٬000', '2.5.1', '2,,5', '1٢', '12345678901234567']) {
      expect([typed, value(typed)]).toEqual([typed, 'unclear']);
    }
  });

  test('text that is not a number is told apart from an unclear number', () => {
    for (const typed of ['tall', '<0.5', '3 mg', '1e3', '.', '--5', 'Infinity']) {
      expect([typed, value(typed)]).toEqual([typed, 'not a number']);
    }
    expect(isUnclearNumber(readTypedNumber('2,500'))).toBe(true);
    expect(isUnclearNumber(readTypedNumber('tall'))).toBe(false);
  });

  test('empty is null', () => {
    expect(readTypedNumber('  ')).toEqual({ ok: true, value: null });
    expect(readTypedNumber(null)).toEqual({ ok: true, value: null });
  });
});

describe('latinDigits and the sentence', () => {
  test('digits of other scripts are written as 0-9', () => {
    expect(latinDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹ abc')).toBe('0123456789 0123456789 abc');
  });

  test('the sentence says what to type', () => {
    expect(plainNumberHelp('Weight')).toBe('Weight: type a plain number, such as 2.5 or 2500, without thousands separators.');
    expect(plainNumberHelp('')).toBe('Type a plain number, such as 2.5 or 2500, without thousands separators.');
  });
});
