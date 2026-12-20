// apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx
// The summary: the record read top to bottom, the totals, the Missing list, and a pretend
// "Sign record" that marks the case signed on this phone.
//
// The Missing list is worked out from the case's staffing mode and monitors
// (utils/anesthesia/missing.ts). It lists gaps; it never judges a value. A correction strikes
// an entry through and keeps it: nothing here deletes (plan D8).
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Dialog, DialogContent } from '../../ui/Dialog';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import {
  DRAFT_LABEL,
  MONITORS,
  NO_SEPARATE_WATCHER,
  staffingLabel,
  type CaseTemplate,
} from '../../../utils/anesthesia/catalog';
import { weightLine } from '../../../utils/anesthesia/chartFacts';
import { formatClock, formatDay } from '../../../utils/anesthesia/clock';
import { missingList } from '../../../utils/anesthesia/missing';
import { skippedAndNotDone, stepLabel } from '../../../utils/anesthesia/steps';
import { recordLines, type RecordLine } from '../../../utils/anesthesia/summary';
import type { AnesCase, CaseRecord, CaseStaff } from '../../../utils/anesthesia/types';
import type { LimitTable } from '../../../utils/anesthesia/localAnestheticLimits';
import { CaseLimitCheck } from './LimitCheck';
import { TotalsBlock } from './NowView';
import { BigButton, SectionLabel } from './parts';

const ROLE_LABELS: Record<CaseStaff['role'], string> = {
  surgeon: 'Surgeon',
  anesthesia_provider: 'Anesthesia provider',
  watcher: 'Watching the patient',
};

export const SummaryView: React.FC<{
  anesCase: AnesCase;
  template: CaseTemplate;
  staff: CaseStaff[];
  record: CaseRecord;
  facts: ChartFacts;
  nowMs: number;
  limitTable?: LimitTable | null;
  onStrike: (line: RecordLine) => Promise<void>;
  onSign: () => Promise<void>;
}> = ({ anesCase, template, staff, record, facts, nowMs, limitTable = null, onStrike, onSign }) => {
  const colors = useThemeColors();
  const [strikeTarget, setStrikeTarget] = useState<RecordLine | null>(null);
  const [signOpen, setSignOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signed = anesCase.status === 'signed';
  const missing = missingList({ anesCase, template, record, weightKg: facts.weight?.kg ?? null, nowMs });
  const lines = recordLines(record);
  const skipped = skippedAndNotDone(template, record, anesCase.skippedSteps);

  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.border }];
  const text = [styles.text, { color: colors.text }];
  const muted = [styles.text, { color: colors.textSecondary }];

  const confirmStrike = async () => {
    const target = strikeTarget;
    setStrikeTarget(null);
    if (!target) return;
    try {
      await onStrike(target);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't strike the entry.");
    }
  };

  const confirmSign = async () => {
    setSignOpen(false);
    try {
      await onSign();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't sign the record.");
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} testID="anesthesia-summary-view">
      <View style={box}>
        <Text style={[styles.title, { color: colors.text }]}>{`${facts.initials} · ${anesCase.operation}`}</Text>
        <Text style={text}>{`${formatDay(anesCase.createdAt)} · ${staffingLabel(anesCase.staffingMode)}`}</Text>
        <Text style={text}>{`Technique: ${anesCase.technique}`}</Text>
        <Text style={text}>{`Template: ${template.name} (${DRAFT_LABEL})`}</Text>
        <Text style={text}>{`Weight: ${weightLine(facts.weight, nowMs)}`}</Text>
        <Text style={text}>{facts.allergies}</Text>
        {staff.map((s) => (
          <Text key={s.id} style={text}>{`${ROLE_LABELS[s.role]}: ${s.name}${s.userId ? '' : ' (name typed)'}`}</Text>
        ))}
        {anesCase.noSeparateWatcher ? (
          <Text style={[styles.plain, { color: colors.text, borderColor: colors.borderStrong }]}>{NO_SEPARATE_WATCHER}</Text>
        ) : null}
        <Text style={muted}>{`Charted by ${anesCase.createdByName} on this phone`}</Text>
      </View>

      <View style={box}>
        <Text style={[styles.heading, { color: colors.text }]}>Monitors</Text>
        {MONITORS.map((m) => {
          const state = anesCase.monitors[m.key];
          return (
            <Text key={m.key} style={text}>
              {state.inUse ? `${m.label}: in use` : `${m.label}: not in use (${state.reason || 'no reason given'})`}
            </Text>
          );
        })}
      </View>

      <TotalsBlock record={record} />
      <CaseLimitCheck table={limitTable} doses={record.doses} weightKg={facts.weight?.kg ?? null} />

      <View style={box} testID="anesthesia-missing">
        <Text style={[styles.heading, { color: colors.text }]}>{`Missing (${missing.length})`}</Text>
        {missing.length === 0 ? (
          <Text style={text}>Nothing is missing from the record.</Text>
        ) : (
          missing.map((m) => (
            <Text key={m.key} style={text}>{`• ${m.text}`}</Text>
          ))
        )}
        {skipped.length > 0 ? (
          <Text style={muted}>{`Skipped: ${skipped.map(stepLabel).join(', ')}`}</Text>
        ) : null}
      </View>

      <SectionLabel hint="Oldest first. A struck entry stays on the record.">The record</SectionLabel>
      <View style={box} testID="anesthesia-record-lines">
        {lines.length === 0 ? <Text style={muted}>Nothing charted yet.</Text> : null}
        {lines.map((l) => (
          <View key={`${l.table}-${l.id}`} style={[styles.line, { borderBottomColor: colors.border }]}>
            <View style={styles.lineBody}>
              <Text style={[styles.lineTime, { color: colors.textSecondary }]}>{l.time}</Text>
              <Text
                style={[styles.text, { color: l.struck ? colors.textSecondary : colors.text }, l.struck && styles.struck]}
              >
                {l.text}
              </Text>
              <Text style={[styles.lineBy, { color: colors.textSecondary }]}>
                {l.struckNote ? `${l.by} · ${l.struckNote}` : l.by}
              </Text>
            </View>
            {!l.struck && !signed ? (
              <BigButton label="Strike" variant="outline" compact onPress={() => setStrikeTarget(l)} />
            ) : null}
          </View>
        ))}
      </View>

      {error ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">{error}</Text>
      ) : null}

      {signed ? (
        <View style={box} testID="anesthesia-signed">
          <Text style={[styles.heading, { color: colors.text }]}>Signed on this phone</Text>
          <Text style={text}>
            {`${anesCase.signedByName ?? ''} · ${formatDay(anesCase.signedAt)} ${formatClock(anesCase.signedAt)}`}
          </Text>
          <Text style={muted}>Pretend signature: this prototype sends nothing anywhere.</Text>
        </View>
      ) : (
        <BigButton label="Sign record" onPress={() => setSignOpen(true)} testID="anesthesia-sign-record" />
      )}

      {/* The dialogs lay out their own text: the shared DialogTitle and DialogDescription clip. */}
      <Dialog open={strikeTarget !== null} onOpenChange={(open) => !open && setStrikeTarget(null)}>
        <DialogContent size="md" scrollable={false} onClose={() => setStrikeTarget(null)}>
          <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Strike this entry?</Text>
          <Text style={[styles.dialogEntry, { color: colors.text, borderColor: colors.border }]}>
            {`${strikeTarget?.time ?? ''}\n${strikeTarget?.text ?? ''}`}
          </Text>
          <Text style={[styles.text, { color: colors.text }]}>
            It stays on the record, struck through, with your name and the time. It no longer counts in totals or timers.
          </Text>
          <View style={styles.dialogButtons}>
            <BigButton label="Keep it" variant="outline" compact onPress={() => setStrikeTarget(null)} style={styles.dialogButton} />
            <BigButton label="Strike it" compact onPress={() => void confirmStrike()} style={styles.dialogButton} testID="anesthesia-confirm-strike" />
          </View>
        </DialogContent>
      </Dialog>

      <Dialog open={signOpen} onOpenChange={setSignOpen}>
        <DialogContent size="md" scrollable={false} onClose={() => setSignOpen(false)}>
          <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Sign record</Text>
          <Text style={[styles.text, { color: colors.text }]}>
            {missing.length === 0
              ? 'Nothing is missing.'
              : `${missing.length} thing${missing.length === 1 ? ' is' : 's are'} missing. The record can still be signed.`}
          </Text>
          <Text style={[styles.text, styles.dialogPara, { color: colors.text }]}>
            This is a pretend signature: it marks the case signed on this phone and closes it to new entries.
          </Text>
          <View style={styles.dialogButtons}>
            <BigButton label="Not yet" variant="outline" compact onPress={() => setSignOpen(false)} style={styles.dialogButton} />
            <BigButton label="Sign" compact onPress={() => void confirmSign()} style={styles.dialogButton} testID="anesthesia-confirm-sign" />
          </View>
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  title: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  heading: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.bold,
    marginBottom: 2,
  },
  text: {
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
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lineBody: {
    flex: 1,
  },
  lineTime: {
    fontSize: typography.fontSize.base,
    fontVariant: ['tabular-nums'],
  },
  lineBy: {
    fontSize: typography.fontSize.sm,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  dialogTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    // Room for the dialog's close button at the top right.
    paddingRight: spacing.xxl,
    marginBottom: spacing.md,
  },
  dialogEntry: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  dialogPara: {
    marginTop: spacing.sm,
  },
  dialogButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  dialogButton: {
    flexGrow: 1,
  },
});
