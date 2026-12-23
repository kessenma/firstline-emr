// apps/mobile/src/components/demo/DemoHeaderMark.tsx
//
// A small "Demo" pill for a screen's header, shown on a demo only while the visitor has closed
// the demo banner (useDemoBannerClosed), so the screen still says it is a demo. Everywhere else
// (another server, or the banner still open) it renders nothing, and the header looks as before.
// Tapping it shows the banner again.
//
// Quiet on purpose: the banner's grey and the secondary text colour, light and dark; one short
// word, capped for large text like the rest of the fixed header chrome.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { FlaskConical } from 'lucide-react-native';
import { DEMO_MARK_TEXT } from '@firstline/shared/demo';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useIsDemo } from '../../hooks/useOrgProfile';
import { spacing, typography } from '../../utils/theme';
import { useDemoBannerClosed } from './useDemoBannerClosed';

/** Large text grows the word a little, never enough to crowd the header's title. */
const MAX_FONT_SCALE = 1.3;

interface DemoHeaderMarkProps {
  style?: StyleProp<ViewStyle>;
}

/** The pill's colours (exported for the contrast test). */
export function demoMarkColors(colors: ReturnType<typeof useThemeColors>): {
  background: string;
  text: string;
} {
  return { background: colors.surfaceTertiary, text: colors.textSecondary };
}

export const DemoHeaderMark: React.FC<DemoHeaderMarkProps> = ({ style }) => {
  const isDemo = useIsDemo();
  const { closed, reopen } = useDemoBannerClosed();
  const colors = useThemeColors();
  if (!isDemo || !closed) return null;

  const look = demoMarkColors(colors);
  return (
    <TouchableOpacity
      onPress={reopen}
      accessibilityRole="button"
      accessibilityLabel={DEMO_MARK_TEXT.label}
      accessibilityHint={DEMO_MARK_TEXT.hint}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={[styles.pill, { backgroundColor: look.background }, style]}
      testID="demo-header-mark"
    >
      <FlaskConical size={12} color={look.text} />
      <Text
        style={[styles.word, { color: look.text }]}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        numberOfLines={1}
      >
        {DEMO_MARK_TEXT.word}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 999,
  },
  word: {
    fontSize: typography.fontSize.xs,
    lineHeight: 16,
    fontWeight: typography.fontWeight.semibold,
  },
});

export default DemoHeaderMark;
