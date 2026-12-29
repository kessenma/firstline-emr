// apps/mobile/src/components/ui/LeadLabel.tsx
//
// A lead's label after a person's name: who leads on this mission. The words come from
// @firstline/shared/my-cases (missionRoleLabels.ts): pass what useLeadLabels() or
// leadLabelOnMission() gives, never a typed label (the web's missionRoleLabels.guard.test.ts
// reads the phone's source too).
//
// Small text in a thin outline, greyscale in both themes: no colour carries the meaning. Put
// it in a row that wraps (LEAD_NAME_ROW), after the name: a long name keeps its place and the
// label moves under it on a narrow screen or at a large text size. Not a button.
import React from 'react';
import { StyleSheet, Text, type ViewStyle } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { typeStyles } from '../../theme/typography';

/** The row a name and its label share: side by side while they fit, the label under the name otherwise. */
export const LEAD_NAME_ROW: ViewStyle = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: 6,
  rowGap: 2,
};

export const LeadLabel: React.FC<{ label?: string | null; testID?: string }> = ({ label, testID }) => {
  const colors = useThemeColors();
  if (!label) return null;
  return (
    <Text style={[styles.label, { color: colors.text, borderColor: colors.borderStrong }]} testID={testID ?? 'lead-label'}>
      {label}
    </Text>
  );
};

const styles = StyleSheet.create({
  label: {
    ...typeStyles.caption,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
    // Never wider than its row: at a very large text size it wraps between its words.
    maxWidth: '100%',
  },
});
