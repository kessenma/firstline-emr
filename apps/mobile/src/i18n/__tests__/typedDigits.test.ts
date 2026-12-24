// apps/mobile/src/i18n/__tests__/typedDigits.test.ts
//
// Digits from an Arabic or Persian number pad. Seen on an iOS simulator with the Arabic
// keyboard: the vitals fields dropped every digit, so nothing could be typed.
import { cleanDecimalTyping } from '../../components/patient-chart/visits/visitsLogic';
import { cleanMeasureTyping } from '../../components/units/MeasureEntryField';
import { latinTyping } from '../typedDigits';

describe('latinTyping', () => {
  it.each([
    ['٣٧٫٥', '37.5'],
    ['۳۷٫۵', '37.5'],
    ['٠١٢٣٤٥٦٧٨٩', '0123456789'],
    ['۰۱۲۳۴۵۶۷۸۹', '0123456789'],
    ['37.5', '37.5'],
    ['37,5', '37,5'],
    ['', ''],
    ['abc', 'abc'],
  ])('%s becomes %s', (typed, latin) => {
    expect(latinTyping(typed)).toBe(latin);
  });
});

describe.each([
  ['a vitals number field', cleanDecimalTyping],
  ['a height, weight or temperature field', cleanMeasureTyping],
])('%s', (_name, clean) => {
  it.each([
    ['٣٧٫٥', '37٫5'],
    ['۳۷٫۵', '37٫5'],
    ['١٢٠', '120'],
    ['37,5', '37,5'],
    ['37.5', '37.5'],
    ['١٫٥', '1٫5'],
    ['1,5', '1,5'],
  ])('typed %s shows %s (digits in Latin, the mark as typed: read strictly on save)', (typed, shown) => {
    expect(clean(typed)).toBe(shown);
  });

  // Until Phase 5 these fields dropped letters and a second point while typing, so `2.5.1`
  // showed and was saved as 2.51. Now nothing is dropped; the strict reader refuses it on save.
  it('keeps what is typed, so the reader can refuse it', () => {
    expect(clean('١٢a')).toBe('12a');
    expect(clean('١٫٥٫٢')).toBe('1٫5٫2');
    expect(clean('2.5.1')).toBe('2.5.1');
  });

  it('eight characters at most', () => {
    expect(clean('١٢٣٤٥٦٧٨٩٫١')).toBe(clean('123456789.1'));
    expect(clean('123456789.1')).toHaveLength(8);
  });
});
