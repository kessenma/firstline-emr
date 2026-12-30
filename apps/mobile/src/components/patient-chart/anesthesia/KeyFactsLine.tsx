// apps/mobile/src/components/patient-chart/anesthesia/KeyFactsLine.tsx
// The assessment's key facts on one line, inside the case header of the Now and Watcher tabs:
// the ASA class as recorded, each airway finding that is not "normal" or "nothing to note", the
// tick "Airway expected to be difficult" when it was answered yes, and the history items
// answered yes. No assessment: "No assessment".
//
// Read, never worked out: the line comes from keyFacts() in @firstline/shared/anesthesia
// (facts.ts), the words and the order the web shows. No colour and no icon here says anything
// about a value, and nothing is sorted by one.
//
// It is content of the tab, not part of the screen's frame: it scrolls away with the header box
// it sits in, wraps between words and keeps the person's text size.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { KEY_FACTS_LABEL } from '../../../utils/anesthesia/readOnly';

export const KeyFactsLine: React.FC<{ line: string }> = ({ line }) => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.box, { borderTopColor: colors.border }]}
      accessible
      accessibilityLabel={`${KEY_FACTS_LABEL}: ${line}`}
      testID="anesthesia-key-facts"
    >
      <Text style={[styles.label, { color: colors.textSecondary }]}>{KEY_FACTS_LABEL}</Text>
      <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-key-facts-line">
        {line}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    gap: 2,
  },
  label: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
});
