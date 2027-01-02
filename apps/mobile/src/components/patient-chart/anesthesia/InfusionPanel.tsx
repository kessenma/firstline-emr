// Docs: https://docs.firstline.care/clinicians/anesthesia/drips/
// apps/mobile/src/components/patient-chart/anesthesia/InfusionPanel.tsx
// A drip (round 2 of the plan, D7): its start, a change of its rate, and its stop. Three forms
// in one file, each one entry of the record. They work without a connection, like the dose form.
//
// THE APP NEVER PROPOSES A DOSE, A RATE OR A TOTAL (utils/anesthesia/dripForm.ts):
// - Every number field starts empty. No placeholder, button or hint suggests a number, and
//   there is no list of usual rates.
// - A start has no unit and no route chosen. Picking a drug fills in nothing but its name.
// - A rate and a total are saved as typed, in the unit chosen or typed. Nothing is converted
//   and nothing typed is rounded.
//
// The stop form always lists each rate and how long it ran. One number can be worked out, and
// only there: with the mission's setting on ("show a worked-out figure", off unless a lead
// switched it on) the form shows what the rates and times add up to, with its working, beside
// the empty total field. It is saved only when the person taps "Use this"; the entry then says
// `taken`. With the setting off no figure exists on this screen at all. For a rate that is not a
// plain amount per hour or per minute (a rate per kg, a typed unit) there is none either, and
// one sentence says so.
//
// The number pad is part of the footer, above the button that saves, as in the dose form.
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import {
  DRAFT_LABEL,
  ROUTES,
  backTimed,
  formatClock,
  infusionsOf,
  isoAt,
  pressPad,
  rateText,
  type CaseInfusionStep,
  type CaseTemplate,
  type Infusion,
  type PadKey,
} from '@firstline/shared/anesthesia';
import { BUILT_IN_LISTS, drugIn, templateDrugsIn, type AnesthesiaLists } from '../../../utils/anesthesia/lists';
import {
  DRIP_AMOUNT_UNITS,
  DRIP_STOPPED_TWICE,
  RATE_UNITS,
  figureAtStop,
  ratePeriods,
  ratePeriodsLines,
  dripLine,
} from '../../../utils/anesthesia/drips';
import {
  dripRateDraftFor,
  emptyDripStart,
  emptyDripStop,
  readDripRate,
  readDripStart,
  readDripStop,
  stopTotalSource,
  takeFigure,
  type DripRateDraft,
  type DripStartDraft,
  type DripStopDraft,
} from '../../../utils/anesthesia/dripForm';
import type { InfusionStepValue } from '../../../utils/anesthesia/rows';
import { BigButton, ChoiceChips, Keypad, Notes, Panel, SectionLabel, TimeChoice } from './parts';
import { t } from '@firstline/shared/i18n';
import { said } from '../../../utils/anesthesia/reader';

export type DripPanelMode = { kind: 'start' } | { kind: 'rate'; infusionId: string } | { kind: 'stop'; infusionId: string };

export const UNIT_HINT = 'Saved as chosen. Never converted.';
export const NO_FIGURE_HERE = 'The total is the one you type. This app does not work one out here.';
export const FIGURE_CHECK = 'Worked out from the rates and times above. Check it before you use it.';

interface CommonProps {
  nowMs: number;
  onClose: () => void;
  onSave: (value: InfusionStepValue, happenedAtMs: number) => Promise<void>;
}

/** Saving, with the reason shown in the form when it fails. */
function useSaving(onSave: CommonProps['onSave'], setError: (e: string | null) => void) {
  const [saving, setSaving] = useState(false);
  const save = async (value: InfusionStepValue, atMs: number) => {
    setSaving(true);
    try {
      await onSave(value, atMs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setSaving(false);
    }
  };
  return { saving, save };
}

/** A unit: chips to choose from, or one typed. Whichever was touched last is the unit. */
const UnitChoice: React.FC<{
  label: string;
  units: readonly string[];
  value: string;
  onChange: (unit: string) => void;
}> = ({ label, units, value, onChange }) => {
  const colors = useThemeColors();
  const listed = units.includes(value);
  return (
    <>
      <SectionLabel hint={`${UNIT_HINT} ${DRAFT_LABEL}: the list of units.`}>{label}</SectionLabel>
      <ChoiceChips labelPrefix={label} options={units.map((u) => ({ value: u, label: u }))} value={listed ? value : ''} onChange={onChange} />
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
        value={listed ? '' : value}
        onChangeText={onChange}
        placeholder="Or type a unit"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={`${label}: type a unit`}
        autoCorrect={false}
        autoCapitalize="none"
      />
    </>
  );
};

/** The box the pad types into: what it is for on the left, the number and its unit on the right. */
const NumberBox: React.FC<{ what: string; value: string; unit: string; testID: string }> = ({ what, value, unit, testID }) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.numberBox, { borderColor: colors.text, backgroundColor: colors.surface }]}>
      <Text style={[styles.numberWhat, { color: colors.text }]}>{what}</Text>
      <Text style={[styles.numberValue, { color: colors.text }]} testID={testID}>
        {value || '_'}
      </Text>
      <Text style={[styles.numberUnit, { color: colors.text }]}>{unit}</Text>
    </View>
  );
};

// --- Start ---

const StartForm: React.FC<CommonProps & { template: CaseTemplate; lists: AnesthesiaLists; noTemplate: boolean }> = ({ template, lists, noTemplate, nowMs, onClose, onSave }) => {
  const colors = useThemeColors();
  const buttons = useMemo(() => templateDrugsIn(lists, template), [lists, template]);
  const [draft, setDraft] = useState<DripStartDraft>(emptyDripStart);
  const [showList, setShowList] = useState(false);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const typing = useRef<View>(null);
  const { saving, save } = useSaving(onSave, setError);
  const def = drugIn(lists, draft.drugKey);
  const drugName = (def?.name ?? draft.drug).trim();
  const patch = (p: Partial<DripStartDraft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...p }));
  };
  const input = [styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }];

  const submit = () => {
    const read = readDripStart(draft, def?.name ?? null);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    void save(read.value, backTimed(nowMs, minutesAgo));
  };

  return (
    <Panel
      title="Start a drip"
      onClose={onClose}
      testID="anesthesia-drip-start-panel"
      pad={<Keypad onKey={(key: PadKey) => patch({ rate: pressPad(draft.rate, key, true, 8) })} decimals compact />}
      typingRef={typing}
      typingError={error}
      footer={<BigButton label={saving ? 'Saving…' : 'Start drip'} onPress={submit} disabled={saving} testID="anesthesia-drip-save-start" />}
    >
      {/* Picking a drug sets its name only: no rate, no unit and no route come with it. */}
      {noTemplate ? (
        // No template here, so the whole list is open. The built-in list is a draft and says so;
        // an organization's own list carries no mark.
        <SectionLabel hint={lists.builtInDrugs ? `${DRAFT_LABEL}.` : undefined}>Drug</SectionLabel>
      ) : (
        <>
      <SectionLabel hint={lists.builtInDrugs || lists.builtInTemplates ? `From the template. ${DRAFT_LABEL}.` : 'From the template.'}>Drug</SectionLabel>
      <ChoiceChips
        labelPrefix="Drug"
        options={buttons.map((d) => ({ value: d.key, label: d.name }))}
        value={draft.drugKey ?? ''}
        onChange={(key) => patch({ drugKey: key, drug: '' })}
      />
      <BigButton label={showList ? 'Hide the drug list' : 'Drug list…'} variant="ghost" compact onPress={() => setShowList(!showList)} />
        </>
      )}
      {showList || noTemplate ? (
        <ChoiceChips
          labelPrefix="Drug list"
          options={lists.drugs.map((d) => ({ value: d.key, label: d.name }))}
          value={draft.drugKey ?? ''}
          onChange={(key) => patch({ drugKey: key, drug: '' })}
        />
      ) : null}
      <TextInput
        style={input}
        value={draft.drugKey ? '' : draft.drug}
        onChangeText={(t) => patch({ drugKey: null, drug: t })}
        placeholder="Or type a drug"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Or type a drug"
        autoCorrect={false}
      />

      <SectionLabel hint="Kept exactly as typed.">Strength (optional)</SectionLabel>
      <TextInput
        style={input}
        value={draft.strength}
        onChangeText={(t) => patch({ strength: t })}
        placeholder="As written on the bag or syringe"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Strength"
        autoCorrect={false}
      />

      <View ref={typing} collapsable={false}>
        <Notes lines={error ? [error] : []} tone="error" />
        <SectionLabel>Rate</SectionLabel>
        <NumberBox what={drugName || 'No drug chosen'} value={draft.rate} unit={draft.rateUnit.trim()} testID="anesthesia-drip-rate-value" />
      </View>

      <UnitChoice label="Unit of the rate" units={RATE_UNITS} value={draft.rateUnit} onChange={(u) => patch({ rateUnit: u })} />

      <SectionLabel>Route (optional)</SectionLabel>
      <ChoiceChips labelPrefix="Route" options={ROUTES.map((r) => ({ value: r, label: r }))} value={draft.route} onChange={(r) => patch({ route: r })} />

      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

// --- A change of rate ---

const RateForm: React.FC<CommonProps & { drip: Infusion; caseOver: boolean }> = ({ drip, caseOver, nowMs, onClose, onSave }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<DripRateDraft>(() => dripRateDraftFor(drip));
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const typing = useRef<View>(null);
  const { saving, save } = useSaving(onSave, setError);
  const patch = (p: Partial<DripRateDraft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...p }));
  };

  const submit = () => {
    const read = readDripRate(drip, draft);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    void save(read.value, backTimed(nowMs, minutesAgo));
  };

  return (
    <Panel
      title="New rate"
      onClose={onClose}
      testID="anesthesia-drip-rate-panel"
      pad={<Keypad onKey={(key: PadKey) => patch({ rate: pressPad(draft.rate, key, true, 8) })} decimals compact />}
      typingRef={typing}
      typingError={error}
      footer={<BigButton label={saving ? 'Saving…' : 'Save rate'} onPress={submit} disabled={saving} testID="anesthesia-drip-save-rate" />}
    >
      <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-drip-now">
        {dripLine(drip, nowMs, caseOver)}
      </Text>
      <View ref={typing} collapsable={false}>
        <Notes lines={error ? [error] : []} tone="error" />
        <SectionLabel hint="The rate from now on. The drip keeps running.">New rate</SectionLabel>
        <NumberBox what={drip.drug.trim()} value={draft.rate} unit={draft.rateUnit.trim()} testID="anesthesia-drip-rate-value" />
      </View>
      {/* The unit this drip's rate is in now; the number is still typed. */}
      <UnitChoice label="Unit of the rate" units={RATE_UNITS} value={draft.rateUnit} onChange={(u) => patch({ rateUnit: u })} />
      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

// --- Stop ---

const StopForm: React.FC<CommonProps & { drip: Infusion; figureShown: boolean }> = ({ drip, figureShown, nowMs, onClose, onSave }) => {
  const colors = useThemeColors();
  const [draft, setDraft] = useState<DripStopDraft>(emptyDripStop);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const typing = useRef<View>(null);
  const { saving, save } = useSaving(onSave, setError);

  // The stop's time: the moment the figure was taken for, else the time chosen (now, or earlier).
  const taken = stopTotalSource(draft) === 'taken' ? draft.taken : null;
  const stopAtMs = taken ? taken.atMs : backTimed(nowMs, minutesAgo);
  const periods = ratePeriods(drip, stopAtMs);
  // Null with the setting off: then no figure is worked out, shown or kept anywhere.
  const figure = figureAtStop({ settingOn: figureShown, drip, stopAtMs });

  /** Anything typed or changed after the figure was taken makes the total a typed one. */
  const patch = (p: Partial<DripStopDraft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...p, taken: null }));
  };

  const submit = () => {
    const read = readDripStop(drip, draft);
    if (!read.ok) {
      setError(read.error);
      return;
    }
    void save(read.value, stopAtMs);
  };

  return (
    <Panel
      title="Stop drip"
      onClose={onClose}
      testID="anesthesia-drip-stop-panel"
      pad={<Keypad onKey={(key: PadKey) => patch({ total: pressPad(draft.total, key, true, 8) })} decimals compact />}
      typingRef={typing}
      typingError={error}
      footer={<BigButton label={saving ? 'Saving…' : 'Stop drip'} onPress={submit} disabled={saving} testID="anesthesia-drip-save-stop" />}
    >
      <SectionLabel hint={t('Each rate and how long it ran, up to {time}.', { time: formatClock(isoAt(stopAtMs)) })}>{drip.drug.trim()}</SectionLabel>
      <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="anesthesia-drip-periods">
        {periods ? (
          ratePeriodsLines(periods).map((line, i) => (
            <Text key={`${i}:${line}`} style={[styles.line, { color: colors.text }]}>{line}</Text>
          ))
        ) : (
          <Text style={[styles.line, { color: colors.text }]}>The start or a time of this drip is not on this phone, so its rates are not listed here.</Text>
        )}
      </View>

      {figure === null ? (
        <Text style={[styles.small, { color: colors.textSecondary }]} testID="anesthesia-drip-no-figure">{NO_FIGURE_HERE}</Text>
      ) : figure.kind === 'none' ? (
        <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-drip-figure-none">{figure.why}</Text>
      ) : (
        <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]} testID="anesthesia-drip-figure">
          <Text style={[styles.figure, { color: colors.text }]} testID="anesthesia-drip-figure-text">{`Worked out: ${figure.text}`}</Text>
          <Text style={[styles.line, { color: colors.text }]} testID="anesthesia-drip-figure-working">{figure.working}</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]}>{FIGURE_CHECK}</Text>
          <BigButton
            label="Use this"
            variant="outline"
            compact
            onPress={() => {
              const next = takeFigure(figure, stopAtMs);
              if (next) {
                setError(null);
                setDraft(next);
              }
            }}
            testID="anesthesia-drip-take-figure"
          />
        </View>
      )}

      <View ref={typing} collapsable={false}>
        <Notes lines={error ? [error] : []} tone="error" />
        <SectionLabel hint="What was given in all, as you read it. It can be left empty.">Total (optional)</SectionLabel>
        <NumberBox what="Total" value={draft.total} unit={draft.totalUnit.trim()} testID="anesthesia-drip-total-value" />
        {taken ? (
          <Text style={[styles.small, { color: colors.textSecondary }]} testID="anesthesia-drip-total-taken">
            {t('Taken from the worked-out figure, for a stop at {time}. It is saved as taken.', { time: formatClock(isoAt(taken.atMs)) })}
          </Text>
        ) : null}
      </View>

      <UnitChoice label="Unit of the total" units={DRIP_AMOUNT_UNITS} value={draft.totalUnit} onChange={(u) => patch({ totalUnit: u })} />

      <TimeChoice
        minutesAgo={minutesAgo}
        onChange={(m) => {
          // Another time is another stop: a figure taken for the earlier one no longer stands.
          setMinutesAgo(m);
          if (draft.taken) setDraft(emptyDripStop());
        }}
        nowMs={nowMs}
      />
    </Panel>
  );
};

export const InfusionPanel: React.FC<
  CommonProps & {
    mode: DripPanelMode;
    /** Every drip entry of the case, struck ones included. */
    steps: readonly CaseInfusionStep[];
    template: CaseTemplate;
    lists?: AnesthesiaLists;
    /** The mission's setting "show a worked-out figure". Off: the stop form has no figure at all. */
    figureShown: boolean;
    /** A case without a template (a short case): the start form opens on the drug list, with no words about a template. */
    noTemplate?: boolean;
    /** The case is over (end charted, or signed): the New rate form's line does not say "running" or count minutes. */
    caseOver?: boolean;
  }
> = ({ mode, steps, template, lists = BUILT_IN_LISTS, figureShown, noTemplate = false, caseOver = false, nowMs, onClose, onSave }) => {
  const colors = useThemeColors();
  const drip = useMemo(
    () => (mode.kind === 'start' ? null : (infusionsOf(steps).find((d) => d.infusionId === mode.infusionId) ?? null)),
    [steps, mode],
  );
  if (mode.kind === 'start') return <StartForm template={template} lists={lists} noTemplate={noTemplate} nowMs={nowMs} onClose={onClose} onSave={onSave} />;
  // The drip was stopped from another phone, or struck, while this form was being opened.
  if (!drip || !drip.running) {
    return (
      <Panel title={mode.kind === 'rate' ? 'New rate' : 'Stop drip'} onClose={onClose} testID="anesthesia-drip-gone-panel" footer={<BigButton label="Close" onPress={onClose} />}>
        <Text style={[styles.line, { color: colors.text }]}>
          {drip
            ? t('{drug} is no longer running: {how}. Its last rate was {rate}.', {
                drug: drip.drug.trim(),
                how: drip.stoppedTwice ? said(DRIP_STOPPED_TWICE) : t('stopped'),
                rate: rateText(drip.rates[drip.rates.length - 1] ?? drip.start ?? { rate: null, rateUnit: null }) || t('not on this phone'),
              })
            : 'This drip is no longer on the record.'}
        </Text>
      </Panel>
    );
  }
  return mode.kind === 'rate' ? (
    <RateForm drip={drip} caseOver={caseOver} nowMs={nowMs} onClose={onClose} onSave={onSave} />
  ) : (
    <StopForm drip={drip} figureShown={figureShown} nowMs={nowMs} onClose={onClose} onSave={onSave} />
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
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  line: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  small: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.xs,
  },
  figure: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  numberBox: {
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
  numberWhat: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
  numberValue: {
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  numberUnit: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.medium,
  },
});
