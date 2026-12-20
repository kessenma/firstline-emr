// apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx
// The prototype's way in from a patient chart: a slim bar under the chart header with
// "Start a case" and this phone's cases. It renders only while the device setting
// "Anesthesia record (prototype)" is on. With the setting off this returns null before any
// query runs, so the chart is exactly as it was.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { useAnesthesiaPrototype } from '../../../hooks/useAnesthesiaPrototype';
import { usePatientCaseCount } from '../../../hooks/useAnesthesiaCase';
import { SETTING_LABEL } from '../../../utils/anesthesia/catalog';
import { BigButton } from './parts';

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
      <Text style={[styles.title, { color: colors.textSecondary }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
        {SETTING_LABEL}
      </Text>
      <View style={styles.buttons}>
        <BigButton label="Start a case" compact onPress={onStartCase} style={styles.button} testID="anesthesia-start-a-case" />
        <BigButton
          label={count > 0 ? `Cases on this phone (${count} here)` : 'Cases on this phone'}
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
  const { enabled } = useAnesthesiaPrototype();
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
  title: {
    fontSize: typography.fontSize.sm,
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
