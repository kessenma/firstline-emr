// apps/mobile/src/screens/user-profile/components/WhatsNewRow.tsx
// Profile's What's new row, just above the app's version (docs/features/versions-and-whats-new/
// whats-new-in-the-apps.md, W5). It opens Profile → What's new (WhatsNewScreen).

import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronRight, Sparkles } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { Text } from '../../../components/ui/Text';
import { Turned } from '../../../i18n/Turned';
import { borderRadius, spacing } from '../../../utils/theme';

export function WhatsNewRow({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      testID="profile-whats-new"
      style={[styles.row, { backgroundColor: colors.surface }]}
    >
      <View style={[styles.icon, { backgroundColor: colors.primary + '15' }]}>
        <Sparkles size={20} color={colors.primary} />
      </View>
      <View style={styles.text}>
        <Text role="bodyStrong">What's new</Text>
        <Text role="label" color="secondary">
          Changes in this version of the app
        </Text>
      </View>
      <Turned>
        <ChevronRight size={18} color={colors.textSecondary} />
      </Turned>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // The look of Profile's other rows (ProfileScreenView menuItem), as a section of one row.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    marginTop: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
  },
});
