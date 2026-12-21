// apps/mobile/src/utils/tabBarLayout.ts
// Space the phone's bottom chrome takes. The tab bar (components/NavigationBar.tsx) floats over
// the screens (position absolute), so a screen's last rows, its floating buttons and any fixed
// footer must leave room for it: 6 pt above the buttons, 4 pt around them, 44 pt buttons, then
// the safe-area bottom (at least 12 pt). A bottom sheet folded down to its pill (the Data
// Preferences sheet until Continue) sits on top of the bar and covers another 56 pt.

/** The tab bar without its bottom padding: paddingTop 6 + paddingVertical 4 × 2 + 44 pt buttons. */
export const TAB_BAR_CHROME = 58;

/** The strip a minimized bottom sheet shows above the tab bar (BottomSheet's pill). */
export const MINI_SHEET_BAR_HEIGHT = 56;

/**
 * Height of the bottom tab bar for a safe-area bottom inset. On a tablet the tabs are a side
 * bar, so only the inset is left at the bottom.
 */
export function bottomTabBarHeight(insetBottom: number, isTablet = false): number {
  const bottom = Math.max(insetBottom, 12);
  return isTablet ? bottom : TAB_BAR_CHROME + bottom;
}

/** The patient chart's bottom bar without its bottom padding: paddingTop 4 + 2 × 2 + 36 pt buttons. */
export const CHART_BAR_CHROME = 44;

/**
 * Height of the patient chart's own bottom bar (PatientChartBottomBar), which floats over the
 * chart like the tab bar does; the chart holds the tab bar hidden.
 */
export function chartBottomBarHeight(insetBottom: number): number {
  return CHART_BAR_CHROME + Math.max(insetBottom, 12);
}

/** Where BottomSheet puts its minimized pill's top edge, from the bottom of the screen. */
export function minimizedSheetHeight(insetBottom: number): number {
  return TAB_BAR_CHROME + Math.max(insetBottom, 12) + MINI_SHEET_BAR_HEIGHT;
}

/**
 * How much of the bottom of a screen its chrome covers: the tab bar while it shows (only the
 * safe area while a screen holds it hidden), and a minimized sheet's pill, which BottomSheet
 * always places above where the bar is, whether the bar shows or not.
 */
export function bottomChromeInset(input: {
  insetBottom: number;
  tabBarVisible: boolean;
  isTablet?: boolean;
  sheetMinimized?: boolean;
  /**
   * Room the screen's own wrapper already leaves at the bottom. React Native's own SafeAreaView
   * pads by the safe-area bottom on iPhone (a plain View on Android): a screen inside it ends
   * that far above the screen's edge, so the chrome covers that much less of it.
   */
  paddedBelow?: number;
}): number {
  const { insetBottom, tabBarVisible, isTablet = false, sheetMinimized = false, paddedBelow = 0 } = input;
  const bar = tabBarVisible ? bottomTabBarHeight(insetBottom, isTablet) : Math.max(insetBottom, 0);
  const covered = sheetMinimized ? Math.max(bar, minimizedSheetHeight(insetBottom)) : bar;
  return Math.max(0, covered - Math.max(0, paddedBelow));
}

/** What React Native's own SafeAreaView leaves at the bottom: the inset on iPhone, 0 on Android. */
export function coreSafeAreaBottom(os: string, insetBottom: number): number {
  return os === 'ios' ? Math.max(0, insetBottom) : 0;
}
