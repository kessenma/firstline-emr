// apps/mobile/src/i18n/__tests__/typedDigits.test.ts
//
// Digits from an Arabic or Persian number pad. Seen on an iOS simulator with the Arabic
// keyboard: the vitals fields dropped every digit, so nothing could be typed.
import { cleanDecimalTyping } from '../../components/patient-chart/visits/visitsLogic';
import { cleanMeasureTyping } from '../../components/units/MeasureEntryField';
import { latinTyping } from '../typedDigits';
import { numberTyping } from '../../utils/numberTyping';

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

// The vitals and measure fields type through main's numberTyping (utils/numberTyping.ts, tested
// in utils/__tests__/typedNumbers.test.ts): Arabic and Persian digits come out as 0-9, so an
// Arabic number pad can type into them.
describe.each([
  ['a vitals number field', cleanDecimalTyping],
  ['a height, weight or temperature field', cleanMeasureTyping],
])('%s', (_name, clean) => {
  it.each(['٣٧٫٥', '۳۷٫۵', '١٢٠', '37,5', '37.5', '١٫٥', '1,5', '2.5.1', '١٢a'])('types %s as numberTyping does', (typed) => {
    expect(clean(typed)).toBe(numberTyping(typed));
  });

  it('an Arabic number pad types Latin digits', () => {
    expect(clean('١٢٠')).toBe('120');
    expect(clean('۳۷')).toBe('37');
  });
});
