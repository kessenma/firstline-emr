// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/mobile/src/components/patient-chart/anesthesia/HandoffPanel.tsx
// After the case (round 2 of the plan, D8): where the patient went and who took over. One entry
// of the record, opened from the After tab. It works without a connection.
//
// Nothing is chosen for the person. The places are the mission's list (the built-in draft list
// while the mission has none). Who took over is someone from the staff directory on this phone,
// or a typed name, or nobody. A lead of the case's mission carries the label after the name; it
// is a label and decides nothing. The role is kept as typed.
//
// A wrong entry is struck and replaced with this form. On a signed record nothing is struck:
// the new entry is a late entry and is the one in force.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { StaffDirectoryEntry } from '../../../hooks/useAnesthesiaCase';
import { DRAFT_LABEL, backTimed, type MissionDestination } from '@firstline/shared/anesthesia';
import { emptyHandoffDraft, readHandoffDraft, type HandoffDraft } from '../../../utils/anesthesia/handoffForm';
import type { HandoffValue } from '../../../utils/anesthesia/rows';
import { BigButton, ChoiceChips, Notes, Panel, SectionLabel, TimeChoice } from './parts';
import { StaffField } from './StartCaseView';

export const HANDOFF_SIGNED_HINT = 'The record is signed. This is added as a late entry, marked as entered after the signature. Nothing is struck.';

export const HandoffPanel: React.FC<{
  /** The mission's places, or the built-in list. */
  destinations: readonly MissionDestination[];
  /** True while the mission has no list of its own: the built-in one is a draft. */
  destinationsAreDraft: boolean;
  directory: readonly StaffDirectoryEntry[];
  /** A lead's label on the case's mission, or null. A label only. */
  leadOf?: (userId: string | null | undefined) => string | null;
  nowMs: number;
  /** The entry this one replaces, in its own words: it is struck when this one is saved. */
  replacesText?: string | null;
  /** The record is signed: the entry is a late entry. */
  signed?: boolean;
  onClose: () => void;
  onSave: (value: HandoffValue, happenedAtMs: number) => Promise<void>;
}> = ({ destinations, destinationsAreDraft, directory, leadOf, nowMs, replacesText = null, signed = false, onClose, onSave }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<HandoffDraft>(emptyHandoffDraft);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const patch = (p: Partial<HandoffDraft>) => {
    setErrors([]);
    setDraft((d) => ({ ...d, ...p }));
  };
  const input = [styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }];

  const save = async () => {
    const read = readHandoffDraft(draft, destinations);
    if (!read.ok) {
      setErrors(read.errors);
      return;
    }
    setSaving(true);
    try {
      await onSave(read.value, backTimed(nowMs, minutesAgo));
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "Couldn't save."]);
      setSaving(false);
    }
  };

  return (
    <Panel
      title="After the case"
      onClose={onClose}
      testID="anesthesia-handoff-panel"
      footer={
        <>
          <Notes lines={errors} tone="error" />
          <BigButton label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} disabled={saving} testID="anesthesia-handoff-save" />
        </>
      }
    >
      {signed ? (
        <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-handoff-signed">{HANDOFF_SIGNED_HINT}</Text>
      ) : replacesText ? (
        <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-handoff-replaces">
          {`This replaces the entry you are striking: ${replacesText} Both stay on the record.`}
        </Text>
      ) : null}

      <SectionLabel hint={destinationsAreDraft ? `${DRAFT_LABEL}: the list of places.` : "Your mission's list."}>Where did the patient go?</SectionLabel>
      <ChoiceChips
        labelPrefix="Went to"
        options={destinations.map((d) => ({ value: d.key, label: d.label }))}
        value={draft.wentTo ?? ''}
        onChange={(key) => patch({ wentTo: key })}
      />
      <TextInput
        style={[input, styles.note]}
        value={draft.note}
        onChangeText={(t) => patch({ note: t })}
        placeholder="Anything to add about the place (optional)"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Note about where the patient went"
        multiline
        textAlignVertical="top"
      />

      <SectionLabel hint="Pick someone from the staff directory, or type a name. Leave it empty when nobody took over.">Who took over?</SectionLabel>
      <StaffField label="Who took over" value={draft.receiver} onChange={(p) => patch({ receiver: p })} directory={directory} labelOf={leadOf} />
      <TextInput
        style={input}
        value={draft.role}
        onChangeText={(t) => patch({ role: t })}
        placeholder="Their role, as you would say it (optional)"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Role of the person who took over"
        autoCorrect={false}
      />

      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.md,
    minHeight: 48,
    marginTop: spacing.sm,
  },
  note: {
    minHeight: 72,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
});
