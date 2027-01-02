// apps/mobile/src/i18n/__tests__/typedNumbers.test.ts
//
// The phone's wrapper of the one strict reader of typed clinical numbers (`readTypedNumber`,
// packages/shared/src/visits/typedNumber.ts). What a German keyboard (`2,5`), an Arabic one
// (`٢٫٥`) and an English one (`2.5`) type is read as the same number; what can't be read for
// sure (`2,500`, `2.5.1`) gets main's help sentence, naming the field.
import { setActiveI18n, setLanguage, stripIsolates } from '@firstline/shared/i18n';
import { keepTyping, readTyped, strictMeasureEntry, strictText, typedNumberSentence } from '../typedNumbers';

afterEach(() => setActiveI18n(null));

const HELP = 'Weight: type a plain number, such as 2.5 or 2500, without thousands separators.';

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
    ['2,500', 'unclear', HELP],
    ['2.500', 'unclear', HELP],
    ['2.5.1', 'unclear', HELP],
    ['1 000', 'unclear', HELP],
    ['١2', 'unclear', HELP],
    ['1234567890123456', 'unclear', HELP],
    ['abc', 'not-a-number', 'Weight: enter a number.'],
    ['1e3', 'not-a-number', 'Weight: enter a number.'],
  ])('refuses %p (%s) with one sentence', (typed, reason, sentence) => {
    expect(readTyped('Weight', typed)).toEqual({ ok: false, reason, error: sentence });
  });

  it('the refusal is translated where a catalog is loaded', () => {
    setLanguage('de', {
      '{label}: type a plain number, such as 2.5 or 2500, without thousands separators.':
        '{label}: eine einfache Zahl eingeben, etwa 2.5 oder 2500, ohne Tausendertrennzeichen.',
    });
    const read = readTyped('Gewicht', '2,500');
    expect(read.ok).toBe(false);
    expect(stripIsolates(!read.ok ? read.error : '')).toBe('Gewicht: eine einfache Zahl eingeben, etwa 2.5 oder 2500, ohne Tausendertrennzeichen.');
  });

  it('typedNumberSentence names the field once, in English as main says it', () => {
    expect(typedNumberSentence('Pulse')).toBe('Pulse: type a plain number, such as 2.5 or 2500, without thousands separators.');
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
    expect(strictMeasureEntry({ unit: 'kg', value: '2,500' }, 'Weight')).toEqual({ ok: false, error: HELP });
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
