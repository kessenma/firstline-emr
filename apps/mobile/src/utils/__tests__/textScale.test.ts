import {
  CHROME_MAX_FONT_SCALE,
  STACK_FONT_SCALE,
  longestWord,
  nameLines,
  stacksAtFontScale,
  wordFitFontScale,
} from '../textScale';

describe('CHROME_MAX_FONT_SCALE (plan Q10)', () => {
  it("stops fixed chrome at iOS's largest standard size", () => {
    expect(CHROME_MAX_FONT_SCALE).toBe(1.35);
    expect(CHROME_MAX_FONT_SCALE).toBeLessThan(STACK_FONT_SCALE);
  });
});

describe('nameLines (plan Q11)', () => {
  it('one line at the default size or smaller', () => {
    expect(nameLines(1)).toBe(1);
    expect(nameLines(0.82)).toBe(1);
  });

  it('no limit once the text is bigger', () => {
    expect(nameLines(1.12)).toBeUndefined();
    expect(nameLines(3.571)).toBeUndefined();
  });
});

describe('stacksAtFontScale', () => {
  it('keeps rows side by side up to the largest standard size', () => {
    expect(stacksAtFontScale(1)).toBe(false);
    expect(stacksAtFontScale(1.353)).toBe(false); // Extra Extra Extra Large
  });

  it('stacks from the first accessibility size on', () => {
    expect(stacksAtFontScale(STACK_FONT_SCALE)).toBe(true);
    expect(stacksAtFontScale(1.786)).toBe(true); // Accessibility Medium
    expect(stacksAtFontScale(3.571)).toBe(true); // Accessibility XXXL
  });
});

describe('longestWord', () => {
  it('picks the longest word', () => {
    expect(longestWord('Patient Dashboard')).toBe('Dashboard');
    expect(longestWord('  ')).toBe('');
  });
});

describe('wordFitFontScale (Q69)', () => {
  // iPhone SE: 375 pt wide. Info tab: 12 pt padding plus 4 pt on each side.
  const SE_INFO_WIDTH = 375 - 2 * (12 + 4);

  it('"Demographics" at 18 pt on an SE fits at about 2.3x, so it never breaks mid-word', () => {
    const scale = wordFitFontScale('Demographics', 18, SE_INFO_WIDTH);
    expect(scale).toBeGreaterThan(2);
    expect(scale).toBeLessThan(2.5);
    // At that scale the word is narrower than the line.
    expect('Demographics'.length * 18 * scale * 0.6).toBeLessThan(SE_INFO_WIDTH);
  });

  it('the patient list title next to its three buttons gets a small cap on an SE', () => {
    const width = 375 - 2 * 16 - (3 * 40 + 3 * 8);
    const scale = wordFitFontScale('Patient Dashboard', 28, width, CHROME_MAX_FONT_SCALE);
    expect(scale).toBeGreaterThanOrEqual(1);
    expect(scale).toBeLessThan(1.5);
  });

  it('a wide screen keeps the chrome cap', () => {
    expect(wordFitFontScale('Patients', 12, 1000, CHROME_MAX_FONT_SCALE)).toBe(CHROME_MAX_FONT_SCALE);
  });

  it('never goes below 1, whatever the width', () => {
    expect(wordFitFontScale('Supercalifragilistic', 40, 100)).toBe(1);
    expect(wordFitFontScale('', 18, 300, 2)).toBe(1);
    expect(wordFitFontScale('Word', 18, 0)).toBe(1);
  });
});
