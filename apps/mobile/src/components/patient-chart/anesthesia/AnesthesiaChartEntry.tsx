// apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx
// The way in from a patient chart: a slim bar under the chart header with "Start a case", this
// patient's cases and, when the chart screen offers it, the assessment before anesthesia. It
// renders only while the organization has the anesthesia record
// switched on (the Beta feature, plan D21). With the feature off this returns null before any
// query runs, so the chart is exactly as it was.
//
// Round 2: "Ask for anesthesia" stands beside the bar's title and opens the request sheet
// (AnesthesiaRequestSheet.tsx). The sheet, its reads and its requests exist only while it is
// open: the bar itself still runs the one count it always ran.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ASK_BUTTON, assessmentWords } from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { usePatientCaseCount } from '../../../hooks/useAnesthesiaCase';
import { FEATURE_TITLE } from '../../../utils/anesthesia/feature';
import { said, screenReader } from '../../../utils/anesthesia/reader';
import { requestSaid } from '../../../utils/anesthesia/requests';
import { SHORT_CASE_TITLE } from '../../../utils/anesthesia/shortCase';
import { Button } from '../../ui/Button';
import { BetaBadge, BigButton } from './parts';

/** The request sheet and what it reads are loaded on the first opening, not before. */
function requestSheet() {
  return (require('./AnesthesiaRequestSheet') as typeof import('./AnesthesiaRequestSheet')).AnesthesiaRequestSheet;
}

interface Props {
  patientId: string;
  onStartCase: () => void;
  /** Opens "Short case" (anesthesia work outside an operation). Left out: the bar is as it was. */
  onStartShortCase?: () => void;
  onOpenCases: () => void;
  /** Opens "Before: assessment". Left out: the bar is as it was. */
  onOpenAssessment?: () => void;
}

const EntryBar: React.FC<Props> = ({ patientId, onStartCase, onStartShortCase, onOpenCases, onOpenAssessment }) => {
  const colors = useThemeColors();
  const count = usePatientCaseCount(patientId, true);
  const [asking, setAsking] = useState(false);
  const RequestSheet = asking ? requestSheet() : null;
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
        <Button
          variant="outline"
          size="sm"
          onPress={() => setAsking(true)}
          style={styles.ask}
          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          testID="anesthesia-ask"
        >
          {requestSaid(ASK_BUTTON)}
        </Button>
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
        {onStartShortCase ? (
          <BigButton
            label={said(SHORT_CASE_TITLE)}
            variant="outline"
            compact
            onPress={onStartShortCase}
            style={styles.button}
            testID="anesthesia-start-a-short-case"
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
          />
        ) : null}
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
      {RequestSheet ? <RequestSheet visible patientId={patientId} onClose={() => setAsking(false)} /> : null}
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
    // The asking button moves under the title where the two do not fit on one line.
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // At the end of the title's line.
  ask: {
    marginLeft: 'auto',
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
