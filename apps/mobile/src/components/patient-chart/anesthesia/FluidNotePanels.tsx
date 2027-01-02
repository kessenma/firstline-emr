// apps/mobile/src/components/patient-chart/anesthesia/FluidNotePanels.tsx
// Two short forms of the "now" view: Fluid / loss (fluid in, blood product, blood loss, urine,
// with running totals) and Note (free text with a time).
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { FLUID_KINDS } from '@firstline/shared/anesthesia';
import { backTimed } from '@firstline/shared/anesthesia';
import { readFluid, readNote } from '@firstline/shared/anesthesia';
import { pressPad, type PadKey } from '@firstline/shared/anesthesia';
import { fluidTotals, formatAmount } from '@firstline/shared/anesthesia';
import type { CaseRecord, FluidKind } from '@firstline/shared/anesthesia';
import { msg, t } from '@firstline/shared/i18n';
import { keepsLtr } from '../../../i18n/neverMirrors';
import { strictText } from '../../../i18n/typedNumbers';
import { recordValue, recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { BigButton, ChoiceChips, Keypad, Notes, Panel, SectionLabel, TimeChoice } from './parts';

/** The pad's field in a refusal sentence (i18n/typedNumbers.ts). */
const VOLUME_FIELD = msg('Volume');

export const FluidPanel: React.FC<{
  record: CaseRecord;
  nowMs: number;
  onClose: () => void;
  onSave: (value: { kind: FluidKind; volumeMl: number; label: string | null }, happenedAtMs: number) => Promise<void>;
}> = ({ record, nowMs, onClose, onSave }) => {
  const colors = useThemeColors();
  const [kind, setKind] = useState<FluidKind | null>(null);
  const [volume, setVolume] = useState('');
  const [label, setLabel] = useState('');
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const totals = fluidTotals(record.fluids);
  /** What the number pad types into: kept in sight while its keys are pressed. */
  const typing = useRef<View>(null);

  const press = (key: PadKey) => {
    setError(null);
    setVolume((v) => pressPad(v, key, false, 5));
  };

  const save = async () => {
    // Read strictly first (i18n/typedNumbers.ts). The pad types no point here, so this only
    // matters if that changes.
    const typed = strictText(VOLUME_FIELD, volume);
    if (!typed.ok) {
      setError(typed.error);
      return;
    }
    const read = readFluid(kind, typed.text, label, screenReader());
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setSaving(true);
    try {
      await onSave(read.value, backTimed(nowMs, minutesAgo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Fluid / loss"
      onClose={onClose}
      testID="anesthesia-fluid-panel"
      // The pad is part of the footer, as on the dose form: never half out of sight above Save.
      pad={<Keypad onKey={press} decimals={false} compact />}
      typingRef={typing}
      typingError={error}
      footer={<BigButton label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} testID="anesthesia-save-fluid" />}
    >
      <SectionLabel>What</SectionLabel>
      <ChoiceChips
        labelPrefix="Kind"
        options={FLUID_KINDS.map((k) => ({ value: k.key, label: recordWord(k.label) }))}
        value={kind}
        onChange={(k) => {
          setError(null);
          setKind(k);
        }}
      />

      <View ref={typing} collapsable={false}>
        {/* Why it did not save, right above the volume: the body scrolls here when it appears. */}
        <Notes lines={error ? [error] : []} tone="error" />
        <SectionLabel>Volume</SectionLabel>
        <View style={[styles.valueBox, { borderColor: colors.text, backgroundColor: colors.surface }, keepsLtr()]}>
          <Text style={[styles.value, { color: colors.text }]} testID="anesthesia-fluid-volume">{volume || '_'}</Text>
          <Text style={[styles.unit, { color: colors.text }]}>ml</Text>
        </View>
      </View>

      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        value={label}
        onChangeText={setLabel}
        placeholder="Which fluid or product (optional)"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Which fluid or product"
        autoCorrect={false}
      />

      <SectionLabel>Totals so far</SectionLabel>
      <View testID="anesthesia-fluid-totals">
        {FLUID_KINDS.map((k) => (
          <Text key={k.key} style={[styles.totalLine, { color: colors.text }]}>
            {`${recordWord(k.total)}: ${recordValue(`${formatAmount(totals[k.key])} ml`)}`}
          </Text>
        ))}
      </View>

      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

export const NotePanel: React.FC<{
  nowMs: number;
  /** "Late note" on a signed record, "Note" otherwise. */
  title?: string;
  /** A line above the field, for a late note or a correction. */
  hint?: string;
  onClose: () => void;
  onSave: (text: string, happenedAtMs: number) => Promise<void>;
}> = ({ nowMs, title = t('Note'), hint, onClose, onSave }) => {
  const colors = useThemeColors();
  const [text, setText] = useState('');
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const read = readNote(text, screenReader());
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setSaving(true);
    try {
      await onSave(read.value, backTimed(nowMs, minutesAgo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the note.");
      setSaving(false);
    }
  };

  return (
    <Panel
      title={title}
      onClose={onClose}
      testID="anesthesia-note-panel"
      footer={<BigButton label={saving ? 'Saving…' : 'Save note'} onPress={() => void save()} disabled={saving} testID="anesthesia-save-note" />}
    >
      <SectionLabel hint={hint}>What happened</SectionLabel>
      <TextInput
        style={[styles.input, styles.noteInput, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        value={text}
        onChangeText={(t) => {
          setError(null);
          setText(t);
        }}
        placeholder="Type the note"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Note"
        multiline
        textAlignVertical="top"
      />
      <Notes lines={error ? [error] : []} tone="error" />
      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

const styles = StyleSheet.create({
  valueBox: {
    borderWidth: 2,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    minHeight: 60,
  },
  value: {
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  unit: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.medium,
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.md,
    minHeight: 48,
    marginTop: spacing.md,
  },
  noteInput: {
    minHeight: 140,
    marginTop: 0,
  },
  totalLine: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
});
