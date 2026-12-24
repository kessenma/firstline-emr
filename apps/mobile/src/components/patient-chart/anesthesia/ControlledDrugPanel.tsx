// apps/mobile/src/components/patient-chart/anesthesia/ControlledDrugPanel.tsx
// One line of the controlled-drug log (plan D18): the amount drawn up, the amount wasted, and
// who witnessed the waste. "Given" is not on this form: it is added up from the doses on the
// record, so it is never typed twice.
//
// Nothing is filled in for the person. Picking a drug sets its usual unit only.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { StaffDirectoryEntry } from '../../../hooks/useAnesthesiaCase';
import { DRAFT_LABEL, UNITS } from '@firstline/shared/anesthesia';
import {
  controlledLineText,
  emptyControlledDraft,
  readControlledDraft,
  type ControlledDrugDraft,
  type ControlledLine,
} from '../../../utils/anesthesia/controlledDrugs';
import { CONTROLLED_MARKS_NOTE, type AnesthesiaLists } from '../../../utils/anesthesia/lists';
import type { ControlledDrugValue } from '../../../utils/anesthesia/rows';
import { t } from '@firstline/shared/i18n';
import { keepTyping } from '../../../i18n/typedNumbers';
import { recordWord, said } from '../../../utils/anesthesia/reader';
import { BigButton, ChoiceChips, Notes, Panel, SectionLabel } from './parts';
import { StaffField } from './StartCaseView';

const OTHER = '__other__';

export const ControlledDrugPanel: React.FC<{
  lists: AnesthesiaLists;
  /** The log so far, so the person sees what "given" already adds up to. */
  lines: readonly ControlledLine[];
  directory: readonly StaffDirectoryEntry[];
  onClose: () => void;
  onSave: (value: ControlledDrugValue) => Promise<void>;
}> = ({ lists, lines, directory, onClose, onSave }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<ControlledDrugDraft>(emptyControlledDraft);
  const [other, setOther] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const marked = lists.drugs.filter((d) => d.controlled);
  const patch = (next: Partial<ControlledDrugDraft>) => {
    setErrors([]);
    setDraft((d) => ({ ...d, ...next }));
  };
  const line = lines.find((l) => (draft.drugKey ? l.drugKey === draft.drugKey : l.drug === draft.drug.trim()) && (draft.unit === '' || l.unit === draft.unit));
  const input = [styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }];

  const pick = (key: string) => {
    if (key === OTHER) {
      setOther(true);
      patch({ drugKey: null, drug: '', unit: '' });
      return;
    }
    const def = marked.find((d) => d.key === key);
    if (!def) return;
    setOther(false);
    patch({ drugKey: def.key, drug: def.name, unit: def.unit });
  };

  const save = async () => {
    const read = readControlledDraft(draft);
    if (!read.ok) {
      setErrors(read.errors);
      return;
    }
    setSaving(true);
    try {
      await onSave(read.value);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "Couldn't save the entry."]);
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Controlled drug log"
      onClose={onClose}
      testID="anesthesia-controlled-panel"
      footer={
        <>
          <Notes lines={errors} tone="error" />
          <BigButton label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} testID="anesthesia-save-controlled" />
        </>
      }
    >
      <SectionLabel hint={`${said(CONTROLLED_MARKS_NOTE)}${lists.builtInDrugs ? ` ${recordWord(DRAFT_LABEL)}.` : ''}`}>Drug</SectionLabel>
      <ChoiceChips
        labelPrefix="Controlled drug"
        options={[...marked.map((d) => ({ value: d.key, label: d.name })), { value: OTHER, label: t('Another drug…') }]}
        value={other ? OTHER : draft.drugKey ?? ''}
        onChange={pick}
      />
      {other ? (
        <TextInput
          style={input}
          value={draft.drug}
          onChangeText={(typed) => patch({ drug: typed })}
          placeholder="Drug name"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Drug name"
          autoCorrect={false}
        />
      ) : null}

      {line ? (
        <View style={[styles.sofar, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="anesthesia-controlled-so-far">
          <Text style={[styles.text, { color: colors.textSecondary }]}>So far on this record</Text>
          <Text style={[styles.text, { color: colors.text }]}>{controlledLineText(line)}</Text>
        </View>
      ) : null}

      <SectionLabel>Unit</SectionLabel>
      <ChoiceChips labelPrefix="Unit" options={UNITS.map((u) => ({ value: u, label: u }))} value={draft.unit} onChange={(u) => patch({ unit: u })} />

      <SectionLabel hint="Fill in one or both. Leave a field empty if it is not what you are recording now.">Amounts</SectionLabel>
      <Text style={[styles.label, { color: colors.text }]}>Drawn up</Text>
      <TextInput
        style={input}
        value={draft.drawnUp}
        onChangeText={(t) => patch({ drawnUp: keepTyping(t) })}
        keyboardType="decimal-pad"
        placeholder="Amount drawn up"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Amount drawn up"
        testID="anesthesia-controlled-drawn-up"
      />
      <Text style={[styles.label, { color: colors.text }]}>Wasted</Text>
      <TextInput
        style={input}
        value={draft.wasted}
        onChangeText={(t) => patch({ wasted: keepTyping(t) })}
        keyboardType="decimal-pad"
        placeholder="Amount wasted"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Amount wasted"
        testID="anesthesia-controlled-wasted"
      />

      <SectionLabel hint="Who saw the waste. Pick someone from the staff directory, or type a name.">Witness</SectionLabel>
      <StaffField label="Witness" value={draft.witness} onChange={(p) => patch({ witness: p })} directory={directory} />
    </Panel>
  );
};

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 52,
    fontSize: typography.fontSize.lg,
  },
  label: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  sofar: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.sm,
    gap: 2,
  },
});
