// apps/mobile/src/components/patient-chart/anesthesia/DosePanel.tsx
// A dose that was given: drug (from the template's buttons, the drug list, or free text),
// strength as typed, dose and unit, route, and when (now, or Earlier…).
//
// It records and adds up, nothing more (plan D9, F22):
// - The dose field always starts empty. No placeholder, button or hint suggests a number.
// - It shows the running total for the drug and, when the chart has a weight, the typed dose
//   divided by that weight. Neither is compared with anything and neither changes colour.
// - The unit is saved as chosen. Milligrams and micrograms are never converted.
//
// With `readBack` (the watcher's screen, plan D4) the dose is first shown large with
// "Read it back", and is saved only on Confirm.
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import {
  DRAFT_LABEL,
  DRUG_LIST,
  ROUTES,
  UNITS,
  drugByKey,
  templateDrugs,
  type CaseTemplate,
} from '../../../utils/anesthesia/catalog';
import { weightKgText } from '../../../utils/anesthesia/chartFacts';
import { backTimed, formatClock, isoAt } from '../../../utils/anesthesia/clock';
import { doseDraftFor, doseDraftTyped, emptyDoseDraft, readDose, type DoseDraft } from '../../../utils/anesthesia/forms';
import { padNumber, pressPad, type PadKey } from '../../../utils/anesthesia/rounds';
import type { DoseValue } from '../../../utils/anesthesia/rows';
import { doseText } from '../../../utils/anesthesia/summary';
import { perKgText, totalForDrug } from '../../../utils/anesthesia/totals';
import type { CaseRecord } from '../../../utils/anesthesia/types';
import { BigButton, ChoiceChips, Keypad, Notes, Panel, SectionLabel, TimeChoice } from './parts';

export const DosePanel: React.FC<{
  template: CaseTemplate;
  record: CaseRecord;
  facts: ChartFacts;
  nowMs: number;
  /** Drug picked before opening (a planned-drug button on the watcher's screen). */
  initialDrugKey?: string | null;
  /** The watcher's flow: show the dose large, read it back, then Confirm. */
  readBack?: boolean;
  /** Mode 2: who calls the doses out (the surgeon). */
  calledOutBy?: string | null;
  onClose: () => void;
  onSave: (value: DoseValue, happenedAtMs: number) => Promise<void>;
}> = ({ template, record, facts, nowMs, initialDrugKey, readBack = false, calledOutBy, onClose, onSave }) => {
  const colors = useThemeColors();
  const buttons = useMemo(() => templateDrugs(template), [template]);
  const [draft, setDraft] = useState<DoseDraft>(() => {
    const def = drugByKey(initialDrugKey);
    return def ? doseDraftFor(def) : emptyDoseDraft();
  });
  const [showList, setShowList] = useState(false);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The dose waiting for read-back, with the time it was called. */
  const [pending, setPending] = useState<{ value: DoseValue; atMs: number } | null>(null);

  const def = drugByKey(draft.drugKey);
  const typedDose = padNumber(draft.dose);
  const weightKg = facts.weight?.kg ?? null;
  const perKg = perKgText(typedDose, draft.unit, weightKg);
  const hasDrug = (def?.name ?? draft.drug).trim() !== '';
  const total = hasDrug ? totalForDrug(record.doses, { drug: def?.name ?? draft.drug, drugKey: draft.drugKey }) : '';

  const press = (key: PadKey) => {
    setError(null);
    setDraft((d) => ({ ...d, dose: pressPad(d.dose, key, true, 8) }));
  };

  const pick = (key: string) => {
    const picked = drugByKey(key);
    if (!picked) return;
    setError(null);
    // A new drug starts a new form: its usual unit and route, and an empty dose.
    setDraft(doseDraftFor(picked));
  };

  const commit = async (value: DoseValue, atMs: number) => {
    setSaving(true);
    try {
      await onSave(value, atMs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the dose.");
      setSaving(false);
    }
  };

  const submit = () => {
    const read = readDose(draft);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    const atMs = backTimed(nowMs, minutesAgo);
    if (readBack) {
      setPending({ value: { ...read.value, calledOutBy: calledOutBy ?? null, readBack: true }, atMs });
      return;
    }
    void commit(read.value, atMs);
  };

  if (pending) {
    return (
      <Panel title="Read it back" onClose={() => setPending(null)} testID="anesthesia-read-back">
        <View style={[styles.readBack, { borderColor: colors.text, backgroundColor: colors.surface }]}>
          <Text style={[styles.readBackText, { color: colors.text }]} testID="anesthesia-read-back-text">
            {doseText(pending.value)}
          </Text>
          {pending.value.strength ? (
            <Text style={[styles.readBackSub, { color: colors.text }]}>{`strength ${pending.value.strength}`}</Text>
          ) : null}
          <Text style={[styles.readBackSub, { color: colors.textSecondary }]}>{`at ${formatClock(isoAt(pending.atMs))}`}</Text>
        </View>
        <Text style={[styles.readBackHelp, { color: colors.text }]}>
          Read it back aloud. Confirm once the person who called it agrees.
        </Text>
        <Notes lines={error ? [error] : []} tone="error" />
        <View style={styles.readBackButtons}>
          <BigButton
            label={saving ? 'Saving…' : 'Confirm'}
            onPress={() => void commit(pending.value, pending.atMs)}
            disabled={saving}
            style={styles.confirm}
            testID="anesthesia-confirm-dose"
          />
          <BigButton label="Change" variant="outline" onPress={() => setPending(null)} disabled={saving} />
        </View>
      </Panel>
    );
  }

  return (
    <Panel
      title="Dose"
      onClose={onClose}
      testID="anesthesia-dose-panel"
      footer={
        <BigButton
          label={readBack ? 'Next: read it back' : saving ? 'Saving…' : 'Save dose'}
          onPress={submit}
          disabled={saving}
          testID="anesthesia-save-dose"
        />
      }
    >
      <SectionLabel hint={`From the template. ${DRAFT_LABEL}.`}>Drug</SectionLabel>
      <ChoiceChips
        labelPrefix="Drug"
        options={buttons.map((d) => ({ value: d.key, label: d.name }))}
        value={draft.drugKey ?? ''}
        onChange={pick}
      />
      <BigButton
        label={showList ? 'Hide the drug list' : 'Drug list…'}
        variant="ghost"
        compact
        onPress={() => setShowList(!showList)}
      />
      {showList ? (
        <ChoiceChips
          labelPrefix="Drug list"
          options={DRUG_LIST.map((d) => ({ value: d.key, label: d.name }))}
          value={draft.drugKey ?? ''}
          onChange={pick}
        />
      ) : null}
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        value={draft.drugKey ? '' : draft.drug}
        onChangeText={(t) => {
          setError(null);
          setDraft((d) => doseDraftTyped(t, d));
        }}
        placeholder="Or type a drug"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Or type a drug"
        autoCorrect={false}
      />

      {def?.antibiotic ? (
        <TextInput
          style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
          value={draft.which}
          onChangeText={(t) => setDraft((d) => ({ ...d, which: t }))}
          placeholder="Which antibiotic"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Which antibiotic"
          autoCorrect={false}
        />
      ) : null}

      <SectionLabel hint="Kept exactly as typed.">Strength (optional)</SectionLabel>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        value={draft.strength}
        onChangeText={(t) => setDraft((d) => ({ ...d, strength: t }))}
        placeholder="As written on the vial"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Strength"
        autoCorrect={false}
      />

      <SectionLabel>Dose</SectionLabel>
      <View style={[styles.doseBox, { borderColor: colors.text, backgroundColor: colors.surface }]}>
        {/* The drug's name stays beside the number, wherever the form is scrolled to. */}
        <Text style={[styles.doseDrug, { color: colors.text }]} testID="anesthesia-dose-drug">
          {hasDrug ? (def ? (def.antibiotic && draft.which.trim() ? `${def.name}: ${draft.which.trim()}` : def.name) : draft.drug.trim()) : 'No drug chosen'}
        </Text>
        <Text style={[styles.doseValue, { color: colors.text }]} testID="anesthesia-dose-value">
          {draft.dose || '_'}
        </Text>
        <Text style={[styles.doseUnit, { color: colors.text }]}>{draft.unit}</Text>
      </View>
      <View style={styles.sums} testID="anesthesia-dose-sums">
        {hasDrug ? (
          <Text style={[styles.sumLine, { color: colors.text }]}>
            {total ? `Total so far: ${total}` : 'Total so far: none charted'}
          </Text>
        ) : null}
        {perKg ? (
          <Text style={[styles.sumLine, { color: colors.text }]}>
            {`This dose: ${perKg} (chart weight ${weightKgText(weightKg ?? 0)})`}
          </Text>
        ) : weightKg === null ? (
          <Text style={[styles.sumLine, { color: colors.textSecondary }]}>No weight on the chart: per kg is not shown.</Text>
        ) : null}
      </View>
      <Keypad onKey={press} decimals />

      <SectionLabel hint="Saved as chosen. Never converted.">Unit</SectionLabel>
      <ChoiceChips
        labelPrefix="Unit"
        options={UNITS.map((u) => ({ value: u, label: u }))}
        value={draft.unit}
        onChange={(u) => setDraft((d) => ({ ...d, unit: u }))}
      />

      <SectionLabel>Route</SectionLabel>
      <ChoiceChips
        labelPrefix="Route"
        options={ROUTES.map((r) => ({ value: r, label: r }))}
        value={draft.route}
        onChange={(r) => setDraft((d) => ({ ...d, route: r }))}
      />

      <Notes lines={error ? [error] : []} tone="error" />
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
  doseBox: {
    borderWidth: 2,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: spacing.sm,
    minHeight: 60,
  },
  doseDrug: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
  doseValue: {
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  doseUnit: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.medium,
  },
  sums: {
    marginTop: spacing.sm,
    gap: 2,
  },
  sumLine: {
    fontSize: typography.fontSize.md,
  },
  readBack: {
    borderWidth: 3,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginTop: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  readBackText: {
    fontSize: typography.fontSize.massive,
    fontWeight: typography.fontWeight.extrabold,
    textAlign: 'center',
  },
  readBackSub: {
    fontSize: typography.fontSize.xl,
    textAlign: 'center',
  },
  readBackHelp: {
    fontSize: typography.fontSize.lg,
    marginTop: spacing.base,
    textAlign: 'center',
  },
  readBackButtons: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  confirm: {
    minHeight: 84,
  },
});
