// apps/mobile/src/components/demo/windowInsets.ts
//
// The safe area of the whole window, for things drawn outside the demo frame.
//
// On a demo server the signed-in screens sit under the demo banner inside their own
// SafeAreaProvider (DemoFrame), which reports no top inset: the banner already covers the
// status bar. A bottom sheet is different. It is written inside those screens but drawn by
// the BottomSheetModalProvider above the frame, over the whole window, so it needs the
// window's own top inset or its header ends up under the clock.
//
// DemoFrame provides the value; on every other server there is no provider and the hook
// returns the usual insets, unchanged.

import { createContext, useContext } from 'react';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

/** Set by DemoFrame only. Null everywhere else. */
export const WindowInsetsContext = createContext<EdgeInsets | null>(null);

/** Safe-area insets of the whole window, also from inside the demo frame. */
export function useWindowInsets(): EdgeInsets {
  const nearest = useSafeAreaInsets();
  const window = useContext(WindowInsetsContext);
  return window ?? nearest;
}
