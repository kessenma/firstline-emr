import { holdTabBar, releaseTabBar, tabBarVisible, type TabBarHolds } from '../tabBarHolds';

describe('tab bar holds', () => {
  test('visible with no holds, hidden while any is held', () => {
    let holds: TabBarHolds = [];
    expect(tabBarVisible(holds)).toBe(true);
    holds = holdTabBar(holds, 'chart');
    expect(tabBarVisible(holds)).toBe(false);
    holds = releaseTabBar(holds, 'chart');
    expect(tabBarVisible(holds)).toBe(true);
  });

  test('a sheet closing on the patient chart leaves the tab bar hidden', () => {
    // The chart hides the tab bar while focused; the Add vitals sheet hides it while open and
    // releases its own hold when it closes. The chart's hold must survive that.
    let holds: TabBarHolds = holdTabBar([], 'chart');
    holds = holdTabBar(holds, 'sheet:vitals');
    holds = releaseTabBar(holds, 'sheet:vitals');
    expect(tabBarVisible(holds)).toBe(false);
    holds = releaseTabBar(holds, 'chart');
    expect(tabBarVisible(holds)).toBe(true);
  });

  test('holding twice needs one release (sheets re-hide on every snap change)', () => {
    let holds: TabBarHolds = holdTabBar([], 'sheet:a');
    const again = holdTabBar(holds, 'sheet:a');
    expect(again).toBe(holds);
    holds = releaseTabBar(again, 'sheet:a');
    expect(tabBarVisible(holds)).toBe(true);
  });

  test('releasing a key that holds nothing changes nothing', () => {
    const holds: TabBarHolds = holdTabBar([], 'chart');
    expect(releaseTabBar(holds, 'sheet:b')).toBe(holds);
    expect(tabBarVisible(releaseTabBar(holds, 'sheet:b'))).toBe(false);
  });

  test('two sheets: hidden until both let go', () => {
    let holds: TabBarHolds = holdTabBar(holdTabBar([], 'sheet:a'), 'sheet:b');
    holds = releaseTabBar(holds, 'sheet:a');
    expect(tabBarVisible(holds)).toBe(false);
    holds = releaseTabBar(holds, 'sheet:b');
    expect(tabBarVisible(holds)).toBe(true);
  });
});
