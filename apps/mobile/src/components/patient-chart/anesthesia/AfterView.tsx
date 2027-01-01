// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx
// The After tab (plan Phase 3, phone part): what the case looks like once "Anesthesia end" is
// charted. The handover summary for recovery, rounds on a slower timer, and a short note with
// "any complication? yes / no". Signing is on the Summary.
//
// The slower timer is a line of text. Nothing here sounds, and no reading is judged.
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { DRAFT_LABEL, formatClock, lastReadingLine, type CaseRecord } from '@firstline/shared/anesthesia';
import {
  RECOVERY_ROUND_INTERVAL_MIN,
  afterView,
  emptyRecoveryNote,
  handoverSummary,
  readRecoveryNote,
  recoveryDetailShown,
  recoveryRoundLine,
  type RecoveryNoteDraft,
} from '../../../utils/anesthesia/after';
import type { PhoneCase, PhoneEvent } from '../../../utils/anesthesia/rows';
import { active } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { BigButton, ChoiceChips, Notes, SectionLabel, useUnsavedBack } from './parts';
import { EmergencyManualEntry } from './EmergencyManualEntry';
import { KeyboardForm } from './KeyboardForm';

export const AfterView: React.FC<{
  anesCase: PhoneCase;
  record: CaseRecord;
  afterNotes: readonly PhoneEvent[];
  nowMs: number;
  /** False while someone else charts, for a read-only account, or once the record is signed. */
  canChart: boolean;
  onRound: () => void;
  onSaveNote: (detail: string) => Promise<void>;
  onOpenSummary: () => void;
  /** Leaves the case screen. Android's Back asks before it drops a note that is typed but not saved. */
  onLeave?: () => void;
  /**
   * The note being typed, kept by the case screen: it is still there after a round is charted
   * from this tab or another tab was looked at. Without these two the view keeps it itself, and
   * it is gone when the view is.
   */
  noteDraft?: RecoveryNoteDraft;
  onNoteDraft?: (next: RecoveryNoteDraft) => void;
}> = ({ anesCase, record, afterNotes, nowMs, canChart, onRound, onSaveNote, onOpenSummary, onLeave, noteDraft, onNoteDraft }) => {
  const colors = useThemeColors();
  const [ownDraft, setOwnDraft] = useState<RecoveryNoteDraft>(emptyRecoveryNote);
  const draft = noteDraft ?? ownDraft;
  const setDraft = onNoteDraft ?? setOwnDraft;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The box holding the note's field and its Save button. */
  const noteBox = useRef<View>(null);
  useUnsavedBack(draft.text.trim() !== '' || draft.complication !== null, onLeave);

  const view = afterView(record, nowMs);
  const summary = handoverSummary({ operation: anesCase.operation, technique: anesCase.technique, record });
  const notes = active(afterNotes);
  const signed = anesCase.status === 'signed';
  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.border }];
  const text = [styles.text, { color: colors.text }];
  const muted = [styles.text, { color: colors.textSecondary }];

  const save = async () => {
    const read = readRecoveryNote(draft);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setSaving(true);
    try {
      await onSaveNote(read.detail);
      setDraft(emptyRecoveryNote());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    // The note's field and its Save button stay in sight above the keyboard (KeyboardForm).
    <KeyboardForm contentContainerStyle={styles.content} revealRef={noteBox} testID="anesthesia-after-view">
      <EmergencyManualEntry row testID="anesthesia-after-emergency-manual" />
      <SectionLabel hint="What was done and what was given, as charted. Read it out at handover.">
        Handover to recovery
      </SectionLabel>
      <View style={box} testID="anesthesia-after-handover">
        {summary.map((line) => (
          <Text key={line} style={text}>{line}</Text>
        ))}
      </View>

      <SectionLabel hint={t('A round every {RECOVERY_ROUND_INTERVAL_MIN} minutes. {DRAFT_LABEL}.', { RECOVERY_ROUND_INTERVAL_MIN, DRAFT_LABEL: recordWord(DRAFT_LABEL) })}>Rounds in recovery</SectionLabel>
      <View style={box} testID="anesthesia-after-rounds">
        {!signed && recoveryRoundLine(view) ? (
          <Text style={[styles.timer, { color: colors.text }]} testID="anesthesia-after-next-round">{recoveryRoundLine(view)}</Text>
        ) : null}
        {view.rounds.length === 0 ? (
          <Text style={muted}>No round since anesthesia end.</Text>
        ) : (
          view.rounds.map((r) => (
            <Text key={r.id} style={text}>{`${formatClock(r.happenedAt)}  ${lastReadingLine(r, screenReader())}`}</Text>
          ))
        )}
        {canChart && !signed ? <BigButton label="Round" onPress={onRound} testID="anesthesia-after-round" /> : null}
      </View>

      <SectionLabel>Note after the case</SectionLabel>
      {notes.length > 0 ? (
        <View style={box} testID="anesthesia-after-notes">
          {notes.map((n) => (
            <Text key={n.id} style={text}>{`${formatClock(n.happenedAt)}  ${recoveryDetailShown(n.detail)} (${n.authorName})`}</Text>
          ))}
        </View>
      ) : null}
      {canChart && !signed ? (
        <View style={box} ref={noteBox}>
          <Text style={[styles.text, styles.strong, { color: colors.text }]}>Any complication?</Text>
          <ChoiceChips
            labelPrefix="Any complication"
            options={[
              { value: 'no', label: recordWord('No') },
              { value: 'yes', label: recordWord('Yes') },
            ]}
            value={draft.complication ?? ''}
            onChange={(v) => {
              setError(null);
              setDraft({ ...draft, complication: v === 'yes' ? 'yes' : 'no' });
            }}
          />
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
            value={draft.text}
            onChangeText={(typed) => {
              setError(null);
              setDraft({ ...draft, text: typed });
            }}
            placeholder={draft.complication === 'yes' ? 'What was it?' : 'Anything to add (optional)'}
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Note after the case"
            multiline
            textAlignVertical="top"
          />
          <Notes lines={error ? [error] : []} tone="error" />
          <BigButton
            label={saving ? 'Saving…' : notes.length > 0 ? 'Add another note' : 'Save note'}
            variant={notes.length > 0 ? 'outline' : 'default'}
            onPress={() => void save()}
            disabled={saving}
            testID="anesthesia-after-save-note"
          />
        </View>
      ) : notes.length === 0 ? (
        <Text style={muted}>No note after the case.</Text>
      ) : null}

      <BigButton
        label={signed ? 'Open the summary' : 'Go to the summary to sign'}
        variant="outline"
        onPress={onOpenSummary}
        testID="anesthesia-after-open-summary"
      />
    </KeyboardForm>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.sm,
    paddingBottom: spacing.huge,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  strong: {
    fontWeight: typography.fontWeight.semibold,
  },
  timer: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    fontSize: typography.fontSize.md,
    minHeight: 72,
  },
});
