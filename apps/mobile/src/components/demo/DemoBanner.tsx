// apps/mobile/src/components/demo/DemoBanner.tsx
//
// The line a demo server asks every client to show (docs/features/demo-mode-contract.md,
// section 6), with "Leave the demo". Mounted once, above every signed-in screen, by
// DemoFrame. It covers the top safe area itself; the screens below it get none.

import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { leaveDemo } from '../../services/DemoService';
import { spacing, typography } from '../../utils/theme';

// The banner is fixed chrome above scrolling content: large text wraps, but is capped so
// the banner can't take over a small screen.
const MAX_FONT_SCALE = 1.6;

interface DemoBannerProps {
  /** The server's wording (`demo.notice`), shown as is. */
  notice: string;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({ notice }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);

  const confirmLeave = () => {
    Alert.alert(
      'Leave the demo?',
      "You'll be signed out, your demo account is cleared, and the demo's data is removed from this phone.",
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Leave the demo',
          style: 'destructive',
          onPress: () => {
            setLeaving(true);
            void leaveDemo(logout).finally(() => setLeaving(false));
          },
        },
      ],
    );
  };

  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: insets.top + spacing.xs,
          paddingLeft: Math.max(insets.left, spacing.md),
          paddingRight: Math.max(insets.right, spacing.md),
          backgroundColor: colors.surfaceTertiary,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <Text
        style={[styles.notice, { color: colors.text }]}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        accessibilityRole="text"
      >
        {notice}
      </Text>
      <TouchableOpacity
        onPress={confirmLeave}
        disabled={leaving}
        accessibilityRole="button"
        accessibilityLabel="Leave the demo"
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      >
        <Text
          style={[styles.leave, { color: leaving ? colors.textSecondary : colors.text }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          Leave the demo
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notice: {
    flex: 1,
    fontSize: typography.fontSize.sm,
    lineHeight: 16,
  },
  leave: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    textDecorationLine: 'underline',
  },
});

export default DemoBanner;
