// Docs: https://docs.firstline.care/clinicians/anesthesia/drips/
// apps/mobile/src/components/patient-chart/anesthesia/RunningDrips.tsx
// The drips of a case that have no stop, as lines of text: the drug, the rate as typed and how
// long it has run. On the Now view and the Watcher tab above the buttons, and on the After tab,
// where it also says how many are still running.
//
// A line is text with a time. Nothing here sounds, blinks or is coloured by a rate or a time,
// and no rate is offered: the two buttons under a line open the forms where a person types.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { CaseInfusionStep } from '@firstline/shared/anesthesia';
import { dripsStillRunningLine, runningDripLine, runningDrips } from '../../../utils/anesthesia/drips';
import { BigButton } from './parts';

export const RunningDrips: React.FC<{
  /** Every drip entry of the case, struck ones included. */
  steps: readonly CaseInfusionStep[];
  nowMs: number;
  /** False while someone else charts or for a read-only account: the lines show, the buttons do not. */
  canChart: boolean;
  onNewRate: (infusionId: string) => void;
  onStop: (infusionId: string) => void;
  /** After "Anesthesia end": the block's title says how many are still running. */
  countLine?: boolean;
  testID?: string;
}> = ({ steps, nowMs, canChart, onNewRate, onStop, countLine = false, testID = 'anesthesia-running-drips' }) => {
  const colors = useThemeColors();
  const drips = runningDrips(steps);
  if (drips.length === 0) return null;
  return (
    <View style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={testID}>
      <Text style={[styles.title, { color: colors.textSecondary }]} testID={`${testID}-title`}>
        {countLine ? (dripsStillRunningLine(steps) ?? '') : 'Drips running'}
      </Text>
      {drips.map((drip) => (
        <View key={drip.infusionId} style={styles.drip}>
          <Text style={[styles.line, { color: colors.text }]} testID={`anesthesia-drip-line-${drip.infusionId}`}>
            {runningDripLine(drip, nowMs)}
          </Text>
          {canChart ? (
            <View style={styles.buttons}>
              <BigButton
                label="New rate"
                spokenLabel={`New rate: ${drip.drug.trim()}`}
                variant="outline"
                compact
                onPress={() => onNewRate(drip.infusionId)}
                style={styles.button}
                testID={`anesthesia-drip-new-rate-${drip.infusionId}`}
              />
              <BigButton
                label="Stop"
                spokenLabel={`Stop drip: ${drip.drug.trim()}`}
                variant="outline"
                compact
                onPress={() => onStop(drip.infusionId)}
                style={styles.button}
                testID={`anesthesia-drip-stop-${drip.infusionId}`}
              />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  block: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  title: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  drip: {
    gap: spacing.xs,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  button: {
    flexGrow: 1,
    flexBasis: '40%',
  },
});
