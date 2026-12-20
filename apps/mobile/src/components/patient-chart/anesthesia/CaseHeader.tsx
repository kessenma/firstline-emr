// apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx
// The top of the "now" view and the watcher's screen: who the patient is (initials only), the
// weight with when it was measured, allergies from the chart's list, the technique and how long
// the case has run. A surgeon-led case with nobody else watching says so here, plainly.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import { NO_SEPARATE_WATCHER } from '../../../utils/anesthesia/catalog';
import { weightLine } from '../../../utils/anesthesia/chartFacts';
import { formatElapsed } from '../../../utils/anesthesia/clock';
import type { CaseTimers } from '../../../utils/anesthesia/timers';
import type { AnesCase } from '../../../utils/anesthesia/types';

export const CaseHeader: React.FC<{
  anesCase: AnesCase;
  facts: ChartFacts;
  timers: CaseTimers;
  nowMs: number;
}> = ({ anesCase, facts, timers, nowMs }) => {
  const colors = useThemeColors();
  const elapsed =
    timers.sinceStartMs === null
      ? 'not started'
      : `${formatElapsed(timers.sinceStartMs)} ${timers.endMs === null ? 'since start' : 'start to end'}`;
  return (
    <View
      style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="anesthesia-case-header"
    >
      <Text style={[styles.main, { color: colors.text }]}>
        {`${facts.initials} · ${weightLine(facts.weight, nowMs)}`}
      </Text>
      <Text style={[styles.line, { color: colors.text }]}>{facts.allergies}</Text>
      <Text style={[styles.line, { color: colors.textSecondary }]}>{`${anesCase.technique} · ${elapsed}`}</Text>
      {anesCase.noSeparateWatcher ? (
        <Text style={[styles.plain, { color: colors.text, borderColor: colors.borderStrong }]}>
          {NO_SEPARATE_WATCHER}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  main: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  line: {
    fontSize: typography.fontSize.md,
  },
  plain: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
});
