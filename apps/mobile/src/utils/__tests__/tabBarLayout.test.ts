// apps/mobile/src/utils/__tests__/tabBarLayout.test.ts
import { bottomTabBarHeight, TAB_BAR_CHROME } from '../tabBarLayout';

describe('bottomTabBarHeight', () => {
  it('adds the safe-area bottom to the bar (gesture bar phones)', () => {
    expect(bottomTabBarHeight(34)).toBe(TAB_BAR_CHROME + 34);
  });

  it('keeps at least 12 pt under the buttons (no inset, e.g. Android 3-button nav)', () => {
    expect(bottomTabBarHeight(0)).toBe(TAB_BAR_CHROME + 12);
  });

  it('leaves only the inset on a tablet, where the tabs are a side bar', () => {
    expect(bottomTabBarHeight(20, true)).toBe(20);
  });
});
