// Docs: https://docs.firstline.care/clinicians/anesthesia/surgeon-led/
// apps/mobile/src/components/patient-chart/anesthesia/DosePanel.tsx
// A dose that was given: drug (from the template's buttons, the drug list, or free text),
// strength as typed, dose and unit, route, and when (now, or Earlier…).
//
// It records and adds up (plan D9, F22):
// - The dose field always starts empty. No placeholder, button or hint suggests a number. A
//   correction ("Strike and chart the right one") opens with the struck entry's drug and route
//   chosen, and still no number.
// - The number belongs to the drug it was typed under: typed before a drug was chosen it stays
//   when the drug is picked, and changing from one drug to another empties it (doseForm.ts).
// - It shows the running total for the drug and, when the chart has a weight, the typed dose
//   divided by that weight.
// - The unit is saved as chosen. Milligrams and micrograms are never converted.
//
// One check, and only when a clinician has chosen a table of limits (plan board Q18, the
// "Local anesthetic limits" setting): for a drug in that table the form also asks whether it
// was given with epinephrine, lets the dose be entered as a volume and a strength (showing the
// working, the one conversion the app makes), and shows the share of the table's limit. A dose
// that passes the limit asks "Save anyway?" once and then saves. Nothing is ever refused.
// A local anesthetic the chosen table has no row for gets no check, and the form and the
// read-back say so in a sentence (limitGaps.ts) instead of saying nothing.
//
// With `readBack` (the watcher's screen, plan D4) the dose is first shown large with
// "Read it back", and is saved only on Confirm.
//
// The number pad is part of the form's footer, above the button that saves (Panel's `pad`). It
// is whole and in the same place at every scroll position and on every screen size, and nothing
// typed can push it. While it sat in the scrolling body, the form could open with its lower
// rows cut off right above "Save dose", and a tap meant for a half-hidden key saved the dose
// as typed so far. A key press scrolls the body until the number being typed is in sight.
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Dialog, DialogContent } from '../../ui/Dialog';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import {
  DRAFT_LABEL,
  ROUTES,
  UNITS,
  type CaseTemplate,
} from '@firstline/shared/anesthesia';
import { BUILT_IN_LISTS, drugIn, templateDrugsIn, type AnesthesiaLists } from '../../../utils/anesthesia/lists';
import { weightKgText } from '../../../utils/anesthesia/chartFacts';
import {
  dosesCounted,
  draftAfterPick,
  draftAfterTyping,
  draftForCorrection,
  draftHasDrug,
  replacedDose,
} from '../../../utils/anesthesia/doseForm';
import { doseNotCheckedLine } from '../../../utils/anesthesia/limitGaps';
import { backTimed, formatClock, isoAt } from '@firstline/shared/anesthesia';
import { doseDraftFor, emptyDoseDraft, readDose, type DoseDraft } from '@firstline/shared/anesthesia';
import {
  CHECK_NOT_ADVICE,
  checkLimits,
  overLimitQuestion,
  previewCheck,
  rowFor,
  volumeDose,
  type LimitTable,
  type StrengthUnit,
} from '@firstline/shared/anesthesia';
import { padNumber, pressPad, type PadKey } from '@firstline/shared/anesthesia';
import type { DoseValue } from '../../../utils/anesthesia/rows';
import { doseDetail, doseText } from '@firstline/shared/anesthesia';
import { formatAmount, perKgText, totalForDrug } from '@firstline/shared/anesthesia';
import type { CaseRecord } from '@firstline/shared/anesthesia';
import { msg, t } from '@firstline/shared/i18n';
import { recordValue, recordWord, said, screenReader } from '../../../utils/anesthesia/reader';
import { keepsLtr } from '../../../i18n/neverMirrors';
import { strictText } from '../../../i18n/typedNumbers';
import { LimitCheckBlock, LimitInfoSheet } from './LimitCheck';
import { BigButton, ChoiceChips, Keypad, Notes, Panel, SectionLabel, TimeChoice } from './parts';

/** Names of the pad's fields in a refusal sentence (i18n/typedNumbers.ts). */
const DOSE_FIELD = msg('Dose');
const VOLUME_FIELD = msg('Volume');
const STRENGTH_FIELD = msg('Strength');

type VolumeField = 'volume' | 'strength';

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
  /** The table of local anesthetic limits the clinician chose; null: no limit check. */
  limitTable?: LimitTable | null;
  /** The organization's drug list, or the built-in one while it has none. */
  lists?: AnesthesiaLists;
  /**
   * A correction: the id of the entry this dose replaces. It is still on the record as given
   * until the new dose is saved, so the form leaves it out of the total and the limit check.
   */
  replacesId?: string | null;
  /** Opens the form that starts a drip instead (a drip is charted with its rate, not as a dose). */
  onDrip?: () => void;
  /**
   * One fixed sentence under the limit check and in its question, as its English constant (a
   * short case says that the check counts that case only). Left out: nothing is added.
   */
  limitNote?: string | null;
  /**
   * A case without a template (a short case): no template buttons and no words about one; the
   * drug list is open from the start, so an ordinary dose is still a drug, a number and Save.
   */
  noTemplate?: boolean;
  onClose: () => void;
  onSave: (value: DoseValue, happenedAtMs: number) => Promise<void>;
}> = ({ template, record, facts, nowMs, initialDrugKey, readBack = false, calledOutBy, limitTable = null, lists = BUILT_IN_LISTS, replacesId = null, onDrip, limitNote = null, noTemplate = false, onClose, onSave }) => {
  const colors = useThemeColors();
  const buttons = useMemo(() => templateDrugsIn(lists, template), [lists, template]);
  // What this form counts: the record's doses, less the entry being replaced.
  const doses = useMemo(() => dosesCounted(record.doses, replacesId), [record.doses, replacesId]);
  const replaced = replacedDose(record.doses, replacesId);
  const [draft, setDraft] = useState<DoseDraft>(() => {
    // A correction starts on the struck entry's drug and route. Never on its number.
    if (replaced) return draftForCorrection(replaced, (key) => drugIn(lists, key));
    const def = drugIn(lists, initialDrugKey);
    return def ? doseDraftFor(def) : emptyDoseDraft();
  });
  const [showList, setShowList] = useState(false);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The dose waiting for read-back, with the time it was called. */
  const [pending, setPending] = useState<{ value: DoseValue; atMs: number } | null>(null);
  // For a drug in the chosen table of limits.
  const [withEpinephrine, setWithEpinephrine] = useState(false);
  const [byVolume, setByVolume] = useState(false);
  const [volume, setVolume] = useState('');
  const [strength, setStrength] = useState('');
  const [strengthUnit, setStrengthUnit] = useState<StrengthUnit>('%');
  const [volumeField, setVolumeField] = useState<VolumeField>('volume');
  const [question, setQuestion] = useState<{ text: string; value: DoseValue; atMs: number } | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  /** What the number pad types into: kept in sight while its keys are pressed. */
  const typing = useRef<View>(null);
  /** True once a dose went to the read-back: the form it comes back to is not a fresh one. */
  const wasReadBack = useRef(false);

  const def = drugIn(lists, draft.drugKey);
  const drugName = (def?.name ?? draft.drug).trim();
  const hasDrug = drugName !== '';
  const weightKg = facts.weight?.kg ?? null;
  const limitRow = hasDrug ? rowFor(limitTable, { drug: drugName, drugKey: draft.drugKey }) : null;
  // A local anesthetic the table in use has no row for: no check, and the form says so.
  const notChecked = hasDrug ? doseNotCheckedLine(limitTable, { drug: drugName, drugKey: draft.drugKey }) : null;
  const local = limitRow
    ? {
        withEpinephrine,
        byVolume,
        volume: byVolume ? volumeDose(volume, strength, strengthUnit) : null,
        // As typed, so 1.000 ml gets the plain-number sentence instead of being read as 1.
        typed: { volume, strength },
      }
    : undefined;

  const typedDose = local?.byVolume ? (local.volume?.mg ?? null) : padNumber(draft.dose);
  const unit = local?.byVolume ? 'mg' : draft.unit;
  const perKg = perKgText(typedDose, unit, weightKg);
  const total = hasDrug ? totalForDrug(doses, { drug: drugName, drugKey: draft.drugKey }) : '';
  const preview = limitRow
    ? previewCheck(
        limitTable,
        doses,
        { drug: drugName, drugKey: draft.drugKey, dose: typedDose ?? 0, unit: unit || 'mg', withEpinephrine },
        weightKg,
      )
    : null;

  const press = (key: PadKey) => {
    setError(null);
    if (local?.byVolume) {
      if (volumeField === 'volume') setVolume((v) => pressPad(v, key, true, 6));
      else setStrength((v) => pressPad(v, key, true, 6));
      return;
    }
    setDraft((d) => ({ ...d, dose: pressPad(d.dose, key, true, 8) }));
  };

  const resetLocal = () => {
    setWithEpinephrine(false);
    setByVolume(false);
    setVolume('');
    setStrength('');
    setVolumeField('volume');
  };

  const pick = (key: string) => {
    const picked = drugIn(lists, key);
    if (!picked) return;
    setError(null);
    const next = draftAfterPick(draft, picked);
    if (next === draft) return;
    setDraft(next);
    // Another drug starts a new form: the epinephrine and volume entries were the other drug's.
    if (draftHasDrug(draft)) resetLocal();
  };

  const typeDrug = (name: string) => {
    setError(null);
    const next = draftAfterTyping(draft, name);
    setDraft(next);
    if (draft.drugKey !== null || !draftHasDrug(next)) resetLocal();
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

  /** After any "Save anyway?": on to read-back, or save. */
  const proceed = (value: DoseValue, atMs: number) => {
    if (readBack) {
      wasReadBack.current = true;
      setPending({ value: { ...value, calledOutBy: calledOutBy ?? null, readBack: true }, atMs });
      return;
    }
    void commit(value, atMs);
  };

  const submit = () => {
    // The pad's numbers read strictly first (i18n/typedNumbers.ts): `1.500` is refused as 1.5
    // or 1500 instead of being charted as 1.5. What the pad can type reads the same otherwise.
    const typed = local?.byVolume
      ? [strictText(VOLUME_FIELD, volume), strictText(STRENGTH_FIELD, strength)]
      : [strictText(DOSE_FIELD, draft.dose)];
    for (const one of typed) {
      if (!one.ok) {
        setError(one.error);
        return;
      }
    }
    const result = readDose(draft, local, screenReader());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // A drug of the organization's own list keeps its key and, for an antibiotic, which one.
    const read = { ok: true as const, value: { ...result.value } };
    if (def && read.value.drugKey === null) {
      read.value.drugKey = def.key;
      if (def.antibiotic && draft.which.trim() !== '') read.value.drug = `${def.name}: ${draft.which.trim()}`;
    }
    const atMs = backTimed(nowMs, minutesAgo);
    const ask = overLimitQuestion(
      limitTable,
      doses,
      {
        drug: drugName,
        drugKey: draft.drugKey,
        dose: read.value.dose,
        unit: read.value.unit,
        withEpinephrine: read.value.withEpinephrine === true,
      },
      weightKg,
      screenReader(),
    );
    if (ask) {
      // Asked once. "Save anyway" saves; the dose is never refused.
      setQuestion({ text: ask, value: read.value, atMs });
      return;
    }
    proceed(read.value, atMs);
  };

  if (pending) {
    const detail = doseDetail(pending.value, screenReader());
    const pendingNotChecked = doseNotCheckedLine(limitTable, pending.value);
    return (
      // Back from here only returns to the dose form, with everything typed still there.
      <Panel title="Read it back" onClose={() => setPending(null)} backOnlyStepsBack testID="anesthesia-read-back">
        <View style={[styles.readBack, { borderColor: colors.text, backgroundColor: colors.surface }]}>
          <Text style={[styles.readBackText, { color: colors.text }]} testID="anesthesia-read-back-text">
            {recordValue(doseText(pending.value))}
          </Text>
          {detail ? <Text style={[styles.readBackSub, { color: colors.text }]}>{detail}</Text> : null}
          <Text style={[styles.readBackSub, { color: colors.textSecondary }]}>{t('at {time}', { time: formatClock(isoAt(pending.atMs)) })}</Text>
        </View>
        {pendingNotChecked ? (
          <Text style={[styles.readBackNote, { color: colors.text, borderColor: colors.borderStrong }]} testID="anesthesia-read-back-not-checked">
            {pendingNotChecked}
          </Text>
        ) : null}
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

  const shownDose = local?.byVolume ? (local.volume ? formatAmount(local.volume.mg) : '_') : draft.dose || '_';
  const input = [styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface }];

  return (
    <>
      <Panel
        title="Dose"
        onClose={onClose}
        testID="anesthesia-dose-panel"
        // The pad is part of the footer: whole, still, and never half out of sight above Save.
        pad={<Keypad onKey={press} decimals compact />}
        typingRef={typing}
        typingError={error}
        // Shown again after "Change" on the read-back: the dose typed before is still here.
        startsTouched={wasReadBack.current}
        footer={
          <BigButton
            label={readBack ? 'Next: read it back' : saving ? 'Saving…' : 'Save dose'}
            onPress={submit}
            disabled={saving}
            testID="anesthesia-save-dose"
          />
        }
      >
        {onDrip && !replacesId ? (
          <BigButton label="Drip instead…" variant="outline" compact onPress={onDrip} testID="anesthesia-dose-open-drip" />
        ) : null}
        {noTemplate ? (
          // No template here, so the whole list is open. The built-in list is a draft and says so;
          // an organization's own list carries no mark.
          <SectionLabel hint={lists.builtInDrugs ? `${recordWord(DRAFT_LABEL)}.` : undefined}>Drug</SectionLabel>
        ) : (
          <>
        <SectionLabel hint={lists.builtInDrugs || lists.builtInTemplates ? t('From the template. {DRAFT_LABEL}.', { DRAFT_LABEL: recordWord(DRAFT_LABEL) }) : t('From the template.')}>Drug</SectionLabel>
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
          </>
        )}
        {showList || noTemplate ? (
          <ChoiceChips
            labelPrefix="Drug list"
            options={lists.drugs.map((d) => ({ value: d.key, label: d.name }))}
            value={draft.drugKey ?? ''}
            onChange={pick}
          />
        ) : null}
        <TextInput
          style={input}
          value={draft.drugKey ? '' : draft.drug}
          onChangeText={typeDrug}
          placeholder="Or type a drug"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Or type a drug"
          autoCorrect={false}
        />

        {def?.antibiotic ? (
          <TextInput
            style={input}
            value={draft.which}
            onChangeText={(t) => setDraft((d) => ({ ...d, which: t }))}
            placeholder="Which antibiotic"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Which antibiotic"
            autoCorrect={false}
          />
        ) : null}

        {limitRow ? (
          <>
            <SectionLabel hint="The table has a limit for each.">Epinephrine</SectionLabel>
            <ChoiceChips
              labelPrefix="Epinephrine"
              options={[
                { value: 'no', label: t('Without epinephrine') },
                { value: 'yes', label: t('With epinephrine') },
              ]}
              value={withEpinephrine ? 'yes' : 'no'}
              onChange={(v) => setWithEpinephrine(v === 'yes')}
            />
            <SectionLabel>Enter the dose as</SectionLabel>
            <ChoiceChips
              labelPrefix="Enter as"
              options={[
                { value: 'mg', label: 'mg' },
                { value: 'volume', label: t('Volume and strength') },
              ]}
              value={byVolume ? 'volume' : 'mg'}
              onChange={(v) => {
                setError(null);
                setByVolume(v === 'volume');
              }}
            />
          </>
        ) : null}

        {local?.byVolume ? null : (
          <>
            <SectionLabel hint="Kept exactly as typed.">Strength (optional)</SectionLabel>
            <TextInput
              style={input}
              value={draft.strength}
              onChangeText={(t) => setDraft((d) => ({ ...d, strength: t }))}
              placeholder="As written on the vial"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Strength"
              autoCorrect={false}
            />
          </>
        )}

        {/*
          What the pad types into, with what is worked out from it (the sums, the limit check):
          scrolled into sight on a key press. Where all of it does not fit, the number comes first.
        */}
        <View ref={typing} collapsable={false}>
          {/* Why it did not save, right above what was typed: the body scrolls here when it appears. */}
          <Notes lines={error ? [error] : []} tone="error" />
          {local?.byVolume ? (
            <>
              <View style={styles.volumeRow}>
                {(['volume', 'strength'] as const).map((f) => {
                  const isActive = volumeField === f;
                  return (
                    <TouchableOpacity
                      key={f}
                      onPress={() => setVolumeField(f)}
                      style={[
                        styles.volumeField,
                        { borderColor: isActive ? colors.text : colors.borderDark, backgroundColor: colors.surface },
                        isActive && styles.volumeFieldActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      accessibilityLabel={f === 'volume' ? 'Volume field' : 'Strength field'}
                      accessibilityValue={{ text: (f === 'volume' ? volume : strength) || 'empty' }}
                    >
                      <Text style={[styles.volumeLabel, { color: colors.text }]}>{f === 'volume' ? 'Volume' : 'Strength'}</Text>
                      <View style={styles.volumeValueRow}>
                        <Text style={[styles.volumeValue, { color: colors.text }]}>
                          {(f === 'volume' ? volume : strength) || (isActive ? '_' : '')}
                        </Text>
                        <Text style={[styles.volumeUnit, { color: colors.textSecondary }]}>
                          {f === 'volume' ? 'mL' : strengthUnit}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <ChoiceChips<StrengthUnit>
                labelPrefix="Strength in"
                options={[
                  { value: '%', label: '%' },
                  { value: 'mg/mL', label: 'mg/mL' },
                ]}
                value={strengthUnit}
                onChange={setStrengthUnit}
              />
              {/* The pad is in the footer; here are the two fields it types into, then the result. */}
              <Text style={[styles.working, { color: colors.text }]} testID="anesthesia-dose-working">
                {local.volume ? recordValue(local.volume.working) : t('Type the volume and the strength. 1% is 10 mg/mL.')}
              </Text>
            </>
          ) : null}

          <SectionLabel>Dose</SectionLabel>
          <View style={[styles.doseBox, { borderColor: colors.text, backgroundColor: colors.surface }, keepsLtr()]}>
            {/* The drug's name stays beside the number, wherever the form is scrolled to. */}
            <Text style={[styles.doseDrug, { color: colors.text }]} testID="anesthesia-dose-drug">
              {hasDrug ? (def?.antibiotic && draft.which.trim() ? `${def.name}: ${draft.which.trim()}` : drugName) : t('No drug chosen')}
            </Text>
            <Text style={[styles.doseValue, { color: colors.text }]} testID="anesthesia-dose-value">
              {shownDose}
            </Text>
            <Text style={[styles.doseUnit, { color: colors.text }]}>{unit}</Text>
          </View>
          <View style={styles.sums} testID="anesthesia-dose-sums">
            {replaced ? (
              // A correction: say which entry the sums below leave out.
              <Text style={[styles.sumLine, { color: colors.text }]} testID="anesthesia-dose-replaces">
                {t('Replaces {dose}, which is left out of the sums here.', { dose: doseText(replaced) })}
              </Text>
            ) : null}
            {hasDrug ? (
              <Text style={[styles.sumLine, { color: colors.text }]}>
                {total ? `Total so far: ${total}` : 'Total so far: none charted'}
              </Text>
            ) : null}
            {perKg ? (
              <Text style={[styles.sumLine, { color: colors.text }]}>
                {t('This dose: {perKg} (chart weight {weight})', { perKg, weight: weightKgText(weightKg ?? 0) })}
              </Text>
            ) : weightKg === null ? (
              <Text style={[styles.sumLine, { color: colors.textSecondary }]}>No weight on the chart: per kg is not shown.</Text>
            ) : null}
          </View>

          {preview ? (
            <View style={styles.limit}>
              <LimitCheckBlock
                check={preview.check}
                only={preview.drug}
                wording={typedDose ? 'with this dose' : 'given'}
                onInfo={() => setShowInfo(true)}
                testID="anesthesia-dose-limit-check"
              />
            </View>
          ) : notChecked ? (
            // The same block, so it names the table and has its info button: no numbers, one sentence.
            <View style={styles.limit}>
              <LimitCheckBlock
                check={checkLimits(limitTable, [], weightKg)}
                notCheckedLines={[notChecked]}
                onInfo={() => setShowInfo(true)}
                testID="anesthesia-dose-not-checked"
              />
            </View>
          ) : null}
          {limitNote && (preview || notChecked) ? (
            <Text style={[styles.sumLine, { color: colors.textSecondary }]} testID="anesthesia-dose-limit-note">{said(limitNote)}</Text>
          ) : null}
        </View>

        {local?.byVolume ? null : (
          <>
            <SectionLabel hint="Saved as chosen. Never converted.">Unit</SectionLabel>
            <ChoiceChips
              labelPrefix="Unit"
              options={UNITS.map((u) => ({ value: u, label: u }))}
              value={draft.unit}
              onChange={(u) => setDraft((d) => ({ ...d, unit: u }))}
            />
          </>
        )}

        <SectionLabel>Route</SectionLabel>
        <ChoiceChips
          labelPrefix="Route"
          options={ROUTES.map((r) => ({ value: r, label: r }))}
          value={draft.route}
          onChange={(r) => setDraft((d) => ({ ...d, route: r }))}
        />

        <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
      </Panel>

      <Dialog open={question !== null} onOpenChange={(open) => !open && setQuestion(null)}>
        <DialogContent size="md" scrollable={false} onClose={() => setQuestion(null)}>
          <Text style={[styles.questionTitle, { color: colors.text }]} accessibilityRole="header">
            Over the limit in your table
          </Text>
          <Text style={[styles.questionText, { color: colors.text }]} testID="anesthesia-over-limit-question">
            {question?.text ?? ''}
          </Text>
          <Text style={[styles.questionSmall, { color: colors.textSecondary }]}>
            {t('Table: {table}. {note}', { table: limitTable?.name ?? '', note: said(CHECK_NOT_ADVICE) })}
          </Text>
          {limitNote ? (
            <Text style={[styles.questionSmall, { color: colors.textSecondary }]} testID="anesthesia-over-limit-note">{said(limitNote)}</Text>
          ) : null}
          <View style={styles.questionButtons}>
            <BigButton label="Go back" variant="outline" compact onPress={() => setQuestion(null)} style={styles.questionButton} />
            <BigButton
              label="Save anyway"
              compact
              onPress={() => {
                const q = question;
                setQuestion(null);
                if (q) proceed(q.value, q.atMs);
              }}
              style={styles.questionButton}
              testID="anesthesia-save-anyway"
            />
          </View>
        </DialogContent>
      </Dialog>
      <LimitInfoSheet visible={showInfo} onClose={() => setShowInfo(false)} table={limitTable} />
    </>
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
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  volumeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  volumeField: {
    flexGrow: 1,
    flexBasis: '46%',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 64,
    justifyContent: 'center',
  },
  volumeFieldActive: {
    borderWidth: 2.5,
  },
  volumeLabel: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
  volumeValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  volumeValue: {
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  volumeUnit: {
    fontSize: typography.fontSize.base,
  },
  working: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.medium,
    marginTop: spacing.sm,
  },
  limit: {
    marginTop: spacing.md,
  },
  questionTitle: {
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
    paddingRight: spacing.xxl,
    marginBottom: spacing.md,
  },
  questionText: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
  },
  questionSmall: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.sm,
  },
  questionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  questionButton: {
    flexGrow: 1,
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
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    textAlign: 'center',
  },
  readBackNote: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.base,
  },
  readBackHelp: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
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
