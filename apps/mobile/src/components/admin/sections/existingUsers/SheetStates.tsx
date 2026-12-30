// apps/mobile/src/components/admin/sections/existingUsers/SheetStates.tsx
// The small loading / error / empty lines used inside the person sheet's parts (the section's
// full-screen states are too big for a part of a sheet).
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';

export function SheetLoading({ label, testID }: { label: string; testID?: string }) {
  const colors = useThemeColors();
  return (
    <View style={styles.row} testID={testID}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[typeStyles.label, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function SheetError({
  message,
  onRetry,
  testID,
}: {
  message: string;
  onRetry?: () => void;
  testID?: string;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.block} testID={testID}>
      <Text style={[typeStyles.label, { color: colors.error }]} accessibilityRole="alert">
        {message}
      </Text>
      {onRetry && (
        <Button variant="outline" size="sm" onPress={onRetry}>
          Try again
        </Button>
      )}
    </View>
  );
}

export function SheetEmpty({ message, testID }: { message: string; testID?: string }) {
  const colors = useThemeColors();
  return (
    <Text style={[typeStyles.label, styles.empty, { color: colors.textSecondary }]} testID={testID}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  block: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    alignItems: 'flex-start',
  },
  empty: {
    paddingVertical: spacing.md,
  },
});
