// apps/mobile/src/components/form/ReadOnlyField.tsx
// ReadOnlyField component for React Native

import React from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { stacksAtFontScale } from '../../utils/textScale';

interface ReadOnlyFieldProps {
  fieldName: string;
  fieldLabel: string;
  value: string;
  /** Rendered in place of `value` (e.g. a tappable converted measure); `value` is the fallback. */
  valueNode?: React.ReactNode;
  className?: string;
  style?: any;
}

export default function ReadOnlyField({
  fieldName: _fieldName,
  fieldLabel,
  value,
  valueNode,
  className: _className,
  style
}: ReadOnlyFieldProps) {
  const colors = useThemeColors();
  // Beside a 120 pt label, the value had a few letters per line at the accessibility text
  // sizes ("January 22nd, 1955" broke mid-word). There the label goes above the value; at
  // smaller sizes the value drops below the label once it would be narrower than 160 pt.
  const { fontScale } = useWindowDimensions();
  const stacked = stacksAtFontScale(fontScale);

  return (
    <View style={[styles.container, style]}>
      <View
        style={stacked ? styles.fieldContainerStacked : styles.fieldContainer}
        testID="read-only-field-row"
      >
        <Text style={[stacked ? styles.labelStacked : styles.label, { color: colors.textSecondary }]}>
          {fieldLabel}:
        </Text>
        <View
          style={[stacked ? styles.valueContainerStacked : styles.valueContainer, {
            backgroundColor: colors.surfaceSecondary,
            borderColor: colors.border
          }]}
          testID="read-only-field-value"
        >
          {valueNode ?? (
            <Text style={[styles.value, { color: colors.text }]}>
              {value}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const valueBox = {
  paddingVertical: spacing.sm,
  paddingHorizontal: spacing.md,
  borderWidth: 1,
  borderRadius: borderRadius.md,
};

const styles = StyleSheet.create({
  container: {
    marginVertical: spacing.xs,
  },
  fieldContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing.xs,
  },
  fieldContainerStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    minWidth: 120,
    marginRight: spacing.sm,
  },
  labelStacked: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  valueContainer: {
    ...valueBox,
    flex: 1,
    minWidth: 160,
  },
  valueContainerStacked: {
    ...valueBox,
  },
  value: {
    fontSize: typography.fontSize.sm,
  },
});
