// apps/mobile/src/components/my-cases/ClearingPlanSheet.tsx
// The plan written when a triage account marks a patient Pre-Op / Cleared (Q41; contract:
// Round 2, Clearing plan), as on the web dashboard: the planned operation and minutes, both
// optional. Suggest a plan uses them when the scheduling assistant says so. "Suggest operation"
// belongs to MedGemma, an optional local model: greyed out with a link to what it does (Q39).
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { isTriage } from '@firstline/shared/user';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { saveClearingPlan } from '../../services/myCasesApi';
import { MedGemmaButton } from './MedGemmaButton';
import { BodyText, PanelModal, SmallButton } from './parts';
import { t } from '@firstline/shared/i18n';

export const CLEARED_STATUS = 'Pre-Op / Cleared';

/** May this account mark a patient cleared (the dashboard's own rule): triage. */
export const canClear = (accountType: unknown): boolean => isTriage(accountType);

export interface ClearingTarget {
  patientId: string;
  /** Initials, never the full name. */
  label: string;
}

const lh = (n: number) => Math.round(n * 1.25);

/** Whole minutes from 1 to 1440, or null for an empty field; NaN when it isn't that. */
export function minutesOfText(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 1 && n <= 1440 ? n : Number.NaN;
}

export const ClearingPlanSheet: React.FC<{ target: ClearingTarget | null; onClose: () => void }> = ({ target, onClose }) => {
  const colors = useThemeColors();
  const [operation, setOperation] = useState('');
  const [minutes, setMinutes] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOperation('');
    setMinutes('');
  }, [target?.patientId]);
  const m = minutesOfText(minutes);
  const bad = Number.isNaN(m);
  const save = async () => {
    if (!target) return;
    setBusy(true);
    const res = await saveClearingPlan(target.patientId, { plannedOperation: operation.trim() || null, plannedMinutes: bad ? null : m });
    setBusy(false);
    if (res.ok) {
      Alert.alert('Plan saved', `${target.label}: used when the theatre list is planned.`);
      onClose();
    } else {
      Alert.alert('Plan not saved', res.error ?? 'Try again.');
    }
  };
  return (
    <PanelModal
      visible={!!target}
      title={t('Cleared: {target}', { target: target?.label ?? '' })}
      subtitle="Planned operation and minutes"
      onClose={onClose}
      testID="clearing-plan"
      footer={
        <View style={styles.row}>
          <SmallButton label="Skip" onPress={onClose} testID="clearing-plan-skip" />
          <SmallButton
            label={busy ? 'Saving…' : 'Save plan'}
            tone="filled"
            disabled={busy || bad || (!operation.trim() && m === null)}
            onPress={() => void save()}
            testID="clearing-plan-save"
          />
        </View>
      }
    >
      <BodyText>What operation is planned, and about how long? Both optional; the theatre list planners use them.</BodyText>
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.text }]}>Planned operation</Text>
        <TextInput
          value={operation}
          onChangeText={setOperation}
          maxLength={500}
          placeholder="e.g. Cleft lip repair"
          placeholderTextColor={colors.placeholder}
          accessibilityLabel="Planned operation"
          testID="clearing-plan-operation"
          style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        />
      </View>
      <View style={styles.field}>
        <Text style={[styles.label, { color: colors.text }]}>Minutes</Text>
        <TextInput
          value={minutes}
          onChangeText={setMinutes}
          keyboardType="number-pad"
          accessibilityLabel="Minutes"
          testID="clearing-plan-minutes"
          style={[styles.input, styles.short, { color: colors.text, borderColor: bad ? colors.destructive : colors.borderStrong, backgroundColor: colors.surface }]}
        />
        {bad ? <Text style={[styles.small, { color: colors.errorText }]}>Whole minutes from 1 to 1440.</Text> : null}
      </View>
      <MedGemmaButton label="Suggest operation" testID="clearing-plan-medgemma" />
    </PanelModal>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end' },
  field: { gap: 4 },
  label: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  input: { borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 44, fontSize: typography.fontSize.md },
  short: { width: 120 },
  small: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
});
