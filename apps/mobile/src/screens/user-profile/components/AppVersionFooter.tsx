// apps/mobile/src/screens/user-profile/components/AppVersionFooter.tsx
// The last line of Profile: this app's version and build, "Firstline 1.0.141 (142)", so a person
// can read it out to whoever helps them without opening Settings
// (docs/features/versions-and-whats-new/plan.md, Phase 0).

import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAppVersion } from '../../../hooks/useAppVersion';
import { spacing, typography } from '../../../utils/theme';

export function AppVersionFooter() {
  const colors = useThemeColors();
  const { displayVersion } = useAppVersion();
  return (
    <Text testID="profile-app-version" style={[styles.text, { color: colors.textSecondary }]} selectable>
      Firstline {displayVersion}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
