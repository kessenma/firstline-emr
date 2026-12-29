// apps/mobile/src/utils/anesthesia/dripForm.ts
// What the three drip forms hold while a person fills them, and how they are read. Pure.
//
// THE APP NEVER PROPOSES A DOSE, A RATE OR A TOTAL. Every number field starts empty and no
// placeholder, button or hint suggests one. A start has no unit chosen. A rate and a total are
// read as typed: the number is not rounded and its unit is not converted.
//
// Two things are carried, and neither is a number:
// - A change of rate starts on the unit the drip's rate is in now, the one a person chose for
//   this drip. It can be changed; the number is still typed.
// - A stop keeps the drip's drug, strength and route, as every step does, so each entry reads
//   alone.
//
// The total of a stop is optional. It is `taken` only when the person tapped to use the figure
// the form showed and then left the number, its unit and the stop's time as they were; anything
// typed or changed after that makes it `typed`.
import {
  INFUSION_LIMITS,
  numberAsTyped,
  padNumber,
  unclearPadValue,
  type CaseInfusionStep,
  type Infusion,
  type InfusionTotalSource,
} from '@firstline/shared/anesthesia';
import type { DripFigure } from './drips';
import { currentRate } from './drips';
import type { InfusionStepValue } from './rows';

type Read<T> = { ok: true; value: T } | { ok: false; error: string };

const tooLong = (label: string, max: number) => `${label} can be at most ${max} characters.`;

// --- Start ---

export interface DripStartDraft {
  drugKey: string | null;
  /** A typed drug, while none of the list is chosen. */
  drug: string;
  strength: string;
  route: string;
  rate: string;
  rateUnit: string;
}

/** Nothing is filled in for the person: no drug, no rate, no unit, no route. */
export function emptyDripStart(): DripStartDraft {
  return { drugKey: null, drug: '', strength: '', route: '', rate: '', rateUnit: '' };
}

function readRate(rate: string, unit: string): Read<{ rate: number; rateUnit: string }> {
  const unclear = unclearPadValue('Rate', rate);
  if (unclear) return { ok: false, error: unclear };
  const n = padNumber(rate);
  if (n === null) return { ok: false, error: 'Type the rate.' };
  if (!(n > 0)) return { ok: false, error: 'The rate must be above 0. To end a drip, stop it.' };
  const rateUnit = unit.trim();
  if (rateUnit === '') return { ok: false, error: "Choose the rate's unit, or type one." };
  if (rateUnit.length > INFUSION_LIMITS.unitMax) return { ok: false, error: tooLong('The unit', INFUSION_LIMITS.unitMax) };
  return { ok: true, value: { rate: n, rateUnit } };
}

/** `listName`: the name of the list drug chosen, when one is. */
export function readDripStart(draft: DripStartDraft, listName: string | null): Read<Extract<InfusionStepValue, { step: 'start' }>> {
  const drug = (draft.drugKey ? (listName ?? '') : draft.drug).trim();
  if (drug === '') return { ok: false, error: 'Choose the drug, or type one.' };
  if (drug.length > INFUSION_LIMITS.drugMax) return { ok: false, error: tooLong('The drug', INFUSION_LIMITS.drugMax) };
  const strength = draft.strength.trim();
  if (strength.length > INFUSION_LIMITS.strengthMax) return { ok: false, error: tooLong('The strength', INFUSION_LIMITS.strengthMax) };
  const route = draft.route.trim();
  if (route.length > INFUSION_LIMITS.routeMax) return { ok: false, error: tooLong('The route', INFUSION_LIMITS.routeMax) };
  const rate = readRate(draft.rate, draft.rateUnit);
  if (!rate.ok) return rate;
  return {
    ok: true,
    value: { step: 'start', drug, drugKey: draft.drugKey, strength: strength || null, route: route || null, ...rate.value },
  };
}

// --- The drip a later step belongs to ---

type DripIdentity = Pick<CaseInfusionStep, 'infusionId' | 'drug' | 'drugKey' | 'strength' | 'route'>;

/** What every later step of a drip repeats, taken from its start (or its first entry on this phone). */
export function dripIdentity(drip: Infusion): DripIdentity {
  const first = drip.start ?? drip.rates[0] ?? drip.stops[0];
  return {
    infusionId: drip.infusionId,
    drug: drip.drug.trim(),
    drugKey: first?.drugKey ?? null,
    strength: first?.strength ?? null,
    route: first?.route ?? null,
  };
}

// --- A change of rate ---

export interface DripRateDraft {
  rate: string;
  rateUnit: string;
}

/** The number is empty. The unit is the one this drip's rate is in now (a person chose it). */
export function dripRateDraftFor(drip: Infusion): DripRateDraft {
  return { rate: '', rateUnit: (currentRate(drip)?.rateUnit ?? '').trim() };
}

export function readDripRate(drip: Infusion, draft: DripRateDraft): Read<Extract<InfusionStepValue, { step: 'rate' }>> {
  const rate = readRate(draft.rate, draft.rateUnit);
  if (!rate.ok) return rate;
  return { ok: true, value: { step: 'rate', ...dripIdentity(drip), ...rate.value } };
}

// --- Stop ---

export interface TakenFigure {
  amount: number;
  unit: string;
  /** The stop's time the figure was worked out for: the entry is saved at this moment. */
  atMs: number;
}

export interface DripStopDraft {
  total: string;
  totalUnit: string;
  /** Set by the tap that took the figure; cleared by anything typed or changed after it. */
  taken: TakenFigure | null;
}

/** The total and its unit start empty, whatever the mission's setting. */
export function emptyDripStop(): DripStopDraft {
  return { total: '', totalUnit: '', taken: null };
}

/** The one tap that takes the figure: it fills the total and its unit and remembers the moment. */
export function takeFigure(figure: DripFigure | null, atMs: number): DripStopDraft | null {
  if (!figure || figure.kind !== 'figure') return null;
  return { total: numberAsTyped(figure.amount), totalUnit: figure.unit, taken: { amount: figure.amount, unit: figure.unit, atMs } };
}

/** `taken` only while the number and the unit are still the figure's. */
export function stopTotalSource(draft: DripStopDraft): InfusionTotalSource {
  const t = draft.taken;
  return t && draft.total === numberAsTyped(t.amount) && draft.totalUnit.trim() === t.unit ? 'taken' : 'typed';
}

export function readDripStop(drip: Infusion, draft: DripStopDraft): Read<Extract<InfusionStepValue, { step: 'stop' }>> {
  const base = { step: 'stop' as const, ...dripIdentity(drip) };
  if (draft.total.trim() === '') return { ok: true, value: { ...base, total: null } };
  // A taken figure is the number the app showed, with its unit. It is not read back as typed
  // text: the rule for typed numbers (2.5 or 2500?) is for what a person typed.
  if (stopTotalSource(draft) === 'taken' && draft.taken) {
    return { ok: true, value: { ...base, total: { amount: draft.taken.amount, unit: draft.taken.unit, source: 'taken' } } };
  }
  const unclear = unclearPadValue('Total', draft.total);
  if (unclear) return { ok: false, error: unclear };
  const n = padNumber(draft.total);
  if (n === null || n < 0) return { ok: false, error: 'Type the total as a number, or leave it empty.' };
  const unit = draft.totalUnit.trim();
  if (unit === '') return { ok: false, error: "Choose the total's unit, or type one." };
  if (unit.length > INFUSION_LIMITS.unitMax) return { ok: false, error: tooLong('The unit', INFUSION_LIMITS.unitMax) };
  return { ok: true, value: { ...base, total: { amount: n, unit, source: 'typed' } } };
}
