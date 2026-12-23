// apps/mobile/src/components/ui/__tests__/tabScrollTarget.test.ts
// The rule that keeps the chosen tab in sight when a strip is wider than the screen (German
// tab names are longer than the English ones).
import { tabScrollTarget } from '../Tabs';

describe('tabScrollTarget', () => {
  const strip = 402;

  it('stays put when the tabs fit the strip', () => {
    expect(tabScrollTarget({ x: 300, width: 90 }, 0, strip, 390)).toBeNull();
    expect(tabScrollTarget({ x: 300, width: 90 }, 0, strip, strip)).toBeNull();
  });

  it('stays put when the chosen tab is whole in sight', () => {
    expect(tabScrollTarget({ x: 100, width: 80 }, 0, strip, 520)).toBeNull();
  });

  it('scrolls just far enough to show a tab cut off at the far edge', () => {
    // The last of five tabs: 370 to 520 in a strip of 402.
    expect(tabScrollTarget({ x: 370, width: 150 }, 0, strip, 520)).toBe(118);
  });

  it('scrolls back to a tab left behind the near edge', () => {
    expect(tabScrollTarget({ x: 0, width: 110 }, 118, strip, 520)).toBe(0);
    expect(tabScrollTarget({ x: 60, width: 110 }, 118, strip, 520)).toBe(60);
  });

  it('does nothing before the strip and the tab are measured', () => {
    expect(tabScrollTarget(undefined, 0, strip, 520)).toBeNull();
    expect(tabScrollTarget({ x: 370, width: 150 }, 0, 0, 520)).toBeNull();
  });
});
