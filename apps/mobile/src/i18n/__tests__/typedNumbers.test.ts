// apps/mobile/src/i18n/__tests__/typedNumbers.test.ts
//
// The one strict reading of typed clinical numbers on the phone (plan D8). The rows of the
// brief's table: what a German keyboard (`2,5`), an Arabic one (`٢٫٥`) and an English one
// (`2.5`) type, and the forms that were read as another number before (`2,500` as 2.5,
// `2.5.1` as 2.51).
import { setActiveI18n, setLanguage, stripIsolates } from '@firstline/shared/i18n';
import { keepTyping, readTyped, refusalSentence, strictMeasureEntry, strictText } from '../typedNumbers';

afterEach(() => setActiveI18n(null));

describe('readTyped', () => {
  it.each([
    ['2,5', 2.5, '2.5'],
    ['٢٫٥', 2.5, '2.5'],
    ['2.5', 2.5, '2.5'],
    ['2', 2, '2'],
    ['', null, ''],
    ['  ', null, ''],
    ['37,5', 37.5, '37.5'],
    ['١٢٠', 120, '120'],
    ['0,125', 0.125, '0.125'],
  ])('reads %p as %p', (typed, value, text) => {
    expect(readTyped('Weight', typed)).toEqual({ ok: true, value, text });
  });

  it.each([
    ['2,500', 'ambiguous', 'Weight: 2,500 could mean 2.5 or 2500; type the number without a thousands mark.'],
    ['2.500', 'ambiguous', 'Weight: 2.500 could mean 2.5 or 2500; type the number without a thousands mark.'],
    ['2.5.1', 'not-a-number', 'Weight: enter a number.'],
    ['abc', 'not-a-number', 'Weight: enter a number.'],
    ['1e3', 'not-a-number', 'Weight: enter a number.'],
    ['1 000', 'grouping', 'Weight: type the number without a thousands mark.'],
    ['١2', 'mixed-digits', 'Weight: type the number in one kind of digits.'],
    ['1234567890123456', 'too-long', 'Weight: the number has too many digits.'],
  ])('refuses %p (%s) with one sentence', (typed, reason, sentence) => {
    expect(readTyped('Weight', typed)).toEqual({ ok: false, reason, error: sentence });
  });

  it('the refusal is translated where a catalog is loaded', () => {
    setLanguage('de', {
      '{label}: {typed} could mean {first} or {second}; type the number without a thousands mark.':
        '{label}: {typed} kann {first} oder {second} heißen; die Zahl ohne Tausendertrennzeichen eingeben.',
    });
    const read = readTyped('Gewicht', '2,500');
    expect(read.ok).toBe(false);
    expect(stripIsolates(!read.ok ? read.error : '')).toBe(
      'Gewicht: 2,500 kann 2.5 oder 2500 heißen; die Zahl ohne Tausendertrennzeichen eingeben.',
    );
  });

  it('refusalSentence names the field once', () => {
    expect(refusalSentence('Pulse', '1.500', { ok: false, reason: 'ambiguous', readings: [1.5, 1500] })).toBe(
      'Pulse: 1.500 could mean 1.5 or 1500; type the number without a thousands mark.',
    );
  });
});

describe('strictText', () => {
  it('gives the plain form the shared readers take', () => {
    expect(strictText('Dose', '2,5')).toEqual({ ok: true, text: '2.5' });
    expect(strictText('Dose', '2٫5')).toEqual({ ok: true, text: '2.5' });
    expect(strictText('Dose', '36.')).toEqual({ ok: true, text: '36' });
    expect(strictText('Dose', '')).toEqual({ ok: true, text: '' });
    expect(strictText('Dose', '1.500')).toMatchObject({ ok: false });
  });
});

describe('strictMeasureEntry', () => {
  it('reads the number, or feet and inches, and writes back the plain form', () => {
    expect(strictMeasureEntry({ unit: 'kg', value: '70,5' }, 'Weight')).toEqual({ ok: true, entry: { unit: 'kg', value: '70.5' } });
    expect(strictMeasureEntry({ unit: 'ft_in', feet: '5', inches: '٩٫٥' } as never, 'Height')).toMatchObject({ ok: true });
    expect(strictMeasureEntry({ unit: 'kg', value: '2,500' }, 'Weight')).toEqual({
      ok: false,
      error: 'Weight: 2,500 could mean 2.5 or 2500; type the number without a thousands mark.',
    });
  });
});

describe('keepTyping', () => {
  it.each([
    ['٣٧٫٥', '37٫5'],
    ['۳۷٫۵', '37٫5'],
    ['37,5', '37,5'],
    ['2.5.1', '2.5.1'],
    ['2,500', '2,500'],
    ['12a', '12a'],
  ])('keeps %p as %p: digits in Latin, every mark as typed', (typed, kept) => {
    expect(keepTyping(typed)).toBe(kept);
  });

  it('what it keeps reads as what was typed', () => {
    for (const typed of ['٢٫٥', '١٫٥٠٠', '2,5', '٣٧']) {
      expect(readTyped('x', keepTyping(typed))).toEqual(readTyped('x', typed));
    }
  });
});
