// apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx
// During, phone upright: the "now" view (plan, Screens). Header from the chart, a small trend
// strip, the last readings, the countdown to the next round, four actions, and the big NEXT
// step button with "Earlier…" to back-time it.
//
// What it deliberately can't do (plan): suggest a dose, sound an alarm for a reading, chart
// anything without a tap. The chips are timers and "not charted yet" notes only. The one
// comparison it shows is the local anesthetic limit check, and only once a clinician has chosen
// a table for it (LimitCheck.tsx): text and one accent, no sound.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import { FLUID_KINDS, caseIsOver, type CaseTemplate, type DrugMark } from '@firstline/shared/anesthesia';
import { backTimed, formatClock, formatElapsed, isoAt } from '@firstline/shared/anesthesia';
import { latest } from '@firstline/shared/anesthesia';
import { trendPoints } from '@firstline/shared/anesthesia';
import { reminders, roundsExpected } from '@firstline/shared/anesthesia';
import { lastReadingLine } from '@firstline/shared/anesthesia';
import { nextStep, openSteps, stepLabel, tourniquetIsUp } from '@firstline/shared/anesthesia';
import { caseTimers } from '@firstline/shared/anesthesia';
import { doseTotals, fluidTotals, formatAmount, totalText } from '@firstline/shared/anesthesia';
import type { AnesCase, CaseInfusionStep, CaseRecord, StepKind } from '@firstline/shared/anesthesia';
import type { LimitTable } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { scrollsUpright } from '../../../i18n/neverMirrors';
import { recordValue, recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { CaseHeader } from './CaseHeader';
import { EmergencyManualEntry } from './EmergencyManualEntry';
import { CaseLimitCheck } from './LimitCheck';
import { RunningDrips } from './RunningDrips';
import { stepsLeft } from '../../../utils/anesthesia/stepsLeft';
import { BigButton, BulletLine, QuietChip, TimeChoice } from './parts';
import { VitalsMarks } from './VitalsMarks';

export type PanelKind = 'round' | 'dose' | 'fluid' | 'note';

const NO_STEPS: readonly CaseInfusionStep[] = [];

const STRIP_HEIGHT = 96;
/** Room at each end of the strip, so the newest mark isn't cut by the edge. */
const STRIP_INSET = 12;

export const TrendStrip: React.FC<{ record: CaseRecord; nowMs: number }> = ({ record, nowMs }) => {
  const colors = useThemeColors();
  const [width, setWidth] = useState(0);
  const trend = trendPoints(record, nowMs);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.strip, { borderColor: colors.border }]}
      accessibilityLabel="Trend of the last hour: pressure as V marks, pulse as dots"
      testID="anesthesia-trend-strip"
    >
      {width > 0 ? (
        <Svg width={width} height={STRIP_HEIGHT}>
          <VitalsMarks
            points={trend.points}
            pxPerMinute={(width - 2 * STRIP_INSET) / trend.windowMin}
            fromMinute={0}
            inset={STRIP_INSET}
            height={STRIP_HEIGHT}
            width={width}
            color={colors.text}
            gridColor={colors.borderDark}
            size={5}
          />
        </Svg>
      ) : null}
      <Text style={[styles.stripLegend, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.4}>
        last hour · ∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200
      </Text>
    </View>
  );
};

/** Running totals as one quiet block: per drug as typed, then fluids in and out. */
export const TotalsBlock: React.FC<{ record: CaseRecord }> = ({ record }) => {
  const colors = useThemeColors();
  const drugs = doseTotals(record.doses);
  const fluids = fluidTotals(record.fluids);
  const fluidLines = FLUID_KINDS.filter((k) => fluids[k.key] > 0).map((k) => `${recordWord(k.total)} ${recordValue(`${formatAmount(fluids[k.key])} ml`)}`);
  if (drugs.length === 0 && fluidLines.length === 0) return null;
  return (
    <View style={[styles.totals, { borderColor: colors.border }]} testID="anesthesia-totals">
      <Text style={[styles.totalsTitle, { color: colors.textSecondary }]}>Totals</Text>
      {drugs.map((d) => (
        <Text key={d.id} style={[styles.totalsLine, { color: colors.text }]}>{recordValue(`${d.drug} ${totalText(d)}`)}</Text>
      ))}
      {fluidLines.map((line) => (
        <Text key={line} style={[styles.totalsLine, { color: colors.text }]}>{line}</Text>
      ))}
    </View>
  );
};

export const NowView: React.FC<{
  anesCase: AnesCase;
  template: CaseTemplate;
  record: CaseRecord;
  facts: ChartFacts;
  /** The assessment's key facts as one line, for the header. */
  keyFacts?: string | null;
  nowMs: number;
  readOnly: boolean;
  /** The chosen table of local anesthetic limits; null: no limit check. */
  limitTable?: LimitTable | null;
  /** The marks of the drug list in use (lists.drugMarks), for "antibiotic not charted yet". */
  drugs: readonly DrugMark[];
  onOpenPanel: (kind: PanelKind) => void;
  /** Chart a step at `happenedAtMs`. Checklist pauses open their items instead. */
  onStep: (step: StepKind, happenedAtMs: number) => void;
  onSkip: (step: StepKind) => void;
  /** Round 2: the case's drip entries. The ones with no stop are listed above the buttons. */
  infusionSteps?: readonly CaseInfusionStep[];
  onDripRate?: (infusionId: string) => void;
  onDripStop?: (infusionId: string) => void;
}> = ({ anesCase, template, record, facts, keyFacts, nowMs, readOnly, limitTable = null, drugs, onOpenPanel, onStep, onSkip, infusionSteps = NO_STEPS, onDripRate, onDripStop }) => {
  const colors = useThemeColors();
  const [earlier, setEarlier] = useState(false);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [showOther, setShowOther] = useState(false);

  const timers = caseTimers(record, nowMs);
  const next = nextStep(template, record, anesCase.skippedSteps);
  const chips = reminders({ mode: anesCase.staffingMode, template, record, drugs, nowMs }, screenReader());
  const lastRound = latest(record.readings);
  const others = openSteps(template, record).filter((s) => s !== next);
  // NEXT has nothing to offer: say only what is true about the steps (how many are left, which).
  const left = next ? null : stepsLeft(template, record, anesCase.skippedSteps);
  // A tourniquet can go up more than once: offer the step again once both are charted.
  if (template.steps.includes('tourniquet_up')) {
    const again: StepKind = tourniquetIsUp(record) ? 'tourniquet_down' : 'tourniquet_up';
    if (again !== next && !others.includes(again)) others.push(again);
  }

  const chart = (step: StepKind) => {
    onStep(step, backTimed(nowMs, minutesAgo, timers.startMs));
    setEarlier(false);
    setMinutesAgo(0);
    setShowOther(false);
  };

  /** " at 14:05" while a back-timed time is chosen: on NEXT and on every other step's button. */
  const earlierAt = minutesAgo > 0 ? formatClock(isoAt(backTimed(nowMs, minutesAgo, timers.startMs))) : null;
  /** A step's name on its button, with the back-timed time while one is chosen. */
  const stepButton = (step: StepKind) =>
    earlierAt ? t('{step} at {time}', { step: recordWord(stepLabel(step)), time: earlierAt }) : recordWord(stepLabel(step));
  const earlierButton = !earlier ? (
    <BigButton label="Earlier…" variant="outline" compact onPress={() => setEarlier(true)} style={styles.action} />
  ) : (
    <BigButton
      label="Cancel earlier"
      variant="outline"
      compact
      onPress={() => {
        setEarlier(false);
        setMinutesAgo(0);
      }}
      style={styles.action}
    />
  );

  const roundLine =
    timers.nextRoundInMs === null
      ? null
      : timers.nextRoundInMs >= 0
        ? t('next round in {time}', { time: formatElapsed(timers.nextRoundInMs) })
        : null;

  const upright = scrollsUpright();
  return (
    <ScrollView
      // Right to left, a mirrored scroll view loses its content after a redraw (i18n/neverMirrors.ts).
      style={upright?.outer}
      contentContainerStyle={upright ? [styles.content, upright.inner] : styles.content}
      testID="anesthesia-now-view"
    >
      <EmergencyManualEntry row testID="anesthesia-now-emergency-manual" />
      <CaseHeader anesCase={anesCase} facts={facts} timers={timers} nowMs={nowMs} keyFacts={keyFacts} />

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TrendStrip record={record} nowMs={nowMs} />
        <Text style={[styles.last, { color: colors.text }]} testID="anesthesia-last-reading">
          {lastRound
            ? timers.sinceLastRoundMs !== null && timers.endMs === null
              ? t('last {readings} ({time}, {elapsed} ago)', {
                  readings: lastReadingLine(lastRound, screenReader()),
                  time: formatClock(lastRound.happenedAt),
                  elapsed: formatElapsed(timers.sinceLastRoundMs),
                })
              : t('last {readings} ({time})', { readings: lastReadingLine(lastRound, screenReader()), time: formatClock(lastRound.happenedAt) })
            : t('No round yet')}
        </Text>
        <View style={styles.timerRow}>
          {roundsExpected(anesCase.staffingMode) && roundLine ? (
            <Text style={[styles.timer, { color: colors.text }]} testID="anesthesia-next-round">{roundLine}</Text>
          ) : null}
          {timers.sinceSpinalMs !== null ? (
            <Text style={[styles.timer, { color: colors.text }]}>{t('since the spinal {time}', { time: formatElapsed(timers.sinceSpinalMs) })}</Text>
          ) : null}
          {timers.tourniquetUpMs !== null ? (
            <Text style={[styles.timer, { color: colors.text }]}>{t('tourniquet up {time}', { time: formatElapsed(timers.tourniquetUpMs) })}</Text>
          ) : null}
        </View>
      </View>

      {chips.length > 0 ? (
        <View style={styles.chips} testID="anesthesia-reminders">
          {chips.map((c) => (
            <QuietChip key={c.key} text={c.text} />
          ))}
        </View>
      ) : null}

      <RunningDrips
        steps={infusionSteps}
        nowMs={nowMs}
        canChart={!readOnly && !!onDripRate && !!onDripStop}
        caseOver={caseIsOver({ record, signed: anesCase.status === 'signed' })}
        onNewRate={(id) => onDripRate?.(id)}
        onStop={(id) => onDripStop?.(id)}
      />

      {!readOnly ? (
        <View style={styles.actions}>
          <View style={styles.actionRow}>
            <BigButton label="Round" onPress={() => onOpenPanel('round')} style={styles.action} testID="anesthesia-round" />
            <BigButton label="Dose" onPress={() => onOpenPanel('dose')} style={styles.action} testID="anesthesia-dose" />
          </View>
          <View style={styles.actionRow}>
            <BigButton label="Fluid / loss" variant="outline" onPress={() => onOpenPanel('fluid')} style={styles.action} />
            <BigButton label="Note" variant="outline" onPress={() => onOpenPanel('note')} style={styles.action} />
          </View>
        </View>
      ) : null}

      <TotalsBlock record={record} />
      <CaseLimitCheck table={limitTable} doses={record.doses} weightKg={facts.weight?.kg ?? null} infusionSteps={infusionSteps} />

      {!readOnly ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.nextTitle, { color: colors.textSecondary }]}>Next step</Text>
          {next ? (
            <>
              <BigButton
                label={
                  earlierAt
                    ? t('NEXT: {step} at {time}', { step: recordWord(stepLabel(next)), time: earlierAt })
                    : t('NEXT: {step}', { step: recordWord(stepLabel(next)) })
                }
                variant="primary"
                onPress={() => chart(next)}
                style={styles.next}
                testID="anesthesia-next-step"
              />
              {earlier ? (
                <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} startOpen />
              ) : null}
              <View style={styles.nextRow}>
                {earlierButton}
                <BigButton label="Skip" variant="outline" compact onPress={() => onSkip(next)} style={styles.action} />
              </View>
            </>
          ) : left ? (
            <>
              <View style={styles.left} testID="anesthesia-steps-left">
                <Text style={[styles.last, { color: colors.text }]}>{left.line}</Text>
                {left.names.map((name) => (
                  <BulletLine key={name} style={[styles.leftStep, { color: colors.text }]}>{name}</BulletLine>
                ))}
                {left.names.length > 0 ? (
                  <Text style={[styles.leftHint, { color: colors.textSecondary }]}>
                    {'To chart one, open "Other step…". "Earlier…" sets the time it happened.'}
                  </Text>
                ) : null}
              </View>
              {/* A step charted late happened earlier: the same time choice as under NEXT. */}
              {others.length > 0 && earlier ? (
                <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} startOpen />
              ) : null}
              {others.length > 0 ? <View style={styles.nextRow}>{earlierButton}</View> : null}
            </>
          ) : null}
          {others.length > 0 ? (
            <BigButton
              label={showOther ? 'Hide other steps' : 'Other step…'}
              variant="ghost"
              compact
              onPress={() => setShowOther(!showOther)}
            />
          ) : null}
          {showOther ? (
            <View style={styles.others}>
              {others.map((s) => (
                // The time shows on the button whenever it is not "now", as it does on NEXT.
                <BigButton key={s} label={stepButton(s)} variant="outline" compact onPress={() => chart(s)} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  strip: {
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
  },
  stripLegend: {
    fontSize: typography.fontSize.xs,
    paddingHorizontal: spacing.sm,
    paddingBottom: 2,
  },
  last: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.medium,
  },
  timerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.base,
    rowGap: 2,
  },
  timer: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontVariant: ['tabular-nums'],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  action: {
    flex: 1,
  },
  totals: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  totalsTitle: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  totalsLine: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  nextTitle: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  next: {
    minHeight: 72,
  },
  nextRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  others: {
    gap: spacing.sm,
  },
  left: {
    gap: 2,
  },
  leftStep: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  leftHint: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.xs,
  },
});
