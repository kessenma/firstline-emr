// apps/mobile/src/utils/__tests__/myCasesIos.test.ts
// Fixes from the iOS simulator pass of My cases: the Day view's hour column fits its labels.
import { hourColumnWidth } from '../myCases/dayTimes';

describe('hourColumnWidth', () => {
  it('fits a 12-hour label with AM/PM, wider than the old fixed 52', () => {
    const w = hourColumnWidth(['8:00\u202fAM', '10:00\u202fAM', '12:00\u202fPM'], 12);
    // 8 characters of a 12 pt monospace face at 0.6 em is 57.6 pt of text.
    expect(w).toBeGreaterThan(52);
    expect(w).toBeGreaterThanOrEqual(Math.ceil(8 * 12 * 0.6));
  });

  it('keeps 24-hour labels narrow', () => {
    expect(hourColumnWidth(['08:00', '09:00', '16:00'], 12)).toBeLessThanOrEqual(52);
  });

  it('never goes under the minimum, also with no labels', () => {
    expect(hourColumnWidth([], 12)).toBe(44);
    expect(hourColumnWidth(['', ''], 12, 40)).toBe(40);
  });

  it('grows with larger text', () => {
    const base = hourColumnWidth(['10:00\u202fAM'], 12);
    expect(hourColumnWidth(['10:00\u202fAM'], 12 * 1.35)).toBeGreaterThan(base);
  });
});
