// apps/mobile/src/components/admin/setupChecklist/SetupChecklistCard.tsx
// "Getting your server ready": shown above the admin sections until every step
// is done or an admin hides it. Mirrors the web dashboard's checklist
// (apps/web/components/adminDashboard/setup-checklist/SetupChecklistView.tsx).
import React from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CheckCircle2, Circle, ExternalLink, RefreshCw, X } from 'lucide-react-native';
import { isManualStep, type SetupStep } from '@firstline/shared/admin';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { getBaseUrl } from '../../../config';
import { Button } from '../../ui';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import {
  finishedToggleText,
  progressText,
  showAgainText,
  stepDestination,
  tickedText,
} from '../../../utils/setupChecklist';
import type { SetupChecklistViewModel } from '../../../viewModels/admin/useSetupChecklistViewModel';

function StepRow({
  step,
  saving,
  onOpen,
  onTick,
  onUntick,
}: {
  step: SetupStep;
  saving: boolean;
  onOpen: (s: SetupStep) => void;
  onTick: (s: SetupStep) => void;
  onUntick: (s: SetupStep) => void;
}) {
  const colors = useThemeColors();
  const dest = stepDestination(step, getBaseUrl());
  const ticked = tickedText(step);
  return (
    <View style={[styles.row, { borderTopColor: colors.border }]}>
      <View style={styles.rowMain}>
        {step.done ? (
          <CheckCircle2 size={20} color={colors.success} accessibilityLabel="Done" />
        ) : (
          <Circle size={20} color={colors.textSecondary} accessibilityLabel="Not done" />
        )}
        <View style={styles.rowText}>
          <Text style={[styles.stepTitle, { color: step.done ? colors.textSecondary : colors.text }]}>
            {step.title}
          </Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{step.detail}</Text>
          {ticked && <Text style={[styles.tiny, { color: colors.textSecondary }]}>{ticked}</Text>}
        </View>
      </View>
      <View style={styles.rowButtons}>
        {!step.done && (
          <Button variant="outline" size="sm" onPress={() => onOpen(step)}>
            <Text style={[styles.small, { color: colors.text }]}>{step.action}</Text>
            {dest.type === 'url' && (
              <ExternalLink size={13} color={colors.textSecondary} style={styles.iconAfter} />
            )}
          </Button>
        )}
        {step.manual && !step.done && (
          <Button size="sm" disabled={saving} onPress={() => onTick(step)}>
            Mark done
          </Button>
        )}
        {step.manual && step.done && (
          <Button variant="ghost" size="sm" disabled={saving} onPress={() => onUntick(step)}>
            Undo
          </Button>
        )}
      </View>
    </View>
  );
}

export function SetupChecklistCard({
  vm,
  onOpenSection,
}: {
  vm: SetupChecklistViewModel;
  /** Opens one of the app's admin sections. */
  onOpenSection: (id: string) => void;
}) {
  const colors = useThemeColors();
  if (vm.isLoading || !vm.data || !vm.data.visible) return null;
  const { doneCount, total } = vm.data;

  const open = (step: SetupStep) => {
    const dest = stepDestination(step, getBaseUrl());
    if (dest.type === 'section') onOpenSection(dest.id);
    else Linking.openURL(dest.url).catch(() => {});
  };
  const tick = (step: SetupStep) => {
    if (isManualStep(step.id)) void vm.act({ action: 'tick', step: step.id });
  };
  const untick = (step: SetupStep) => {
    if (isManualStep(step.id)) void vm.act({ action: 'untick', step: step.id });
  };

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityLabel="Getting your server ready"
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            Getting your server ready
          </Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{progressText(vm.data)}</Text>
        </View>
        <TouchableOpacity
          onPress={() => void vm.refetch()}
          disabled={vm.isFetching}
          accessibilityRole="button"
          accessibilityLabel="Check again"
          style={styles.iconButton}
        >
          {vm.isFetching ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <RefreshCw size={18} color={colors.textSecondary} />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void vm.act({ action: 'hide' })}
          disabled={vm.isSaving}
          accessibilityRole="button"
          accessibilityLabel="Hide the checklist"
          accessibilityHint="Bring it back from the link at the bottom of this screen"
          style={styles.iconButton}
        >
          <X size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View
        style={[styles.track, { backgroundColor: colors.border }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: total, now: doneCount }}
      >
        <View style={[styles.fill, { backgroundColor: colors.success, width: `${(doneCount / total) * 100}%` }]} />
      </View>

      {vm.error && <Text style={[styles.small, { color: colors.error }]}>{vm.error}</Text>}

      {vm.todo.map(s => (
        <StepRow key={s.id} step={s} saving={vm.isSaving} onOpen={open} onTick={tick} onUntick={untick} />
      ))}
      {vm.showDone &&
        vm.done.map(s => (
          <StepRow key={s.id} step={s} saving={vm.isSaving} onOpen={open} onTick={tick} onUntick={untick} />
        ))}
      {vm.done.length > 0 && (
        <TouchableOpacity onPress={() => vm.setShowDone(!vm.showDone)} accessibilityRole="button">
          <Text style={[styles.link, { color: colors.textSecondary }]}>
            {finishedToggleText(vm.showDone, vm.done.length)}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** "Open Coolify" at the top of the admin screen, when the server knows Coolify's address. */
export function OpenCoolifyRow({ vm }: { vm: SetupChecklistViewModel }) {
  const colors = useThemeColors();
  const c = vm.coolify;
  if (!c) return null;
  return (
    <View style={styles.coolifyRow}>
      <Button variant="outline" size="sm" onPress={() => Linking.openURL(c.resource ?? c.dashboard).catch(() => {})}>
        <Text style={[styles.small, { color: colors.text }]}>Open Coolify</Text>
        <ExternalLink size={13} color={colors.textSecondary} style={styles.iconAfter} />
      </Button>
      <Text style={[styles.tiny, styles.coolifyNote, { color: colors.textSecondary }]}>
        {c.https
          ? 'Server settings, deploys and logs.'
          : 'Server settings, deploys and logs. No HTTPS address yet: see Secure Coolify.'}
      </Text>
    </View>
  );
}

/** At the end of the admin screen when the checklist is hidden or finished. */
export function SetupChecklistShowAgain({ vm }: { vm: SetupChecklistViewModel }) {
  const colors = useThemeColors();
  if (!vm.data || vm.data.visible) return null;
  return (
    <TouchableOpacity
      onPress={() => void vm.act({ action: 'show' })}
      disabled={vm.isSaving}
      accessibilityRole="button"
      style={styles.showAgain}
    >
      <Text style={[styles.link, { color: colors.textSecondary }]}>{showAgainText(vm.data)}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.base,
    marginBottom: spacing.base,
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: typography.fontSize.lg, fontWeight: '600' },
  iconButton: { padding: spacing.xs, minWidth: 34, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: spacing.xs },
  fill: { height: '100%', borderRadius: 3 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: spacing.sm },
  rowMain: { flexDirection: 'row', gap: spacing.sm },
  rowText: { flex: 1, gap: 2 },
  rowButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingLeft: 28 },
  stepTitle: { fontSize: typography.fontSize.base, fontWeight: '500' },
  small: { fontSize: typography.fontSize.sm },
  tiny: { fontSize: typography.fontSize.xs },
  iconAfter: { marginLeft: 4 },
  link: { fontSize: typography.fontSize.sm, textDecorationLine: 'underline', paddingVertical: spacing.xs },
  showAgain: { alignSelf: 'center', marginTop: spacing.base },
  coolifyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  coolifyNote: { flex: 1 },
});
