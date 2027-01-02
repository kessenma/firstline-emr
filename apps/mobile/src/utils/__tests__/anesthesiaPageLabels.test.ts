// The names in the left column of the phone's sideways page (utils/anesthesia/pageLabels.ts):
// a name is never cut, and is not broken inside a word while its row can grow instead.
// Made-up and common drug names only; nothing here is a dose.
import { LABEL_ROW_PAD, breaksInsideAWord, cutShort, labelNeedsRoom, labelParts, labelRowHeight } from '../anesthesia/pageLabels';

describe('a row name and its unit', () => {
  it('a name that ends in its unit is two parts; any other name is one', () => {
    expect(labelParts('Propofol (mg)')).toEqual({ name: 'Propofol', unit: '(mg)' });
    expect(labelParts('Blood loss (ml)')).toEqual({ name: 'Blood loss', unit: '(ml)' });
    expect(labelParts('Test drug A drip')).toEqual({ name: 'Test drug A drip', unit: null });
    expect(labelParts('(ml)')).toEqual({ name: '(ml)', unit: null });
  });
});

describe('how the phone laid a name out', () => {
  it('a line that ends inside a word: the name was broken (the look: "Propofo" over "l")', () => {
    expect(breaksInsideAWord('Propofol', ['Propofo', 'l'])).toBe(true);
    expect(breaksInsideAWord('Test drug A', ['Test dr', 'ug A'])).toBe(true);
    expect(labelNeedsRoom('Propofol', ['Propofo', 'l'])).toBe(true);
  });

  it('a line that ends between words is no break, with or without the space the phone keeps', () => {
    expect(breaksInsideAWord('Test drug A', ['Test drug ', 'A'])).toBe(false);
    expect(breaksInsideAWord('Test drug A', ['Test drug', 'A'])).toBe(false);
    expect(breaksInsideAWord('Test drug A', ['Test ', 'drug ', 'A'])).toBe(false);
    expect(breaksInsideAWord('Propofol', ['Propofol'])).toBe(false);
    expect(labelNeedsRoom('Test drug A', ['Test drug ', 'A'])).toBe(false);
  });

  it('a line may end after a hyphen or a slash', () => {
    expect(breaksInsideAWord('Made-upcaine', ['Made-', 'upcaine'])).toBe(false);
    expect(breaksInsideAWord('Made/upcaine', ['Made/', 'upcaine'])).toBe(false);
    expect(breaksInsideAWord('Made-upcaine', ['Made-upc', 'aine'])).toBe(true);
  });

  it('lines that stop before the name does: the name was cut short', () => {
    expect(cutShort('Made-up drug with a long name', ['Made-up drug ', 'with a'])).toBe(true);
    expect(cutShort('Made-up drug with a long name', ['Made-up drug ', 'with a long name'])).toBe(false);
    expect(labelNeedsRoom('Made-up drug with a long name', ['Made-up drug ', 'with a'])).toBe(true);
  });

  it('no answer, or an answer for another text, concludes nothing', () => {
    expect(labelNeedsRoom('Propofol', [])).toBe(false);
    expect(labelNeedsRoom('Propofol', ['Ketami', 'ne'])).toBe(false);
    expect(breaksInsideAWord('Propofol', ['', ''])).toBe(false);
  });
});

describe('how tall a row is', () => {
  it('is what it always was until a name that was given room is measured, and never shorter', () => {
    expect(labelRowHeight(43, undefined)).toBe(43);
    expect(labelRowHeight(43, null)).toBe(43);
    expect(labelRowHeight(43, 0)).toBe(43);
    expect(labelRowHeight(43, 20)).toBe(43);
  });

  it('grows to hold the measured name, with room above and below', () => {
    expect(labelRowHeight(43, 54)).toBe(54 + LABEL_ROW_PAD);
    expect(labelRowHeight(43, 53.2)).toBe(54 + LABEL_ROW_PAD);
  });
});
