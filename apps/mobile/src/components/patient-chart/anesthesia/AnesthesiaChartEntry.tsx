// apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx
// The way in from a patient chart: a slim bar under the chart header with "Start a case", this
// patient's cases and, when the chart screen offers it, the assessment before anesthesia. It renders only while the organization has the anesthesia record
// switched on (the Beta feature, plan D21). With the feature off this returns null before any
// query runs, so the chart is exactly as it was.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { usePatientCaseCount } from '../../../hooks/useAnesthesiaCase';
import { assessmentWords } from '@firstline/shared/anesthesia';
import { FEATURE_TITLE } from '../../../utils/anesthesia/feature';
import { said, screenReader } from '../../../utils/anesthesia/reader';
import { BetaBadge, BigButton } from './parts';

interface Props {
  patientId: string;
  onStartCase: () => void;
  onOpenCases: () => void;
  /** Opens "Before: assessment". Left out: the bar is as it was. */
  onOpenAssessment?: () => void;
}

const EntryBar: React.FC<Props> = ({ patientId, onStartCase, onOpenCases, onOpenAssessment }) => {
  const colors = useThemeColors();
  const count = usePatientCaseCount(patientId, true);
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surfaceSecondary, borderBottomColor: colors.border }]}
      testID="anesthesia-chart-entry"
    >
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.textSecondary }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          {said(FEATURE_TITLE)}
        </Text>
        <BetaBadge testID="anesthesia-chart-entry-beta" maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} />
      </View>
      <View style={styles.buttons}>
        <BigButton
          label="Start a case"
          compact
          onPress={onStartCase}
          style={styles.button}
          testID="anesthesia-start-a-case"
          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
        />
        <BigButton
          label={count > 0 ? `Cases (${count})` : 'Cases'}
          variant="outline"
          compact
          onPress={onOpenCases}
          style={styles.button}
          testID="anesthesia-open-cases"
          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
        />
        {onOpenAssessment ? (
          <BigButton
            label={assessmentWords(screenReader()).heading}
            variant="outline"
            compact
            onPress={onOpenAssessment}
            style={styles.button}
            testID="anesthesia-open-assessment"
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          />
        ) : null}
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
  title: {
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
