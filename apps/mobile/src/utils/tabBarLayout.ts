// apps/mobile/src/utils/tabBarLayout.ts
// Space the phone's bottom tab bar takes. The bar (components/NavigationBar.tsx) floats over the
// screens (position absolute), so a screen's last rows and any fixed footer must leave room for
// it: 6 pt above the buttons + 44 pt buttons, then the safe-area bottom (at least 12 pt).

/** The tab bar without its bottom padding (matches BottomSheet's TAB_BAR_CHROME). */
export const TAB_BAR_CHROME = 50;

/**
 * Height of the bottom tab bar for a safe-area bottom inset. On a tablet the tabs are a side
 * bar, so only the inset is left at the bottom.
 */
export function bottomTabBarHeight(insetBottom: number, isTablet = false): number {
  const bottom = Math.max(insetBottom, 12);
  return isTablet ? bottom : TAB_BAR_CHROME + bottom;
}
