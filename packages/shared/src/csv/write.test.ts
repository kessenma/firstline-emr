import { describe, expect, it } from 'bun:test';
import { parseCsv } from './parse';
import { csvCell, csvLine, toCsv } from './write';

describe('csvCell', () => {
  it('writes plain text as it is and nothing for nothing', () => {
    expect(csvCell('Testdrug One')).toBe('Testdrug One');
    expect(csvCell('')).toBe('');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('quotes a comma, a quote and a line break', () => {
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('two\r\nlines')).toBe('"two\r\nlines"');
  });

  it('never lets typed text be read as a formula: = + - @ first, or first after white space', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+testdrug')).toBe("'+testdrug");
    expect(csvCell('-testdrug')).toBe("'-testdrug");
    expect(csvCell('@testdrug')).toBe("'@testdrug");
    expect(csvCell('  =1+1')).toBe("'  =1+1");
    expect(csvCell('\t=1+1')).toBe("'\t=1+1");
    expect(csvCell('\r=1+1')).toBe('"\'\r=1+1"');
    // Quoted as well when it also holds a comma or a quote: the apostrophe stays first.
    expect(csvCell('=HYPERLINK("http://example.test","x")')).toBe('"\'=HYPERLINK(""http://example.test"",""x"")"');
    // The sign in the middle of a name is an ordinary character.
    expect(csvCell('Testdrug-One = made-up')).toBe('Testdrug-One = made-up');
  });

  it('writes a number as its digits; digits that arrive as text are text', () => {
    expect(csvCell(20)).toBe('20');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell('+5')).toBe("'+5");
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('toCsv', () => {
  it('ends every record with CRLF and separates cells with commas', () => {
    expect(csvLine(['a', 1, null, 'b, c'])).toBe('a,1,,"b, c"');
    expect(toCsv([['Drug', 'Number'], ['Testdrug One', 20]])).toBe('Drug,Number\r\nTestdrug One,20\r\n');
    expect(toCsv([])).toBe('');
  });

  it('is read back by the reader cell for cell, with the apostrophe of a guarded cell kept', () => {
    const records = [
      ['Drug', 'Unit', 'Note'],
      ['Testdrug, One', 'testboxes', 'made-up "note"\nsecond line'],
      ['=SUM(A1:A9)', '', '@made-up'],
    ];
    expect(parseCsv(toCsv(records))).toEqual([
      ['Drug', 'Unit', 'Note'],
      ['Testdrug, One', 'testboxes', 'made-up "note"\nsecond line'],
      ["'=SUM(A1:A9)", '', "'@made-up"],
    ]);
  });
});
