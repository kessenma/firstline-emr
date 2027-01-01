// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// apps/mobile/src/components/patient-chart/anesthesia/assessment/AssessmentFormView.tsx
// The assessment before anesthesia as a form on the phone: the web chart's form
// (AssessmentForm.tsx) drawn for a phone. Its items, their order, their choices and every word
// come from @firstline/shared/anesthesia (webAssessment.ts); the phone adds only how a fasting
// time is typed (utils/anesthesia/assessment.ts).
//
// The words are drawn in the language the app is set to. What is saved is not: a picked choice
// is saved as the list's own value, and what a person typed is saved and shown as typed.
//
// It records what a person picked or typed. Nothing is picked when the form opens, nothing is
// worked out from an answer, nothing is coloured or ordered by one, and a picked answer is put
// back by tapping it again. Weight and allergies are shown from the chart and never copied in.
// A correction starts from what was written, as on the web.
//
// One scrolling page: nothing stays fixed on screen, and Save is at the end of the form.
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  AIRWAY_ITEMS,
  ASA_CLASS_OPTIONS,
  ASA_EMERGENCY_LABEL,
  HISTORY_ITEMS,
  HISTORY_SIGNS,
  NOT_READY_LABEL,
  READY_LABEL,
  TECHNIQUES,
  asaChoiceLabel,
  assessmentDraftFrom,
  assessmentDraftLine,
  assessmentOpenLabel,
  assessmentWeightLine,
  assessmentWords,
  emptyAssessmentDraft,
  historyAnswerLabel,
  withHistoryAnswer,
  type AnesthesiaAssessmentRow,
  type AssessmentDraft,
} from '@firstline/shared/anesthesia';
import type { I18n } from '@firstline/shared/i18n';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { scrollsUpright } from '../../../../i18n/neverMirrors';
import { recordWord, said, screenReader } from '../../../../utils/anesthesia/reader';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import {
  FASTING_DATE_HINT,
  FASTING_DATE_LABEL,
  FASTING_TIME_HINT,
  FASTING_TIME_LABEL,
  FASTING_TODAY,
  FASTING_YESTERDAY,
  dayInput,
  fastingInput,
  fastingParts,
  fastingReadBack,
  readyUnpickedNote,
  typedClock,
  typedDay,
} from '../../../../utils/anesthesia/assessment';
import { BigButton, ChoiceChips, Notes, useFormBack, type Colors } from '../parts';

// The value is what the form keeps; the label is drawn in the screen's language.
const READY_CHOICES = [
  { value: 'yes', label: READY_LABEL },
  { value: 'no', label: NOT_READY_LABEL },
] as const;

export type AssessmentSaveResult = { ok: true } | { ok: false; errors: string[] };

export interface AssessmentFormViewProps {
  /** The assessment being corrected, or null for a first one. */
  replaces: AnesthesiaAssessmentRow | null;
  /** The chart's weight and allergies as sentences: shown, never copied into the assessment. */
  weightLine: string;
  allergyLine: string;
  onSave: (draft: AssessmentDraft) => Promise<AssessmentSaveResult>;
  onCancel: () => void;
}

/** How far the system keyboard covers the page on Android (iOS moves the page by itself). */
function useAndroidKeyboardRoom(): number {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', (e) => setRoom(e.endCoordinates?.height ?? 0));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setRoom(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return room;
}

const Group: React.FC<{ title: string; hint?: string; colors: Colors; children: React.ReactNode; testID?: string }> = ({
  title,
  hint,
  colors,
  children,
  testID,
}) => (
  <View style={[styles.group, { borderColor: colors.border }]} testID={testID}>
    <Text style={[styles.groupTitle, { color: colors.text }]} accessibilityRole="header">
      {title}
    </Text>
    {hint ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text> : null}
    {children}
  </View>
);

/** A tick: "Emergency (E)", "Consent noted". Off until tapped. */
const Tick: React.FC<{ label: string; checked: boolean; onChange: (next: boolean) => void; colors: Colors; testID?: string }> = ({
  label,
  checked,
  onChange,
  colors,
  testID,
}) => (
  <TouchableOpacity
    onPress={() => onChange(!checked)}
    style={styles.tick}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    accessibilityLabel={label}
    testID={testID}
  >
    <View style={[styles.tickBox, { borderColor: colors.borderStrong, backgroundColor: checked ? colors.text : 'transparent' }]}>
      {checked ? <Text style={[styles.tickMark, { color: colors.background }]}>{'✓'}</Text> : null}
    </View>
    <Text style={[styles.itemLabel, { color: colors.text }]}>{label}</Text>
  </TouchableOpacity>
);

const Field: React.FC<{
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  colors: Colors;
  multiline?: boolean;
  testID?: string;
}> = ({ label, value, onChangeText, colors, multiline, testID }) => (
  <View style={styles.field}>
    <Text style={[styles.itemLabel, { color: colors.text }]}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      multiline={multiline}
      style={[
        styles.input,
        multiline && styles.inputMultiline,
        { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface },
      ]}
      accessibilityLabel={label}
      testID={testID}
    />
  </View>
);

/** One fasting time: a typed day and a typed time. Empty until a person types or taps a day. */
const FastingField: React.FC<{
  label: string;
  day: string;
  clock: string;
  onChange: (day: string, clock: string) => void;
  colors: Colors;
  /** Who reads the time read back under the fields. */
  reader: I18n;
  testID: string;
}> = ({ label, day, clock, onChange, colors, reader, testID }) => {
  const readBack = fastingReadBack(day, clock, reader);
  const dateLabel = said(FASTING_DATE_LABEL);
  const timeLabel = said(FASTING_TIME_LABEL);
  const today = said(FASTING_TODAY);
  const yesterday = said(FASTING_YESTERDAY);
  const input = { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface };
  return (
    <View style={styles.field} testID={testID}>
      <Text style={[styles.itemLabel, { color: colors.text }]}>{label}</Text>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>{dateLabel}</Text>
      <TextInput
        value={day}
        onChangeText={(typed) => onChange(typedDay(typed), clock)}
        placeholder={FASTING_DATE_HINT}
        placeholderTextColor={colors.placeholder}
        keyboardType="number-pad"
        maxLength={10}
        style={[styles.input, input]}
        accessibilityLabel={`${label}: ${dateLabel}`}
        testID={`${testID}-day`}
      />
      <View style={styles.row}>
        <BigButton label={today} variant="outline" compact onPress={() => onChange(dayInput(Date.now()), clock)} spokenLabel={`${label}: ${today}`} testID={`${testID}-today`} />
        <BigButton
          label={yesterday}
          variant="outline"
          compact
          onPress={() => onChange(dayInput(Date.now(), 1), clock)}
          spokenLabel={`${label}: ${yesterday}`}
          testID={`${testID}-yesterday`}
        />
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>{timeLabel}</Text>
      <TextInput
        value={clock}
        onChangeText={(typed) => onChange(day, typedClock(typed))}
        placeholder={FASTING_TIME_HINT}
        placeholderTextColor={colors.placeholder}
        keyboardType="number-pad"
        maxLength={5}
        style={[styles.input, input]}
        accessibilityLabel={`${label}: ${timeLabel}`}
        testID={`${testID}-clock`}
      />
      {readBack ? (
        <Text style={[styles.hint, { color: colors.text }]} testID={`${testID}-read-back`}>
          {readBack}
        </Text>
      ) : null}
    </View>
  );
};

export const AssessmentFormView: React.FC<AssessmentFormViewProps> = ({ replaces, weightLine, allergyLine, onSave, onCancel }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<AssessmentDraft>(() => (replaces ? assessmentDraftFrom(replaces) : emptyAssessmentDraft()));
  // A first assessment opens with neither Ready nor Not ready picked. A correction shows what
  // the assessment it starts from says, as on the web.
  const [readyPicked, setReadyPicked] = useState<boolean>(!!replaces);
  const [solids, setSolids] = useState(() => fastingParts(draft.lastSolidsAt));
  const [fluids, setFluids] = useState(() => fastingParts(draft.lastClearFluidsAt));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const touched = useRef(false);
  const keyboardRoom = useAndroidKeyboardRoom();
  useFormBack(onCancel, touched);
  // The shared words, in the language of this screen.
  const reader = screenReader();
  const W = assessmentWords(reader);
  // Right to left, a scroll view is kept upright and its content set right to left again (i18n/neverMirrors.ts).
  const upright = scrollsUpright();

  // A message about what was missing goes away once the form changes; the next save checks again.
  const changed = () => {
    touched.current = true;
    setErrors((e) => (e.length > 0 ? [] : e));
  };
  const set = <K extends keyof AssessmentDraft>(key: K, value: AssessmentDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    changed();
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setErrors([]);
    try {
      const result = await onSave({
        ...draft,
        lastSolidsAt: fastingInput(solids.day, solids.clock),
        lastClearFluidsAt: fastingInput(fluids.day, fluids.clock),
      });
      if (!result.ok) setErrors(result.errors);
    } catch (e) {
      setErrors([e instanceof Error && e.message ? e.message : W.saveFailed]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={upright ? [styles.scroll, upright.outer] : styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + keyboardRoom }, upright?.inner]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      testID="assessment-form"
    >
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="assessment-form-title">
          {assessmentOpenLabel(!!replaces, reader)}
        </Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{assessmentDraftLine(reader)}</Text>
        {replaces ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{W.correctionKeeps}</Text> : null}
      </View>

      <Group title={W.fromChart} colors={colors} testID="assessment-chart-facts">
        <Text style={[styles.itemLabel, { color: colors.text }]}>{assessmentWeightLine(weightLine, reader)}</Text>
        <Text style={[styles.itemLabel, { color: colors.text }]}>{allergyLine}</Text>
      </Group>

      <Group title={W.asa} colors={colors} testID="assessment-asa">
        <ChoiceChips
          options={ASA_CLASS_OPTIONS.map((o) => ({ value: String(o.value), label: asaChoiceLabel(o, reader) }))}
          value={draft.asaClass === null ? '' : String(draft.asaClass)}
          onChange={(v) => set('asaClass', draft.asaClass === Number(v) ? null : Number(v))}
          labelPrefix={W.asa}
        />
        <Tick label={recordWord(ASA_EMERGENCY_LABEL)} checked={draft.asaEmergency} onChange={(v) => set('asaEmergency', v)} colors={colors} testID="assessment-asa-emergency" />
      </Group>

      <Group title={W.airway} colors={colors} testID="assessment-airway">
        {AIRWAY_ITEMS.map((item) => (
          <View key={item.key} style={styles.field} testID={`assessment-airway-${item.key}`}>
            <Text style={[styles.itemLabel, { color: colors.text }]}>{recordWord(item.label)}</Text>
            <ChoiceChips
              options={item.options.map((o) => ({ value: o.value, label: recordWord(o.label) }))}
              value={draft.airway[item.key] ?? ''}
              onChange={(v) => {
                const next = { ...draft.airway };
                if (next[item.key] === v) delete next[item.key];
                else next[item.key] = v;
                set('airway', next);
              }}
              labelPrefix={recordWord(item.label)}
            />
          </View>
        ))}
        <Field label={W.airwayNote} value={draft.airwayNote} onChangeText={(typed) => set('airwayNote', typed)} colors={colors} multiline testID="assessment-airway-note" />
      </Group>

      <Group title={W.fasting} colors={colors} testID="assessment-fasting">
        <FastingField
          label={W.lastSolids}
          day={solids.day}
          clock={solids.clock}
          onChange={(day, clock) => {
            setSolids({ day, clock });
            changed();
          }}
          colors={colors}
          reader={reader}
          testID="assessment-last-solids"
        />
        <FastingField
          label={W.lastClearFluids}
          day={fluids.day}
          clock={fluids.clock}
          onChange={(day, clock) => {
            setFluids({ day, clock });
            changed();
          }}
          colors={colors}
          reader={reader}
          testID="assessment-last-fluids"
        />
      </Group>

      <Group title={W.history} hint={W.historyHint} colors={colors} testID="assessment-history">
        {HISTORY_ITEMS.map((item) => (
          <View key={item.key} style={styles.historyRow} testID={`assessment-history-${item.key}`}>
            <Text style={[styles.itemLabel, styles.historyLabel, { color: colors.text }]}>{recordWord(item.label)}</Text>
            <View style={styles.signs}>
              {HISTORY_SIGNS.map((h) => {
                const on = draft.history[item.key] === h.answer;
                return (
                  <TouchableOpacity
                    key={h.answer}
                    onPress={() => set('history', withHistoryAnswer(draft.history, item.key, h.answer))}
                    style={[styles.sign, { borderColor: on ? colors.text : colors.borderStrong, backgroundColor: on ? colors.text : 'transparent' }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={historyAnswerLabel(item.label, h.answer, reader)}
                  >
                    <Text style={[styles.signText, { color: on ? colors.background : colors.text }]}>{h.sign}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
        <Field label={W.historyNote} value={draft.historyNote} onChangeText={(typed) => set('historyNote', typed)} colors={colors} multiline testID="assessment-history-note" />
      </Group>

      <Group title={W.plan} colors={colors} testID="assessment-plan">
        <View style={styles.field}>
          <Text style={[styles.itemLabel, { color: colors.text }]}>{W.technique}</Text>
          <ChoiceChips
            // The technique is kept as the list's own English; only the chip's label is drawn in the language.
            options={TECHNIQUES.map((technique) => ({ value: technique, label: recordWord(technique) }))}
            value={draft.technique}
            onChange={(v) => set('technique', draft.technique === v ? '' : v)}
            labelPrefix={W.technique}
          />
        </View>
        <Field label={W.planNote} value={draft.planNote} onChangeText={(typed) => set('planNote', typed)} colors={colors} testID="assessment-plan-note" />
        <Tick label={W.consent} checked={draft.consentNoted} onChange={(v) => set('consentNoted', v)} colors={colors} testID="assessment-consent" />
        <Field label={W.note} value={draft.note} onChangeText={(typed) => set('note', typed)} colors={colors} multiline testID="assessment-note" />
      </Group>

      <Group title={W.readyQuestion} colors={colors} testID="assessment-ready">
        <ChoiceChips
          options={READY_CHOICES.map((c) => ({ value: c.value, label: recordWord(c.label) }))}
          value={readyPicked ? (draft.ready ? 'yes' : 'no') : ''}
          onChange={(v) => {
            setReadyPicked(true);
            set('ready', v === 'yes');
          }}
          labelPrefix={W.readyQuestion}
        />
        {readyPicked ? null : (
          <Text style={[styles.hint, { color: colors.textSecondary }]} testID="assessment-ready-unpicked">
            {readyUnpickedNote()}
          </Text>
        )}
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{W.readyKept}</Text>
      </Group>

      <Notes lines={errors} tone="error" testID="assessment-form-errors" />

      <View style={styles.actions}>
        <BigButton label={replaces ? W.saveCorrection : W.saveNew} onPress={submit} disabled={saving} testID="assessment-save" />
        <BigButton label={W.cancel} variant="outline" onPress={onCancel} disabled={saving} testID="assessment-cancel" />
      </View>
    </ScrollView>
  );
};

const line = (size: number) => Math.round(size * 1.25);

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.base,
    gap: spacing.base,
  },
  head: {
    gap: spacing.xs,
  },
  title: {
    fontSize: typography.fontSize.xl,
    lineHeight: line(typography.fontSize.xl),
    fontWeight: typography.fontWeight.bold,
  },
  group: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  groupTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
  },
  hint: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  itemLabel: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
  },
  field: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.md,
  },
  inputMultiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  tick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
  },
  tickBox: {
    width: 28,
    height: 28,
    borderWidth: 1.5,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickMark: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.bold,
  },
  historyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  historyLabel: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
  signs: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sign: {
    width: 56,
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signText: {
    fontSize: typography.fontSize.xl,
    lineHeight: line(typography.fontSize.xl),
    fontWeight: typography.fontWeight.semibold,
  },
  actions: {
    gap: spacing.sm,
  },
});
