import { sheetHidesTabBar } from '../sheetTabBar';

describe('sheetHidesTabBar', () => {
  test('every sheet: hidden only at full-screen', () => {
    expect([-1, 0, 1, 2, 3].map((i) => sheetHidesTabBar(i, false))).toEqual([false, false, false, true, false]);
  });

  test('a form sheet that asks: hidden whenever open and not minimized, keyboard included', () => {
    expect([-1, 0, 1, 2, 3].map((i) => sheetHidesTabBar(i, true))).toEqual([false, false, true, true, true]);
  });
});
