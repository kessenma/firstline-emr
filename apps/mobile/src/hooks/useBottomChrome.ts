// apps/mobile/src/hooks/useBottomChrome.ts
// How much of the bottom of the current screen the app's chrome covers (utils/tabBarLayout.ts):
// the floating tab bar while it shows, the safe area while a screen holds it hidden, and a
// minimized sheet's pill. One source for lists' bottom padding, floating buttons and form footers.
import { useSyncExternalStore } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import { useDeviceType } from './useDeviceType';
import { bottomChromeInset } from '../utils/tabBarLayout';
import { minimizedSheets } from '../utils/minimizedSheets';

/** True while some bottom sheet is folded down to its pill above the tab bar. */
export function useSheetMinimized(): boolean {
  return useSyncExternalStore(
    minimizedSheets.subscribe,
    minimizedSheets.any,
    minimizedSheets.any,
  );
}

export function useBottomChromeInset(): number {
  const insets = useSafeAreaInsets();
  const { isTabBarVisible } = useTabBarVisibility();
  const { isTablet } = useDeviceType();
  const sheetMinimized = useSheetMinimized();
  return bottomChromeInset({
    insetBottom: insets.bottom,
    tabBarVisible: isTabBarVisible,
    isTablet,
    sheetMinimized,
  });
}
