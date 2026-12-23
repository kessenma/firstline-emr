// apps/mobile/src/components/demo/DemoLeaveButton.tsx
//
// "Leave the demo" in Profile, shown on a demo only while the visitor has closed the demo
// banner, which is where it usually is. Same question and same leaving as the banner's.

import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useIsDemo } from '../../hooks/useOrgProfile';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { askToLeaveDemo, LEAVE_DEMO_TEXT } from './leaveDemoPrompt';
import { useDemoBannerClosed } from './useDemoBannerClosed';

export const DemoLeaveButton: React.FC = () => {
  const isDemo = useIsDemo();
  const { closed } = useDemoBannerClosed();
  const { logout } = useAuth();
  const colors = useThemeColors();
  const [leaving, setLeaving] = useState(false);
  if (!isDemo || !closed) return null;

  return (
    <TouchableOpacity
      onPress={() => askToLeaveDemo(logout, setLeaving)}
      disabled={leaving}
      accessibilityRole="button"
      accessibilityLabel={LEAVE_DEMO_TEXT.action}
      accessibilityState={{ busy: leaving }}
      style={[styles.button, { borderColor: colors.borderStrong }]}
      testID="demo-leave-button"
    >
      {leaving ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
      <Text style={[styles.label, { color: colors.text }]}>{LEAVE_DEMO_TEXT.action}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
  },
  label: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
});

export default DemoLeaveButton;
