// apps/mobile/src/components/patient-chart/anesthesia/ChartingParts.tsx
// Who is charting (plan D2): the bar that says someone else is charting and offers "Take over
// charting", the question before taking over, and the handover screen.
//
// One person charts a case on one device at a time. The server never refuses a second writer;
// it records a take-over. So this phone holds back: while someone else charts, the case is
// read-only here, and taking over is a deliberate tap that the record keeps.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Dialog, DialogContent } from '../../ui/Dialog';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { StaffDirectoryEntry } from '../../../hooks/useAnesthesiaCase';
import type { ChartingView } from '../../../utils/anesthesia/charting';
import type { RunningNow } from '../../../utils/anesthesia/running';
import type { StaffPick } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { BigButton, BulletLine, Notes, Panel, SectionLabel } from './parts';
import { StaffField } from './StartCaseView';

/** Shown under the tabs while this phone is not the one charting. */
export const ChartingBar: React.FC<{
  charting: ChartingView;
  /** The server's own sentence for the latest take-over ("B took over charting from A"). */
  takeOverLine?: string | null;
  /** False for an account that may only read the record. */
  canTakeOver: boolean;
  onTakeOver: () => void;
}> = ({ charting, takeOverLine, canTakeOver, onTakeOver }) => {
  const colors = useThemeColors();
  if (charting.state !== 'other' && charting.state !== 'nobody') return null;
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderStrong }]}
      accessibilityRole="alert"
      testID="anesthesia-charting-bar"
    >
      <Text style={[styles.barTitle, { color: colors.text }]}>{charting.line}</Text>
      {takeOverLine ? <Text style={[styles.barText, { color: colors.text }]}>{takeOverLine}</Text> : null}
      <Text style={[styles.barText, { color: colors.textSecondary }]}>
        {charting.state === 'nobody'
          ? 'You can read it here. Take charting to add to it.'
          : 'One person charts at a time. You can read the record here; to add to it, take charting over.'}
      </Text>
      {canTakeOver ? (
        <BigButton
          label={charting.state === 'nobody' ? 'Start charting' : 'Take over charting'}
          variant="outline"
          compact
          onPress={onTakeOver}
          testID="anesthesia-take-over"
        />
      ) : null}
    </View>
  );
};

/**
 * Whose name new entries carry while a person without an account charts on this phone's sign-in
 * (utils/anesthesia/charting.ts, chartingAsLine). It comes from the case, not from what was
 * tapped a moment ago, so it is there for as long as that person charts, also after the app was
 * closed and opened again. A plain line: nothing to tap, no colour that means anything.
 */
export const ChartingAsBar: React.FC<{ line: string | null }> = ({ line }) => {
  const colors = useThemeColors();
  if (!line) return null;
  return (
    <View
      style={[styles.bar, styles.asBar, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderStrong }]}
      accessibilityRole="text"
      testID="anesthesia-charting-as"
    >
      <Text style={[styles.barText, styles.asText, { color: colors.text }]}>{line}</Text>
    </View>
  );
};

/** One question before taking over. The dialog lays out its own text (the shared title clips). */
export const TakeOverDialog: React.FC<{
  open: boolean;
  holderName: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, holderName, onCancel, onConfirm }) => {
  const colors = useThemeColors();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent size="md" scrollable={false} onClose={onCancel}>
        <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Take over charting?</Text>
        <Text style={[styles.dialogText, { color: colors.text }]}>
          {t('{name} is charting this case. If you take over, this phone charts from now on and the record says who took over and when.', { name: holderName ?? t('Someone else') })}
        </Text>
        <Text style={[styles.dialogText, styles.dialogPara, { color: colors.text }]}>
          Tell them first if you can: what they chart after this still reaches the record, as theirs.
        </Text>
        <View style={styles.dialogButtons}>
          <BigButton label="Not now" variant="outline" compact onPress={onCancel} style={styles.dialogButton} />
          <BigButton label="Take over charting" compact onPress={onConfirm} style={styles.dialogButton} testID="anesthesia-confirm-take-over" />
        </View>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Handover between providers: what is running, then who takes over. Saving writes one change of
 * the case; the server records it as one event with both names and the time.
 */
export const HandoverPanel: React.FC<{
  running: RunningNow;
  directory: readonly StaffDirectoryEntry[];
  /** The person charting now, so they are not offered as the incoming person. */
  currentName: string | null;
  onClose: () => void;
  onHandOver: (incoming: StaffPick) => Promise<void>;
}> = ({ running, directory, currentName, onClose, onHandOver }) => {
  const colors = useThemeColors();
  const [incoming, setIncoming] = useState<StaffPick | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const others = directory.filter((d) => d.name !== currentName);
  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.border }];

  const save = async () => {
    if (!incoming || incoming.name.trim() === '') {
      setError('Say who takes over.');
      return;
    }
    setSaving(true);
    try {
      await onHandOver({ userId: incoming.userId, name: incoming.name.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the handover.");
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Hand over charting"
      onClose={onClose}
      testID="anesthesia-handover-panel"
      footer={
        <>
          <Notes lines={error ? [error] : []} tone="error" />
          <BigButton label={saving ? 'Saving…' : 'Hand over'} onPress={() => void save()} disabled={saving} testID="anesthesia-hand-over" />
        </>
      }
    >
      <SectionLabel hint="Read it through together before you hand over.">What is running</SectionLabel>
      <View style={box} testID="anesthesia-handover-running">
        {running.now.map((line) => (
          <Text key={line} style={[styles.line, { color: colors.text }]}>{line}</Text>
        ))}
      </View>

      <SectionLabel>Open reminders</SectionLabel>
      <View style={box}>
        {running.reminders.length === 0 ? (
          <Text style={[styles.line, { color: colors.textSecondary }]}>None.</Text>
        ) : (
          running.reminders.map((line) => (
            <BulletLine key={line} style={[styles.line, { color: colors.text }]}>{line}</BulletLine>
          ))
        )}
      </View>

      {running.totals.length > 0 ? (
        <>
          <SectionLabel>Totals so far</SectionLabel>
          <View style={box}>
            {running.totals.map((line) => (
              <Text key={line} style={[styles.line, { color: colors.text }]}>{line}</Text>
            ))}
          </View>
        </>
      ) : null}

      <SectionLabel hint="Pick someone from the staff directory, or type the name of a person without an account.">
        Who takes over?
      </SectionLabel>
      <StaffField
        label="Who takes over charting"
        value={incoming}
        onChange={(p) => {
          setError(null);
          setIncoming(p);
        }}
        directory={others}
      />
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        The record gets one entry: who handed charting to whom, and when.
      </Text>
    </Panel>
  );
};

const styles = StyleSheet.create({
  bar: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  barTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  barText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  asBar: {
    paddingVertical: spacing.sm,
  },
  asText: {
    fontWeight: typography.fontWeight.semibold,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.sm,
  },
  dialogTitle: {
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
    paddingRight: spacing.xxl,
    marginBottom: spacing.md,
  },
  dialogText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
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
