// apps/mobile/src/utils/__tests__/tabBarLayout.test.ts
import fs from 'fs';
import path from 'path';
import {
  coreSafeAreaBottom,
  CHART_BAR_CHROME,
  chartBottomBarHeight,
  bottomChromeInset,
  bottomTabBarHeight,
  minimizedSheetHeight,
  MINI_SHEET_BAR_HEIGHT,
  TAB_BAR_CHROME,
} from '../tabBarLayout';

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

describe('TAB_BAR_CHROME matches the tab bar NavigationBar draws', () => {
  // The bar is 6 pt above, 4 pt around 44 pt buttons. A change there must change this constant,
  // or every footer and list end sits partly under the bar again (it was 50 for a 58 pt bar).
  const source = fs.readFileSync(path.join(__dirname, '../../components/NavigationBar.tsx'), 'utf8');
  const block = (name: string) => {
    const m = source.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`));
    if (!m) throw new Error(`style ${name} not found in NavigationBar.tsx`);
    return m[1];
  };
  const num = (style: string, prop: string) => {
    const m = style.match(new RegExp(`${prop}: (\\d+)`));
    if (!m) throw new Error(`${prop} not found`);
    return Number(m[1]);
  };

  it('is paddingTop + 2 × paddingVertical + the button height', () => {
    const container = block('container');
    const bar = block('tabBar');
    const button = block('tabButton');
    expect(num(container, 'paddingTop') + 2 * num(bar, 'paddingVertical') + num(button, 'height')).toBe(TAB_BAR_CHROME);
  });
});

describe('CHART_BAR_CHROME matches the bar PatientChartBottomBar draws', () => {
  // The chart reserved 42 pt for a 44 pt bar.
  const source = fs.readFileSync(path.join(__dirname, '../../components/patient-chart/PatientChartBottomBar.tsx'), 'utf8');
  const block = (name: string) => source.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`))![1];
  const num = (style: string, prop: string) => Number(style.match(new RegExp(`${prop}: (\\d+)`))![1]);

  it('is paddingTop + 2 × paddingVertical + the button height', () => {
    expect(num(block('container'), 'paddingTop') + 2 * num(block('row'), 'paddingVertical') + num(block('button'), 'height')).toBe(
      CHART_BAR_CHROME,
    );
    expect(chartBottomBarHeight(0)).toBe(CHART_BAR_CHROME + 12);
  });
});

describe('bottomChromeInset', () => {
  it('is the tab bar while it shows', () => {
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: true })).toBe(92);
    expect(bottomChromeInset({ insetBottom: 24, tabBarVisible: true })).toBe(82); // Pixel, gesture nav
  });

  it('is only the safe area while a screen holds the bar hidden', () => {
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: false })).toBe(34);
    expect(bottomChromeInset({ insetBottom: 0, tabBarVisible: false })).toBe(0);
  });

  it('adds the minimized sheet pill, which sits where the bar is whether it shows or not', () => {
    const pill = TAB_BAR_CHROME + 34 + MINI_SHEET_BAR_HEIGHT;
    expect(minimizedSheetHeight(34)).toBe(pill);
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: true, sheetMinimized: true })).toBe(pill);
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: false, sheetMinimized: true })).toBe(pill);
  });

  it('on a tablet keeps only the inset, unless a pill is down', () => {
    expect(bottomChromeInset({ insetBottom: 20, tabBarVisible: true, isTablet: true })).toBe(20);
    expect(bottomChromeInset({ insetBottom: 20, tabBarVisible: true, isTablet: true, sheetMinimized: true })).toBe(
      minimizedSheetHeight(20),
    );
  });
});

describe('a screen inside React Native\'s own SafeAreaView', () => {
  it('on iPhone already ends the safe area above the edge: the chrome covers that much less', () => {
    const paddedBelow = coreSafeAreaBottom('ios', 34);
    expect(paddedBelow).toBe(34);
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: true, paddedBelow })).toBe(TAB_BAR_CHROME);
    // Bar hidden: nothing left to clear.
    expect(bottomChromeInset({ insetBottom: 34, tabBarVisible: false, paddedBelow })).toBe(0);
  });

  it('on Android (a plain View there) changes nothing', () => {
    const paddedBelow = coreSafeAreaBottom('android', 24);
    expect(paddedBelow).toBe(0);
    expect(bottomChromeInset({ insetBottom: 24, tabBarVisible: true, paddedBelow })).toBe(TAB_BAR_CHROME + 24);
  });
});
