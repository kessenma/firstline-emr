// apps/mobile/src/hooks/useBottomChrome.ts
// How much of the bottom of the current screen the app's chrome covers (utils/tabBarLayout.ts):
// the floating tab bar while it shows, the safe area while a screen holds it hidden, and a
// minimized sheet's pill. One source for lists' bottom padding, floating buttons and form footers.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import { useDeviceType } from './useDeviceType';
import { bottomChromeInset, coreSafeAreaBottom } from '../utils/tabBarLayout';
import { minimizedSheets } from '../utils/minimizedSheets';

/** True while some bottom sheet is folded down to its pill above the tab bar. */
export function useSheetMinimized(): boolean {
  return useSyncExternalStore(
    minimizedSheets.subscribe,
    minimizedSheets.any,
    minimizedSheets.any,
  );
}

/**
 * `insideSafeAreaView`: the screen is wrapped in React Native's own SafeAreaView, which already
 * leaves the safe-area bottom on iPhone.
 */
export function useBottomChromeInset(options: { insideSafeAreaView?: boolean } = {}): number {
  const insets = useSafeAreaInsets();
  const { isTabBarVisible } = useTabBarVisibility();
  const { isTablet } = useDeviceType();
  const sheetMinimized = useSheetMinimized();
  return bottomChromeInset({
    insetBottom: insets.bottom,
    tabBarVisible: isTabBarVisible,
    isTablet,
    sheetMinimized,
    paddedBelow: options.insideSafeAreaView ? coreSafeAreaBottom(Platform.OS, insets.bottom) : 0,
  });
}
