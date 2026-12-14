// apps/mobile/src/components/units/UnitToggle.tsx
// The small segmented switch beside a height, weight or temperature field (Q74), like the
// web's. Flipping it converts what was typed (switchEntryUnit), so every field doubles as a
// converter.
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { entryUnitLabel } from '@firstline/shared/visits';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';

export const UnitToggle: React.FC<{
  units: readonly string[];
  value: string;
  onChange: (unit: string) => void;
  /** What is measured ("Weight"): the group reads "<label> unit". */
  label: string;
  disabled?: boolean;
  testID?: string;
}> = ({ units, value, onChange, label, disabled, testID }) => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.group, { borderColor: colors.border }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={`${label} unit`}
      testID={testID}
    >
      {units.map((u, i) => {
        const on = u === value;
        return (
          <TouchableOpacity
            key={u}
            style={[
              styles.option,
              i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
              on && { backgroundColor: colors.primary },
            ]}
            disabled={disabled}
            onPress={() => {
              if (!on) onChange(u);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled }}
            accessibilityLabel={`${label} in ${entryUnitLabel(u)}`}
            testID={testID ? `${testID}-${u}` : undefined}
          >
            <Text style={[styles.text, { color: on ? colors.textInverse : colors.text }]}>{entryUnitLabel(u)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  option: {
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: typography.fontSize.base,
  },
});

export default UnitToggle;
