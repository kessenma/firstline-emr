// apps/mobile/src/components/patient-chart/medications/RxDetailField.tsx
// One labelled line of a prescription or medication request (Rx card and Rx detail sheet).

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { useThemeColors } from '../../../contexts/ThemeContext';
import { typeStyles, tabularNums } from '../../../theme/typography';
import { stacksAtFontScale } from '../../../utils/textScale';

/** Label column at the default text size: "Medication:" in the caption role with room to spare. */
export const RX_LABEL_COLUMN = 84;

/** Width of the label column at a text scale (it grows with the text, never below default). */
export function rxLabelColumnWidth(fontScale: number): number {
  return Math.ceil(RX_LABEL_COLUMN * Math.max(1, fontScale));
}

/**
 * The value is what is read (drug, dose, diagnosis), so it is body size (14 pt) and at least
 * as heavy as its label, never cut off (audit M3, M4). The label column grows with the text
 * size and the pair stacks from STACK_FONT_SCALE, so "Diagnosis:" never breaks mid-word.
 */
export const RxDetailField: React.FC<{
  label: string;
  value?: string;
  colors: ReturnType<typeof useThemeColors>;
  fontScale: number;
  /** Drug names and doses: bodyStrong. */
  strong?: boolean;
  /** Doses and quantities: figures of equal width. */
  tabular?: boolean;
}> = ({ label, value, colors, fontScale, strong = false, tabular = false }) => {
  const stacked = stacksAtFontScale(fontScale);
  return (
    <View style={stacked ? styles.fieldStack : styles.fieldRow}>
      <Text
        style={[
          styles.fieldLabel,
          !stacked && { width: rxLabelColumnWidth(fontScale) },
          { color: colors.textSecondary },
        ]}
      >
        {label}:
      </Text>
      <Text
        style={[
          strong ? styles.fieldValueStrong : styles.fieldValue,
          tabular && tabularNums,
          { color: colors.text },
        ]}
      >
        {value || 'N/A'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 6,
    gap: 6,
  },
  fieldStack: {
    marginBottom: 8,
  },
  fieldLabel: {
    ...typeStyles.caption,
    flexShrink: 0,
  },
  fieldValue: {
    ...typeStyles.body,
    flex: 1,
  },
  fieldValueStrong: {
    ...typeStyles.bodyStrong,
    flex: 1,
  },
});
