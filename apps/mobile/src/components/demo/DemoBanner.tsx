// apps/mobile/src/components/demo/DemoBanner.tsx
//
// The line a demo server asks every client to show (docs/features/demo-mode-contract.md,
// section 6), with "Leave the demo" and a close button. Mounted once, above every signed-in
// screen, by DemoFrame. It covers the top safe area itself; the screens below it get none.
//
// Closed, it stays closed for that visitor on this phone (services/demoBannerClosed.ts);
// Profile then offers "Leave the demo" and still shows the demo account box, and the screens'
// headers show a small "Demo" mark (DemoHeaderMark) that brings the banner back.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { DEMO_BANNER_CLOSE_LABEL } from '@firstline/shared/demo';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography } from '../../utils/theme';
import { askToLeaveDemo, LEAVE_DEMO_TEXT } from './leaveDemoPrompt';
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';

// The banner is fixed chrome above scrolling content: large text wraps, but is capped like
// all chrome so the banner can't take over a small screen.
const MAX_FONT_SCALE = CHROME_MAX_FONT_SCALE;

interface DemoBannerProps {
  /** The server's wording (`demo.notice`), shown as is. */
  notice: string;
  /** The close button. Without it the banner has none. */
  onClose?: () => void;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({ notice, onClose }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);

  const confirmLeave = () => askToLeaveDemo(logout, setLeaving);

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
        accessibilityLabel={LEAVE_DEMO_TEXT.action}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      >
        <Text
          style={[styles.leave, { color: leaving ? colors.textSecondary : colors.text }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {LEAVE_DEMO_TEXT.action}
        </Text>
      </TouchableOpacity>
      {onClose ? (
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={DEMO_BANNER_CLOSE_LABEL}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 12 }}
          style={styles.close}
          testID="demo-banner-close"
        >
          <X size={18} color={colors.text} />
        </TouchableOpacity>
      ) : null}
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
  close: {
    marginLeft: -spacing.xs,
    padding: 2,
  },
  leave: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    textDecorationLine: 'underline',
  },
});

export default DemoBanner;
