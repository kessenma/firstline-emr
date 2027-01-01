// apps/mobile/src/components/patient-chart/anesthesia/assessment/AssessmentCardView.tsx
// One stored assessment, read-only, as the web chart's card shows it (AssessmentCard.tsx): its
// lines, Ready or not, who wrote it and when. One a correction replaced is drawn struck through
// and says who struck it. The lines and sentences come from @firstline/shared/anesthesia, told
// who reads this screen; what a person typed is shown as typed.
//
// Nothing here is coloured by an answer. The one mark the phone adds says whether the server
// has the assessment yet, in the words the rest of the record uses.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  NOT_READY_LABEL,
  READY_LABEL,
  assessmentByLine,
  assessmentLines,
  assessmentWords,
  type AnesthesiaAssessmentRow,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { recordWord, screenReader } from '../../../../utils/anesthesia/reader';
import { borderRadius, spacing, typography } from '../../../../utils/theme';

export const AssessmentCardView: React.FC<{
  row: AnesthesiaAssessmentRow;
  heading?: string;
  /** "Waiting to sync" or a refusal's mark; null once the server has it. */
  syncMark?: string | null;
  /** Why the server refused it, in its own sentence. */
  syncReason?: string | null;
  testID?: string;
}> = ({ row, heading, syncMark, syncReason, testID }) => {
  const colors = useThemeColors();
  const struck = row.status === 'entered_in_error';
  const lineColor = struck ? colors.textSecondary : colors.text;
  const reader = screenReader();
  return (
    <View
      style={[styles.card, { borderColor: colors.border, backgroundColor: struck ? colors.surfaceSecondary : colors.surface }]}
      testID={testID ?? `assessment-card-${row.id}`}
    >
      <View style={styles.top}>
        <Text style={[styles.heading, { color: colors.text }]} accessibilityRole="header">
          {heading ?? assessmentWords(reader).heading}
        </Text>
        <Text style={[styles.badge, { color: colors.text, borderColor: colors.borderStrong }]} testID="assessment-card-ready">
          {recordWord(row.ready ? READY_LABEL : NOT_READY_LABEL)}
        </Text>
      </View>
      {syncMark ? (
        <Text style={[styles.badge, styles.mark, { color: colors.text, borderColor: colors.borderStrong }]} testID="assessment-card-sync-mark">
          {syncMark}
        </Text>
      ) : null}
      {syncReason ? <Text style={[styles.by, { color: colors.text }]}>{syncReason}</Text> : null}
      {assessmentLines(row, reader).map((l) => (
        <View key={l.label} style={styles.line} accessible accessibilityLabel={`${l.label}: ${l.value}`}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{l.label}</Text>
          <Text style={[styles.value, { color: lineColor }, struck && styles.struck]}>{l.value}</Text>
        </View>
      ))}
      <Text style={[styles.by, { color: colors.textSecondary }]} testID="assessment-card-by">
        {assessmentByLine(row, reader)}
      </Text>
    </View>
  );
};

const line = (size: number) => Math.round(size * 1.25);

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heading: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
    flexShrink: 1,
  },
  badge: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  mark: {
    alignSelf: 'flex-start',
  },
  line: {
    gap: 2,
  },
  label: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  value: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  by: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
});
