// apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx
// The way in from a patient chart: a slim bar under the chart header with "Start a case" and
// this patient's cases, and at the right of its title the Stanford Emergency Manual (plan D19). It renders only while the organization has the anesthesia record
// switched on (the Beta feature, plan D21). With the feature off this returns null before any
// query runs, so the chart is exactly as it was.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { usePatientCaseCount } from '../../../hooks/useAnesthesiaCase';
import { FEATURE_TITLE } from '../../../utils/anesthesia/feature';
import { EmergencyManualEntry } from './EmergencyManualEntry';
import { BetaBadge, BigButton } from './parts';

interface Props {
  patientId: string;
  onStartCase: () => void;
  onOpenCases: () => void;
}

const EntryBar: React.FC<Props> = ({ patientId, onStartCase, onOpenCases }) => {
  const colors = useThemeColors();
  const count = usePatientCaseCount(patientId, true);
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surfaceSecondary, borderBottomColor: colors.border }]}
      testID="anesthesia-chart-entry"
    >
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.textSecondary }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          {FEATURE_TITLE}
        </Text>
        <BetaBadge testID="anesthesia-chart-entry-beta" />
        <EmergencyManualEntry style={styles.manual} testID="anesthesia-chart-emergency-manual" />
      </View>
      <View style={styles.buttons}>
        <BigButton label="Start a case" compact onPress={onStartCase} style={styles.button} testID="anesthesia-start-a-case" />
        <BigButton
          label={count > 0 ? `Cases (${count})` : 'Cases'}
          variant="outline"
          compact
          onPress={onOpenCases}
          style={styles.button}
          testID="anesthesia-open-cases"
        />
      </View>
    </View>
  );
};

export const AnesthesiaChartEntry: React.FC<Props> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled || !props.patientId) return null;
  return <EntryBar {...props} />;
};

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    gap: spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // The same button as beside the Beta line on the record's screens, at the right of the title.
  manual: {
    marginLeft: 'auto',
    marginRight: 0,
    marginVertical: 0,
  },
  title: {
    flexShrink: 1,
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  button: {
    flexGrow: 1,
  },
});
