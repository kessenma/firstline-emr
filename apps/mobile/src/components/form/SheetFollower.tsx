// apps/mobile/src/components/form/SheetFollower.tsx
// Room at the bottom of a bottom sheet's content that keeps what sits above it (a form's footer,
// a chat's composer) on the screen at every snap point. The sheet library lays the content out
// for the sheet's highest position and slides it down for the lower ones, so at 90 % the last
// tenth of the content is below the screen. This view is as tall as that part, on the UI thread,
// so the footer rides with the sheet while it moves (utils/formLayout.ts sheetHiddenBelow).
import React from 'react';
import { useBottomSheet } from '@gorhom/bottom-sheet';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { sheetHiddenBelow } from '../../utils/formLayout';

export const SheetFollower: React.FC<{ color?: string }> = ({ color }) => {
  const sheet = useSheetPosition();
  const style = useAnimatedStyle(() => ({
    height: sheet ? sheetHiddenBelow(sheet.animatedPosition.value) : 0,
  }));
  return <Animated.View style={[color ? { backgroundColor: color } : null, style]} />;
};

/** The sheet's position, or null outside a gorhom sheet (the hook throws there). */
function useSheetPosition(): { animatedPosition: { value: number } } | null {
  try {
    return useBottomSheet();
  } catch {
    return null;
  }
}
