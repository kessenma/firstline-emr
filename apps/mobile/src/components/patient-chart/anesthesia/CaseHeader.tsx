// apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx
// The top of the "now" view and the watcher's screen: who the patient is (initials only), the
// weight with when it was measured, allergies from the chart's list, the technique and how long
// the case has run. A surgeon-led case with nobody else watching says so here, plainly.
// Under them, when the screen hands it one, the assessment's key facts on one line
// (KeyFactsLine.tsx). The box is part of the tab's scrolling content: it scrolls away with it.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import { NO_SEPARATE_WATCHER } from '@firstline/shared/anesthesia';
import { weightLine } from '../../../utils/anesthesia/chartFacts';
import { formatElapsed } from '@firstline/shared/anesthesia';
import type { CaseTimers } from '@firstline/shared/anesthesia';
import type { AnesCase } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { recordWord } from '../../../utils/anesthesia/reader';
import { KeyFactsLine } from './KeyFactsLine';

export const CaseHeader: React.FC<{
  anesCase: AnesCase;
  facts: ChartFacts;
  timers: CaseTimers;
  nowMs: number;
  /** The assessment's key facts as one line; left out, no line is drawn. */
  keyFacts?: string | null;
}> = ({ anesCase, facts, timers, nowMs, keyFacts }) => {
  const colors = useThemeColors();
  const elapsed =
    timers.sinceStartMs === null
      ? t('not started')
      : timers.endMs === null
        ? t('{time} since start', { time: formatElapsed(timers.sinceStartMs) })
        : t('{time} start to end', { time: formatElapsed(timers.sinceStartMs) });
  return (
    <View
      style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="anesthesia-case-header"
    >
      <Text style={[styles.main, { color: colors.text }]}>
        {`${facts.initials} · ${weightLine(facts.weight, nowMs)}`}
      </Text>
      <Text style={[styles.line, { color: colors.text }]}>{facts.allergies}</Text>
      <Text style={[styles.line, { color: colors.textSecondary }]}>{`${recordWord(anesCase.technique)} · ${elapsed}`}</Text>
      {anesCase.noSeparateWatcher ? (
        <Text style={[styles.plain, { color: colors.text, borderColor: colors.borderStrong }]}>
          {recordWord(NO_SEPARATE_WATCHER)}
        </Text>
      ) : null}
      {keyFacts ? <KeyFactsLine line={keyFacts} /> : null}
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
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  plain: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
});
