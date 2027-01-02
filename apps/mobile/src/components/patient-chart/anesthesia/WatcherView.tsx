// Docs: https://docs.firstline.care/clinicians/anesthesia/surgeon-led/
// apps/mobile/src/components/patient-chart/anesthesia/WatcherView.tsx
// The watcher's screen (plan D4, mode 2): for the person who only watches the patient while
// the surgeon operates. One large Round button, the planned drugs as buttons (a dose the
// surgeon calls out is typed, shown large, read back, then confirmed), and "Call for help",
// which logs the time and nothing else.
//
// The planned drugs are the template's drug buttons: names only. The dose is whatever the
// surgeon calls and the watcher types.
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import { DRAFT_LABEL, caseIsOver, type CaseTemplate } from '@firstline/shared/anesthesia';
import { BUILT_IN_LISTS, templateDrugsIn, type AnesthesiaLists } from '../../../utils/anesthesia/lists';
import { formatClock, formatElapsed } from '@firstline/shared/anesthesia';
import { active, latest } from '@firstline/shared/anesthesia';
import { reminders } from '@firstline/shared/anesthesia';
import { lastReadingLine } from '@firstline/shared/anesthesia';
import { caseTimers } from '@firstline/shared/anesthesia';
import type { AnesCase, CaseInfusionStep, CaseRecord } from '@firstline/shared/anesthesia';
import type { LimitTable } from '@firstline/shared/anesthesia';
import { plural, t } from '@firstline/shared/i18n';
import { scrollsUpright } from '../../../i18n/neverMirrors';
import { recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { CaseHeader } from './CaseHeader';
import { EmergencyManualEntry } from './EmergencyManualEntry';
import { CaseLimitCheck } from './LimitCheck';
import { RunningDrips } from './RunningDrips';
import { BigButton, QuietChip, SectionLabel } from './parts';

const NO_STEPS: readonly CaseInfusionStep[] = [];

export const WatcherView: React.FC<{
  anesCase: AnesCase;
  template: CaseTemplate;
  record: CaseRecord;
  facts: ChartFacts;
  /** The assessment's key facts as one line, for the header. */
  keyFacts?: string | null;
  nowMs: number;
  readOnly: boolean;
  limitTable?: LimitTable | null;
  /** The organization's drug list, or the built-in one while it has none. */
  lists?: AnesthesiaLists;
  onRound: () => void;
  /** Opens the dose form with this drug picked (or none, for "Another drug"). */
  onDose: (drugKey: string | null) => void;
  onCallForHelp: () => void;
  /** Round 2: the case's drip entries. The ones with no stop are listed above the buttons. */
  infusionSteps?: readonly CaseInfusionStep[];
  onDripRate?: (infusionId: string) => void;
  onDripStop?: (infusionId: string) => void;
}> = ({ anesCase, template, record, facts, keyFacts, nowMs, readOnly, limitTable = null, lists = BUILT_IN_LISTS, onRound, onDose, onCallForHelp, infusionSteps = NO_STEPS, onDripRate, onDripStop }) => {
  const colors = useThemeColors();
  const timers = caseTimers(record, nowMs);
  const chips = reminders({ mode: anesCase.staffingMode, template, record, drugs: lists.drugMarks, nowMs }, screenReader());
  const lastRound = latest(record.readings);
  const helpCalls = active(record.events).filter((e) => e.kind === 'help_called');
  const lastHelp = helpCalls.length ? helpCalls[helpCalls.length - 1] : null;
  const drugs = templateDrugsIn(lists, template);
  const draft = lists.builtInDrugs || lists.builtInTemplates ? ` ${recordWord(DRAFT_LABEL)}.` : '';

  const upright = scrollsUpright();
  return (
    <ScrollView
      // Right to left, a mirrored scroll view loses its content after a redraw (i18n/neverMirrors.ts).
      style={upright?.outer}
      contentContainerStyle={upright ? [styles.content, upright.inner] : styles.content}
      testID="anesthesia-watcher-view"
    >
      <EmergencyManualEntry row testID="anesthesia-watcher-emergency-manual" />
      <CaseHeader anesCase={anesCase} facts={facts} timers={timers} nowMs={nowMs} keyFacts={keyFacts} />

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.line, { color: colors.text }]}>
          {lastRound
            ? t('last {readings} ({time})', { readings: lastReadingLine(lastRound, screenReader()), time: formatClock(lastRound.happenedAt) })
            : t('No round yet')}
        </Text>
        {timers.nextRoundInMs !== null && timers.nextRoundInMs >= 0 ? (
          <Text style={[styles.countdown, { color: colors.text }]} testID="anesthesia-watcher-next-round">
            {t('next round in {time}', { time: formatElapsed(timers.nextRoundInMs) })}
          </Text>
        ) : null}
        {timers.startMs === null ? (
          <Text style={[styles.line, { color: colors.textSecondary }]}>
            Anesthesia start is not charted yet. It is on the Now tab.
          </Text>
        ) : null}
      </View>

      {chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <QuietChip key={c.key} text={c.text} />
          ))}
        </View>
      ) : null}

      <CaseLimitCheck table={limitTable} doses={record.doses} weightKg={facts.weight?.kg ?? null} infusionSteps={infusionSteps} />

      <RunningDrips
        steps={infusionSteps}
        nowMs={nowMs}
        canChart={!readOnly && !!onDripRate && !!onDripStop}
        caseOver={caseIsOver({ record, signed: anesCase.status === 'signed' })}
        onNewRate={(id) => onDripRate?.(id)}
        onStop={(id) => onDripStop?.(id)}
        testID="anesthesia-watcher-drips"
      />

      {!readOnly ? (
        <>
          <BigButton label="Round" onPress={onRound} style={styles.round} labelStyle={styles.roundLabel} testID="anesthesia-watcher-round" />

          <SectionLabel hint={`The surgeon calls the dose; type it, then read it back.${draft}`}>
            Planned drugs
          </SectionLabel>
          <View style={styles.drugs}>
            {drugs.map((d) => (
              <BigButton key={d.key} label={d.name} variant="outline" onPress={() => onDose(d.key)} style={styles.drug} />
            ))}
            <BigButton label="Another drug…" variant="ghost" onPress={() => onDose(null)} style={styles.drug} />
          </View>

          <View style={[styles.help, { borderColor: colors.borderStrong }]}>
            <BigButton label="Call for help" variant="outline" onPress={onCallForHelp} testID="anesthesia-call-for-help" />
            <Text style={[styles.helpText, { color: colors.textSecondary }]} testID="anesthesia-help-logged">
              {lastHelp
                ? helpCalls.length > 1
                  ? plural(
                      helpCalls.length,
                      {
                        one: 'Logged at {time} (# time). This only writes the time on the record. It calls nobody.',
                        other: 'Logged at {time} (# times). This only writes the time on the record. It calls nobody.',
                      },
                      { time: formatClock(lastHelp.happenedAt) },
                    )
                  : t('Logged at {time}. This only writes the time on the record. It calls nobody.', { time: formatClock(lastHelp.happenedAt) })
                : t('Writes the time on the record. It calls nobody: shout as well.')}
            </Text>
          </View>
        </>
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
    gap: spacing.xs,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  countdown: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  round: {
    minHeight: 120,
  },
  // The label is larger than the Button's own (17 pt in a 22 pt line): it needs a line of its
  // own height too, or the top of the word is cut off on an iPhone.
  roundLabel: {
    fontSize: typography.fontSize.xxxl,
    lineHeight: Math.round(typography.fontSize.xxxl * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  drugs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  drug: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 64,
  },
  help: {
    borderTopWidth: 1,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  helpText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
});
