// apps/mobile/src/utils/anesthesia/controlledDrugs.ts
// The controlled-drug log of a case (plan D18): per drug, how much was drawn up (typed), how
// much was given (added up from the doses, never typed twice), how much was wasted (typed) and
// who witnessed the waste. Pure.
//
// These are sums of what was typed. Units stay as typed: nothing is converted, and a drug
// logged in two units gets two lines. Nothing here says what an amount should be.
import { active, dripTotalsForDrug, formatAmount, infusionsOf, type CaseDose, type CaseInfusionStep, type StaffPick } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { readTypedNumber } from '@firstline/shared/visits';
import { typedNumberSentence } from '../../i18n/typedNumbers';
import type { PhoneDrug } from './lists';
import type { ControlledDrugValue, PhoneControlledDrug } from './rows';

export interface ControlledLine {
  /** Drug and unit: one line per pair. */
  key: string;
  drug: string;
  drugKey: string | null;
  unit: string;
  /** Sum of what was typed as drawn up. Null: nothing typed. */
  drawnUp: number | null;
  /** Sum of the doses charted in this unit. */
  given: number;
  /** Sum of what was typed as wasted. Null: nothing typed. */
  wasted: number | null;
  /** Who witnessed the waste, as recorded, without repeats. */
  witnesses: string[];
  /** Drawn up minus given, when something was drawn up. */
  leftOver: number | null;
  /**
   * Round 2: the totals people entered for drips of this drug, each as typed with its unit
   * ("120 mg (typed)"), or '' when there is none. Marked "drip" and never added to `given`
   * or taken off `leftOver`: a drip's total can be in another unit.
   */
  drip: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

function drugIdOf(drug: string, drugKey: string | null, drugs: readonly PhoneDrug[]): string {
  if (drugKey) return drugKey;
  // A typed name that is a list drug counts as that drug.
  const byName = drugs.find((d) => norm(d.name) === norm(drug));
  return byName ? byName.key : `name:${norm(drug)}`;
}

/** Is this dose of a drug the organization (or the built-in fallback) marks as controlled? */
export function isControlledDose(dose: Pick<CaseDose, 'drug' | 'drugKey'>, drugs: readonly PhoneDrug[]): boolean {
  const id = drugIdOf(dose.drug, dose.drugKey, drugs);
  return drugs.some((d) => d.key === id && d.controlled);
}

/** Float sums of typed amounts: 0.1 + 0.2 must not read as "more than 0.3". */
const EPSILON = 1e-9;

/**
 * The log, one line per controlled drug and unit: every controlled drug with a dose on the
 * case, and every drug someone logged an amount for. Struck doses and struck log lines don't
 * count. In the order each first appears on the record.
 */
export function controlledLog(input: {
  doses: readonly CaseDose[];
  log: readonly PhoneControlledDrug[];
  drugs: readonly PhoneDrug[];
  /** Round 2: the case's drip entries. A controlled drug given as a drip gets a line too. */
  infusionSteps?: readonly CaseInfusionStep[];
}): ControlledLine[] {
  const { doses, log, drugs } = input;
  const steps = input.infusionSteps ?? [];
  const lines: ControlledLine[] = [];
  const lineFor = (drug: string, drugKey: string | null, unit: string): ControlledLine => {
    const id = drugIdOf(drug, drugKey, drugs);
    const key = `${id}|${unit.trim()}`;
    let line = lines.find((l) => l.key === key);
    if (!line) {
      const listed = drugs.find((d) => d.key === id);
      line = { key, drug: listed?.name ?? drug.trim(), drugKey: listed?.key ?? drugKey, unit: unit.trim(), drawnUp: null, given: 0, wasted: null, witnesses: [], leftOver: null, drip: '' };
      lines.push(line);
    }
    return line;
  };

  // Which lines exist: a controlled drug that was given, and any drug someone logged.
  for (const d of active(doses)) if (isControlledDose(d, drugs)) lineFor(d.drug, d.drugKey, d.unit);
  for (const entry of active(log)) {
    const line = lineFor(entry.drug, entry.drugKey, entry.unit);
    if (entry.drawnUp !== null) line.drawnUp = (line.drawnUp ?? 0) + entry.drawnUp;
    if (entry.wasted !== null) {
      line.wasted = (line.wasted ?? 0) + entry.wasted;
      const witness = entry.witnessName?.trim();
      if (witness && !line.witnesses.includes(witness)) line.witnesses.push(witness);
    }
  }
  // Given: every dose of that drug in that unit, added up.
  for (const d of active(doses)) {
    const key = `${drugIdOf(d.drug, d.drugKey, drugs)}|${d.unit.trim()}`;
    const line = lines.find((l) => l.key === key);
    if (line) line.given += d.dose;
  }
  for (const line of lines) line.leftOver = line.drawnUp === null ? null : line.drawnUp - line.given;
  // Drips. A line that exists says what was entered for its drug's drips. A controlled drug
  // given only as a drip gets a line of its own, with no unit: its doses add up to nothing.
  for (const drip of infusionsOf(steps)) {
    const first = drip.start ?? drip.rates[0] ?? drip.stops[0];
    const drug = { drug: drip.drug, drugKey: first?.drugKey ?? null };
    if (!isControlledDose(drug, drugs)) continue;
    const id = drugIdOf(drug.drug, drug.drugKey, drugs);
    if (!lines.some((l) => l.key.startsWith(`${id}|`))) lineFor(drug.drug, drug.drugKey, '');
  }
  if (steps.length > 0) {
    const said = new Set<string>();
    for (const line of lines) {
      // Once per drug, on its first line: two lines of one drug (two units) do not both repeat it.
      const id = line.key.slice(0, line.key.lastIndexOf('|'));
      if (said.has(id)) continue;
      said.add(id);
      line.drip = dripTotalsForDrug(steps, { drug: line.drug, drugKey: line.drugKey });
    }
  }
  return lines;
}

const amount = (n: number, unit: string) => `${formatAmount(n)} ${unit}`;

/** "Drawn up 200 mg · given 150 mg · wasted 50 mg · witness: Rana Aziz". */
export function controlledLineText(line: ControlledLine): string {
  const parts = [
    line.drawnUp === null ? t('drawn up not recorded') : t('drawn up {amount}', { amount: amount(line.drawnUp, line.unit) }),
    // A line with no unit is a drug given only as a drip: no dose was added up.
    line.unit === '' ? 'no dose charted' : t('given {amount}', { amount: amount(line.given, line.unit) }),
    ...(line.drip ? [`drip: ${line.drip}`] : []),
    line.wasted === null ? t('wasted not recorded') : t('wasted {amount}', { amount: amount(line.wasted, line.unit) }),
  ];
  if (line.wasted !== null) parts.push(line.witnesses.length > 0 ? t('witness: {names}', { names: line.witnesses.join(', ') }) : t('witness not named'));
  return parts.join(' · ');
}

export interface ControlledMissing {
  key: string;
  text: string;
}

/**
 * What the log lacks, for the Missing list: a waste that isn't recorded when more was drawn up
 * than given, and a recorded waste with no witness named. Gaps only; no amount is judged.
 */
export function controlledMissing(lines: readonly ControlledLine[]): ControlledMissing[] {
  const out: ControlledMissing[] = [];
  for (const line of lines) {
    if (line.leftOver !== null && line.leftOver > EPSILON && line.wasted === null) {
      out.push({
        key: `controlled_waste:${line.key}`,
        text: t('{drug}: waste not recorded (drawn up {drawnUp}, given {given})', {
          drug: line.drug,
          drawnUp: amount(line.drawnUp ?? 0, line.unit),
          given: amount(line.given, line.unit),
        }),
      });
    }
    if (line.wasted !== null && line.witnesses.length === 0) {
      out.push({ key: `controlled_witness:${line.key}`, text: t('{drug}: no witness named for the waste', { drug: line.drug }) });
    }
  }
  return out;
}

// --- The form ---

export interface ControlledDrugDraft {
  drugKey: string | null;
  /** The drug's name: a list name, or typed. */
  drug: string;
  drawnUp: string;
  wasted: string;
  unit: string;
  witness: StaffPick | null;
}

/** Nothing is filled in for the person. Picking a drug sets its usual unit only. */
export function emptyControlledDraft(): ControlledDrugDraft {
  return { drugKey: null, drug: '', drawnUp: '', wasted: '', unit: '', witness: null };
}

/** A typed amount, read strictly (`readTypedNumber`); zero is allowed. `bad` carries the sentence. */
function typedAmount(label: string, typed: string, notANumber: string): { value: number | null } | { bad: string } {
  const read = readTypedNumber(typed);
  if (!read.ok) return { bad: read.unclear ? typedNumberSentence(label) : notANumber };
  if (read.value === null || read.value >= 0) return { value: read.value };
  return { bad: notANumber };
}

export function readControlledDraft(
  draft: ControlledDrugDraft,
): { ok: true; value: ControlledDrugValue } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const drug = draft.drug.trim();
  if (drug === '') errors.push(t('Choose the drug.'));
  const drawn = typedAmount('Drawn up', draft.drawnUp, t('Drawn up: type a number.'));
  const waste = typedAmount('Wasted', draft.wasted, t('Wasted: type a number.'));
  if ('bad' in drawn) errors.push(drawn.bad);
  if ('bad' in waste) errors.push(waste.bad);
  const drawnUp = 'value' in drawn ? drawn.value : null;
  const wasted = 'value' in waste ? waste.value : null;
  if ('value' in drawn && 'value' in waste && drawnUp === null && wasted === null) {
    errors.push(t('Type the amount drawn up, the amount wasted, or both.'));
  }
  const unit = draft.unit.trim();
  if (unit === '') errors.push(t('Choose the unit.'));
  if (errors.length > 0) return { ok: false, errors };
  const witness = draft.witness && draft.witness.name.trim() !== '' ? draft.witness : null;
  return {
    ok: true,
    value: {
      drug,
      drugKey: draft.drugKey,
      drawnUp,
      wasted,
      unit,
      witnessUserId: witness?.userId ?? null,
      witnessName: witness ? witness.name.trim() : null,
    },
  };
}

/** One log entry as a line of the record: "Ketamine: drawn up 200 mg, wasted 50 mg, witness Rana Aziz". */
export function controlledEntryText(e: Pick<PhoneControlledDrug, 'drug' | 'drawnUp' | 'wasted' | 'unit' | 'witnessName'>): string {
  const parts: string[] = [];
  if (e.drawnUp !== null) parts.push(t('drawn up {amount}', { amount: amount(e.drawnUp, e.unit) }));
  if (e.wasted !== null) parts.push(t('wasted {amount}', { amount: amount(e.wasted, e.unit) }));
  if (e.witnessName) parts.push(t('witness {name}', { name: e.witnessName }));
  return `${e.drug}: ${parts.join(', ')}`;
}
