// apps/mobile/src/components/patient-chart/anesthesia/StartCaseView.tsx
// "Start a case" (plan D3, D4, D7): the operation, how the case is staffed, who is on it, the
// technique, a template, and which monitors are in use.
//
// Nothing is chosen for the person: every chip starts unselected and every monitor needs its
// own answer. A monitor that isn't in use takes a short reason. In a surgeon-led case the form
// asks "Who is watching the patient?"; naming the operating surgeon is allowed and the record
// then says "No separate person watching" (Kyle's decision on Q4).
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts, StaffDirectoryEntry } from '../../../hooks/useAnesthesiaCase';
import {
  DRAFT_LABEL,
  MONITORS,
  MONITOR_REASONS,
  NO_SEPARATE_WATCHER,
  STAFFING_MODES,
  TECHNIQUES,
  TEMPLATES,
} from '@firstline/shared/anesthesia';
import { weightLine } from '../../../utils/anesthesia/chartFacts';
import {
  emptyStartDraft,
  filterStaff,
  hasNoSeparateWatcher,
  validateStart,
  type MonitorAnswer,
  type StaffPick,
  type StartCaseDraft,
  type StartCaseValue,
} from '@firstline/shared/anesthesia';
import type { MonitorKey, StaffingMode } from '@firstline/shared/anesthesia';
import { BUILT_IN_LISTS, type AnesthesiaLists } from '../../../utils/anesthesia/lists';
import { BigButton, ChoiceChips, Notes, Panel, SectionLabel } from './parts';

/**
 * `validateStart` knows only the built-in templates. A template of the organization's own list
 * is checked here, and the rest of the form by the shared rules.
 */
export function validateStartWith(
  draft: StartCaseDraft,
  lists: Pick<AnesthesiaLists, 'templates'>,
): ReturnType<typeof validateStart> {
  const known = lists.templates.some((t) => t.key === draft.templateKey);
  const result = validateStart({ ...draft, templateKey: known ? TEMPLATES[0].key : '' });
  return result.ok ? { ok: true, value: { ...result.value, templateKey: draft.templateKey } } : result;
}

type Colors = ReturnType<typeof useThemeColors>;

const inputStyle = (colors: Colors) => [
  styles.input,
  { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface },
];

/** One person: type a name, or tap someone from the staff directory. */
export const StaffField: React.FC<{
  label: string;
  value: StaffPick | null;
  onChange: (pick: StaffPick | null) => void;
  directory: readonly StaffDirectoryEntry[];
  /** Extra one-tap choices shown before the directory (the operating surgeon as the watcher). */
  extra?: { label: string; pick: StaffPick }[];
  /** Words shown after a person's name in the list (a lead's label). They change nothing that is saved. */
  labelOf?: (userId: string | null | undefined) => string | null;
}> = ({ label, value, onChange, directory, extra, labelOf }) => {
  const colors = useThemeColors();
  const typed = value?.name ?? '';
  const picked = !!value?.userId;
  const matches = picked ? [] : filterStaff(directory, typed).slice(0, 4);
  return (
    <View style={styles.staffField}>
      <TextInput
        style={inputStyle(colors)}
        value={typed}
        onChangeText={(t) => onChange(t === '' ? null : { userId: null, name: t })}
        placeholder="Type a name, or pick below"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="words"
      />
      {picked ? (
        <Text style={[styles.small, { color: colors.textSecondary }]}>From the staff directory.</Text>
      ) : null}
      <View style={styles.staffChoices}>
        {(extra ?? []).map((e) => (
          <BigButton key={e.label} label={e.label} variant="outline" compact onPress={() => onChange(e.pick)} />
        ))}
        {matches.map((m) => (
          <BigButton
            key={m.userId}
            label={labelOf?.(m.userId) ? `${m.name} (${labelOf(m.userId)})` : m.name}
            variant="outline"
            compact
            onPress={() => onChange({ userId: m.userId, name: m.name })}
          />
        ))}
      </View>
    </View>
  );
};

export const StartCaseView: React.FC<{
  facts: ChartFacts;
  nowMs: number;
  directory: readonly StaffDirectoryEntry[];
  /** The organization's templates, or the built-in ones while it has none. */
  lists?: AnesthesiaLists;
  onCancel: () => void;
  onStart: (value: StartCaseValue) => Promise<void>;
}> = ({ facts, nowMs, directory, lists = BUILT_IN_LISTS, onCancel, onStart }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<StartCaseDraft>(emptyStartDraft);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const patch = (p: Partial<StartCaseDraft>) => {
    setErrors([]);
    setDraft((d) => ({ ...d, ...p }));
  };
  const setMonitor = (key: MonitorKey, p: Partial<{ answer: MonitorAnswer; reason: string }>) => {
    setErrors([]);
    setDraft((d) => ({ ...d, monitors: { ...d.monitors, [key]: { ...d.monitors[key], ...p } } }));
  };

  const start = async () => {
    const result = validateStartWith(draft, lists);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      await onStart(result.value);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "Couldn't start the case."]);
      setSaving(false);
    }
  };

  const mode = draft.staffingMode;
  const surgeonNamed = !!draft.surgeon && draft.surgeon.name.trim() !== '';

  return (
    <Panel
      title="Start a case"
      onClose={onCancel}
      testID="anesthesia-start-case"
      footer={
        <>
          {/* Short here, so the form stays in view; the full list is at the end of the form. */}
          <Notes
            lines={errors.length > 1 ? [`${errors.length} things are still needed. They are listed at the end of the form.`] : errors}
            tone="error"
          />
          <BigButton label={saving ? 'Starting…' : 'Start the case'} onPress={() => void start()} disabled={saving} testID="anesthesia-start-button" />
        </>
      }
    >
      <View style={[styles.patient, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={[styles.patientMain, { color: colors.text }]}>{`${facts.initials} · ${weightLine(facts.weight, nowMs)}`}</Text>
        <Text style={[styles.body, { color: colors.text }]}>{facts.allergies}</Text>
        <Text style={[styles.small, { color: colors.textSecondary }]}>From the chart. Change them on the chart, not here.</Text>
      </View>

      <SectionLabel>Operation</SectionLabel>
      <TextInput
        style={inputStyle(colors)}
        value={draft.operation}
        onChangeText={(t) => patch({ operation: t })}
        placeholder="What is being done"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Operation"
      />

      <SectionLabel>How is the case staffed?</SectionLabel>
      <ChoiceChips<StaffingMode>
        labelPrefix="Staffing"
        options={STAFFING_MODES.map((m) => ({ value: m.key, label: m.label }))}
        value={mode}
        onChange={(m) => patch({ staffingMode: m })}
      />
      {mode ? (
        <Text style={[styles.small, { color: colors.textSecondary }]}>{STAFFING_MODES.find((m) => m.key === mode)?.help}</Text>
      ) : null}

      <SectionLabel>Surgeon</SectionLabel>
      <StaffField label="Surgeon" value={draft.surgeon} onChange={(p) => patch({ surgeon: p })} directory={directory} />

      {mode === 'provider' ? (
        <>
          <SectionLabel>Anesthesia provider</SectionLabel>
          <StaffField label="Anesthesia provider" value={draft.provider} onChange={(p) => patch({ provider: p })} directory={directory} />
        </>
      ) : null}

      {mode === 'surgeon_led' ? (
        <>
          <SectionLabel hint="Someone other than the operating surgeon, if there is anyone.">
            Who is watching the patient?
          </SectionLabel>
          <StaffField
            label="Who is watching the patient"
            value={draft.watcher}
            onChange={(p) => patch({ watcher: p })}
            directory={directory}
            extra={surgeonNamed && draft.surgeon ? [{ label: 'The operating surgeon', pick: draft.surgeon }] : []}
          />
          {hasNoSeparateWatcher(draft) ? (
            <Text
              style={[styles.plain, { color: colors.text, borderColor: colors.borderStrong }]}
              testID="anesthesia-no-separate-watcher"
            >
              {`The record will say: ${NO_SEPARATE_WATCHER}`}
            </Text>
          ) : null}
        </>
      ) : null}

      <SectionLabel>Technique</SectionLabel>
      <ChoiceChips
        labelPrefix="Technique"
        options={TECHNIQUES.map((t) => ({ value: t, label: t }))}
        value={draft.technique}
        onChange={(t) => patch({ technique: t })}
      />

      <SectionLabel
        hint={`Sets the order of steps and the drug buttons. It charts nothing.${lists.builtInTemplates ? ` ${DRAFT_LABEL}.` : ''}`}
      >
        Template
      </SectionLabel>
      <ChoiceChips
        labelPrefix="Template"
        options={lists.templates.map((t) => ({ value: t.key, label: t.name }))}
        value={draft.templateKey}
        onChange={(k) => patch({ templateKey: k })}
      />

      <SectionLabel hint="Say for each one. A monitor that isn't in use takes a short reason.">Monitors</SectionLabel>
      {MONITORS.map((m) => {
        const state = draft.monitors[m.key];
        return (
          <View key={m.key} style={[styles.monitor, { borderColor: colors.border }]}>
            <Text style={[styles.monitorLabel, { color: colors.text }]}>{m.label}</Text>
            <ChoiceChips<'in_use' | 'not_in_use'>
              labelPrefix={m.label}
              options={[
                { value: 'in_use', label: 'In use' },
                { value: 'not_in_use', label: 'Not in use' },
              ]}
              value={state.answer}
              onChange={(a) => setMonitor(m.key, { answer: a, reason: a === 'in_use' ? '' : state.reason })}
            />
            {state.answer === 'not_in_use' ? (
              <>
                <ChoiceChips
                  labelPrefix={`${m.label} reason`}
                  options={MONITOR_REASONS.map((r) => ({ value: r, label: r }))}
                  value={state.reason}
                  onChange={(r) => setMonitor(m.key, { reason: r })}
                />
                <TextInput
                  style={inputStyle(colors)}
                  value={state.reason}
                  onChangeText={(t) => setMonitor(m.key, { reason: t })}
                  placeholder="Or type the reason"
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel={`${m.label}: reason it is not in use`}
                />
              </>
            ) : null}
          </View>
        );
      })}
      {errors.length > 1 ? <Notes lines={errors} tone="error" testID="anesthesia-start-errors" /> : null}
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
  },
  patient: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: 2,
  },
  patientMain: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  body: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.xs,
  },
  staffField: {
    gap: spacing.xs,
  },
  staffChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  plain: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  monitor: {
    borderTopWidth: 1,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  monitorLabel: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
});
