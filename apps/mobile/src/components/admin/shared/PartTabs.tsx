// apps/mobile/src/components/admin/shared/PartTabs.tsx
//
// The parts of a section as a row of tabs that wraps, so every part shows on a phone at once
// (admin-parity D13; the same row Notifications draws). Each tab says its name in words and
// tells screen readers which one is open.

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';

export interface PartTab<T extends string> {
  value: T;
  label: string;
}

export function PartTabs<T extends string>({
  parts,
  value,
  onChange,
}: {
  parts: readonly PartTab<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {parts.map(p => {
        const selected = p.value === value;
        return (
          <TouchableOpacity
            key={p.value}
            onPress={() => onChange(p.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[
              styles.tab,
              {
                backgroundColor: selected ? colors.primary : colors.surface,
                borderColor: selected ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[typeStyles.label, { color: selected ? colors.textInverse : colors.text }]}>{p.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginHorizontal: spacing.base,
    marginBottom: spacing.md,
  },
  tab: {
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
});
