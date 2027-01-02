// packages/shared/src/anesthesia/infusions.ts
// Drips (docs/features/anesthesia/round-2/contract.md, "case_infusion_steps"). A drip is a set of
// entries in their own table: a start (drug, rate and unit as typed), any number of rate
// changes, and a stop with the total a person fills in. Entries are never edited, so each
// change of rate is its own entry; a wrong one is struck and replaced like any entry.
//
// NOTHING HERE PROPOSES A RATE OR A TOTAL, and nothing converts a unit. The server stores what
// was typed. A worked-out figure beside the total field is the charting screen's (a mission's
// setting switches it on); `totalSource` keeps whether the person typed the total or took that
// figure. A drip never feeds the local anesthetic check (plan D19). Pure.
import type { I18n } from '../i18n';
import { camelKeys, isUuid, type ServerEntryFields, type ValidationResult } from './api';
import { blank, listed, num, oneOf, text } from './bodyRead';
import { formatClock } from './clock';
import { active, byHappened } from './entries';
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { EntryBase } from './types';

export const INFUSION_STEPS_TABLE = 'case_infusion_steps';
/** The route segment Phase 5B gives the table: /api/anesthesia/infusion-steps. */
export const INFUSION_STEPS_SEGMENT = 'infusion-steps';

export const INFUSION_STEP_KINDS = ['start', 'rate', 'stop'] as const;
export type InfusionStepKind = (typeof INFUSION_STEP_KINDS)[number];

/** Whether the total of a stop was typed by a person or taken from the screen's figure. */
export const INFUSION_TOTAL_SOURCES = ['typed', 'taken'] as const;
export type InfusionTotalSource = (typeof INFUSION_TOTAL_SOURCES)[number];

export const INFUSION_LIMITS = { drugMax: 255, drugKeyMax: 64, strengthMax: 64, routeMax: 64, unitMax: 32 } as const;

/** One entry of a drip, as the screens hold it. */
export interface CaseInfusionStep extends EntryBase {
  /** The id of the drip's start entry. A start carries its own id here. */
  infusionId: string;
  step: InfusionStepKind;
  /** Drug as shown: a list name or free text. On every step, so one entry reads alone. */
  drug: string;
  /** Key in the drug list when it came from there. */
  drugKey: string | null;
  /** Strength as typed. Never parsed. */
  strength: string | null;
  route: string | null;
  /** On a start and a rate change: the rate as typed. Null on a stop. */
  rate: number | null;
  /** The rate's unit as typed ("ml/h", "mcg/kg/min"). Never converted. */
  rateUnit: string | null;
  /** On a stop: the total the person filled in. Null on a start and a rate change. */
  total: number | null;
  /** The total's unit as typed. Never converted. */
  totalUnit: string | null;
  totalSource: InfusionTotalSource | null;
}

/** The row the server stores and sends. */
export type CaseInfusionStepRow = CaseInfusionStep & ServerEntryFields;

/** The table's own fields of a body. The entry fields (id, caseId, times, author) are read by the entry validator. */
export type InfusionStepFields = Pick<
  CaseInfusionStep,
  'infusionId' | 'step' | 'drug' | 'drugKey' | 'strength' | 'route' | 'rate' | 'rateUnit' | 'total' | 'totalUnit' | 'totalSource'
>;

/**
 * Reads the drip fields of an entry body (camelCase or column names).
 * - start and rate: `rate` (above 0) and `rateUnit`; no total.
 * - stop: no rate; `total` is optional (0 or more) and needs `totalUnit` and `totalSource`.
 * - a start names itself: `infusionId` equals `id`.
 */
export function validateInfusionStepFields(body: unknown): ValidationResult<InfusionStepFields> {
  const b = camelKeys(body);
  if (!b) return { ok: false, errors: ['Send the fields as a JSON object.'] };
  const errors: string[] = [];

  const step = oneOf(b.step, INFUSION_STEP_KINDS);
  if (step === null) errors.push(`step must be ${listed(INFUSION_STEP_KINDS)}.`);

  const infusionId = isUuid(b.infusionId) ? b.infusionId.toLowerCase() : '';
  if (infusionId === '') errors.push('infusionId must be a uuid.');
  if (step === 'start' && infusionId !== '' && isUuid(b.id) && b.id.toLowerCase() !== infusionId) {
    errors.push('A start carries its own id as infusionId.');
  }

  const read = (key: string, max: number): string | null => {
    const t = text(b[key], max);
    if (t === undefined) errors.push(`${key} must be text of at most ${max} characters.`);
    return t ?? null;
  };
  const drug = read('drug', INFUSION_LIMITS.drugMax);
  if (drug === null && !errors.some((e) => e.startsWith('drug '))) errors.push('drug is needed.');
  const drugKey = read('drugKey', INFUSION_LIMITS.drugKeyMax);
  const strength = read('strength', INFUSION_LIMITS.strengthMax);
  const route = read('route', INFUSION_LIMITS.routeMax);

  let rate: number | null = null;
  let rateUnit: string | null = null;
  let total: number | null = null;
  let totalUnit: string | null = null;
  let totalSource: InfusionTotalSource | null = null;

  if (step === 'stop') {
    if (!blank(b, 'rate') || !blank(b, 'rateUnit')) errors.push('A stop has no rate.');
    if (!blank(b, 'total')) {
      total = num(b.total);
      if (total === null || total < 0) errors.push('total must be a number of 0 or more.');
      totalUnit = read('totalUnit', INFUSION_LIMITS.unitMax);
      if (totalUnit === null) errors.push('totalUnit is needed with a total.');
      totalSource = oneOf(b.totalSource, INFUSION_TOTAL_SOURCES);
      if (totalSource === null) errors.push(`totalSource must be ${listed(INFUSION_TOTAL_SOURCES)}.`);
    } else if (!blank(b, 'totalUnit') || !blank(b, 'totalSource')) {
      errors.push('totalUnit and totalSource are only for a total.');
    }
  } else if (step !== null) {
    rate = num(b.rate);
    if (rate === null || rate <= 0) errors.push('rate must be a number above 0.');
    rateUnit = read('rateUnit', INFUSION_LIMITS.unitMax);
    if (rateUnit === null) errors.push('rateUnit is needed.');
    if (!blank(b, 'total') || !blank(b, 'totalUnit') || !blank(b, 'totalSource')) {
      errors.push('Only a stop has a total.');
    }
  }

  if (errors.length > 0 || step === null || drug === null) return { ok: false, errors };
  return {
    ok: true,
    value: { infusionId, step, drug, drugKey, strength, route, rate, rateUnit, total, totalUnit, totalSource },
  };
}

/** One drip, put together from its entries that count (struck ones are left out). */
export interface Infusion<T extends CaseInfusionStep = CaseInfusionStep> {
  infusionId: string;
  /** Null while the start has not arrived (a stop can reach the server before its start). */
  start: T | null;
  /** Rate changes, oldest first. */
  rates: T[];
  /** Stops, oldest first. More than one when two phones stopped the same drip. */
  stops: T[];
  /** The drug as the start shows it, else as the first entry shows it. */
  drug: string;
  /** No stop that counts yet. */
  running: boolean;
  /** Two or more stops that count: the screen says "stopped twice". */
  stoppedTwice: boolean;
}

/** Every drip of a case, in the order of its first entry. Struck entries do not count. */
export function infusionsOf<T extends CaseInfusionStep>(steps: readonly T[]): Infusion<T>[] {
  const byId = new Map<string, T[]>();
  for (const s of byHappened(active(steps))) {
    const list = byId.get(s.infusionId);
    if (list) list.push(s);
    else byId.set(s.infusionId, [s]);
  }
  return [...byId.entries()].map(([infusionId, list]) => {
    const start = list.find((s) => s.step === 'start') ?? null;
    const stops = list.filter((s) => s.step === 'stop');
    return {
      infusionId,
      start,
      rates: list.filter((s) => s.step === 'rate'),
      stops,
      drug: (start ?? list[0]).drug,
      running: stops.length === 0,
      stoppedTwice: stops.length > 1,
    };
  });
}

/** The drips with no stop that counts: what a hand-over screen lists as running. */
export function runningInfusions<T extends CaseInfusionStep>(steps: readonly T[]): Infusion<T>[] {
  return infusionsOf(steps).filter((i) => i.running);
}

/**
 * A drip with no stop that counts, once its case is over (the end charted, or the record
 * signed): "Made-up drug drip: no stop charted, started 14:10". The record cannot know whether
 * the drip went on, so it does not say "running" and counts no time: it says what is charted.
 * Nothing is stopped, totalled or filled in for anyone; a person can still chart the stop.
 * With no start on the record, the time reads "not charted".
 */
export function dripNoStopLine(drip: Pick<Infusion, 'drug' | 'start'>, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  return t('{drug} drip: no stop charted, started {time}', {
    drug: drip.drug.trim(),
    time: drip.start ? formatClock(drip.start.happenedAt) : t('not charted'),
  });
}

/**
 * A stored number exactly as it reads: never rounded and never in exponent form, so a rate of
 * 0.0125 reads 0.0125. (formatAmount in totals.ts keeps three decimals; a rate and a drip's
 * total are shown as typed.)
 */
export function numberAsTyped(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const s = String(n);
  if (!/e/i.test(s)) return s;
  const [mantissa, exponent] = s.toLowerCase().split('e');
  const negative = mantissa.startsWith('-');
  const plain = mantissa.replace('-', '');
  const point = plain.indexOf('.') === -1 ? plain.length : plain.indexOf('.');
  const digits = plain.replace('.', '');
  const at = point + Number(exponent);
  const out =
    at <= 0 ? `0.${'0'.repeat(-at)}${digits}` : at >= digits.length ? `${digits}${'0'.repeat(at - digits.length)}` : `${digits.slice(0, at)}.${digits.slice(at)}`;
  return negative ? `-${out}` : out;
}
