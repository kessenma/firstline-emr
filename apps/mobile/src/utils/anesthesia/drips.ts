// Docs: https://docs.firstline.care/clinicians/anesthesia/drips/
// apps/mobile/src/utils/anesthesia/drips.ts
// Drips on the phone (round 2 of the plan, D7): what the charting screens read from a case's
// drip entries, and the one figure the Stop form may show. Pure.
//
// THE APP NEVER PROPOSES A DOSE, A RATE OR A TOTAL. Nothing here offers a rate, fills a field,
// converts a unit or rounds what a person typed. A rate and a total are written as typed, in
// their units as typed (the shared rateText and dripTotalText, the words the web's record uses).
//
// The one worked-out number is `dripFigure`: what the charted rates and the times between them
// add up to. The Stop form shows it only when the mission's Anesthesia settings switch it on
// (off unless a lead turned it on), beside the empty total field, and it is saved only when the
// person taps to take it; the entry then says `taken`, and `typed` otherwise. Its working stands
// under it (each rate times the time it ran, to the second), so anyone can redo it from the
// screen. It exists only for rates that are a plain amount per hour or per minute, all in one
// amount. For anything else (a rate per kg, a unit the form does not list, rates in different
// amounts) there is no figure, and the form says so in one sentence.
//
// DRAFT, NOT YET CHECKED BY A CLINICIAN: the lists of units below. They are units to choose
// from, never rates; a new drip starts with none chosen (dripForm.ts).
import {
  UNITS,
  byHappened,
  dripNoStopLine,
  formatMinutes,
  infusionLines,
  infusionsOf,
  numberAsTyped,
  rateText,
  toMs,
  type CaseInfusionStep,
  type Infusion,
} from '@firstline/shared/anesthesia';
import { screenReader } from './reader';

// --- Units a person can choose (never a rate) ---

/** The amounts a drip's rate and total can be in: the dose form's units that are an amount. */
export const DRIP_AMOUNT_UNITS: readonly string[] = UNITS.filter((u) => u !== '%');
const PER = ['h', 'min'] as const;
type Per = (typeof PER)[number];

/** A plain amount per hour or per minute: the only rates a figure is worked out for. */
export const PLAIN_RATE_UNITS: readonly string[] = DRIP_AMOUNT_UNITS.flatMap((amount) => PER.map((per) => `${amount}/${per}`));
/** Rates per kg the form also lists. They are kept as typed and never worked out. */
export const PER_KG_RATE_UNITS: readonly string[] = ['mcg/kg/min', 'mcg/kg/h', 'mg/kg/h', 'ml/kg/h'];
/** Every rate unit the form lists; a person can also type another. */
export const RATE_UNITS: readonly string[] = [...PLAIN_RATE_UNITS, ...PER_KG_RATE_UNITS];

/** The amount and the time of a plain rate unit from the form's list, or null for any other unit. */
export function plainRateUnit(unit: string | null | undefined): { amount: string; per: Per } | null {
  const typed = (unit ?? '').trim();
  if (!PLAIN_RATE_UNITS.includes(typed)) return null;
  const [amount, per] = typed.split('/');
  return { amount: amount!, per: per as Per };
}

// --- What ran, and for how long ---

export interface RatePeriod {
  /** The entry that set this rate (the start, or a change of rate). */
  stepId: string;
  rate: number;
  rateUnit: string;
  fromMs: number;
  /** The next change of rate, or the moment asked about (the stop). */
  untilMs: number;
  /** How long this rate ran, in whole seconds: what the figure and its working use. */
  seconds: number;
}

/**
 * Each rate of a drip with the time it ran, oldest first, up to `untilMs` (the stop's time, or
 * now for a drip still running). Null when the drip's start is not on this phone, when an entry
 * has no rate or time, or when `untilMs` is before an entry: nothing is guessed.
 */
export function ratePeriods(drip: Infusion, untilMs: number): RatePeriod[] | null {
  if (!drip.start) return null;
  const rated = byHappened([drip.start, ...drip.rates]);
  const out: RatePeriod[] = [];
  for (let i = 0; i < rated.length; i += 1) {
    const step = rated[i]!;
    const fromMs = toMs(step.happenedAt);
    const next = i + 1 < rated.length ? toMs(rated[i + 1]!.happenedAt) : untilMs;
    const unit = (step.rateUnit ?? '').trim();
    if (fromMs === null || next === null || step.rate === null || !(step.rate > 0) || unit === '' || next < fromMs) return null;
    out.push({ stepId: step.id, rate: step.rate, rateUnit: unit, fromMs, untilMs: next, seconds: Math.round((next - fromMs) / 1000) });
  }
  return out;
}

/**
 * "20 ml/h for 42 min", "15 ml/h for 1 h 10 min 5 s": each rate as typed and how long it ran, one
 * per line. To the second, the same way the figure's working gives it, so one time is not said
 * two ways on one form.
 */
export function ratePeriodsLines(periods: readonly RatePeriod[]): string[] {
  return periods.map((p) => `${rateText(p)} for ${exactDuration(p.seconds)}`);
}

// --- The figure ---

export const FIGURE_NOT_PLAIN = 'No figure is worked out: this rate is not a plain amount per hour or per minute.';
export const FIGURE_MIXED = 'No figure is worked out: the rates are in different amounts.';
export const FIGURE_NO_TIMES = 'No figure is worked out: the start or a time of this drip is not on this phone.';

export type DripFigure =
  | {
      kind: 'figure';
      /** The number the form shows and, when taken, saves. */
      amount: number;
      /** The amount the rates are in, as typed in their unit ("ml" of "ml/h"). */
      unit: string;
      /** "31.5 ml" */
      text: string;
      /** "20 ml/h × 42 min + 15 ml/h × 1 h 10 min": each rate and the time it ran, to the second. */
      working: string;
    }
  | { kind: 'none'; why: string };

const SECONDS_PER: Record<Per, number> = { h: 3600, min: 60 };

/** "42 min", "1 h 10 min 5 s", "40 s": a length of time to the second, with no part left out by rounding. */
export function exactDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const min = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const parts = [h > 0 ? `${h} h` : '', min > 0 ? `${min} min` : '', sec > 0 ? `${sec} s` : ''].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : '0 s';
}

/**
 * The figure as it is shown and saved: two decimals from 1 up, or three significant figures
 * when it is below 1, so a small amount is not rounded away. From 1 up a third decimal would
 * give a number such as 1.854, the shape this app refuses as unclear when it is typed (2.5 or
 * 2500?); the figure never has it. Only this worked-out number is ever rounded; nothing a
 * person typed is.
 */
export function roundFigure(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const decimals = n >= 1 ? 2 : Math.min(9, 2 - Math.floor(Math.log10(n)));
  return Number(n.toFixed(decimals));
}

/**
 * What the charted rates and their times add up to at `untilMs`: the sum of each rate times
 * how long it ran, in whole seconds. Only for rates that are all a plain amount per hour or per minute of the
 * form's list, in one amount. Never for a rate per kg, a typed unit, or rates in different
 * amounts: then it says why, and no number exists.
 */
export function dripFigure(drip: Infusion, untilMs: number): DripFigure {
  const periods = ratePeriods(drip, untilMs);
  if (!periods || periods.length === 0) return { kind: 'none', why: FIGURE_NO_TIMES };
  const units = periods.map((p) => plainRateUnit(p.rateUnit));
  if (units.some((u) => u === null)) return { kind: 'none', why: FIGURE_NOT_PLAIN };
  const amount = units[0]!.amount;
  if (units.some((u) => u!.amount !== amount)) return { kind: 'none', why: FIGURE_MIXED };
  let sum = 0;
  periods.forEach((p, i) => {
    sum += (p.rate * p.seconds) / SECONDS_PER[units[i]!.per];
  });
  const rounded = roundFigure(sum);
  return {
    kind: 'figure',
    amount: rounded,
    unit: amount,
    text: `${numberAsTyped(rounded)} ${amount}`,
    working: periods.map((p) => `${rateText(p)} × ${exactDuration(p.seconds)}`).join(' + '),
  };
}

/**
 * What the Stop form shows beside the total field. With the mission's setting off there is
 * nothing at all: no number is worked out, shown or kept anywhere.
 */
export function figureAtStop(input: { settingOn: boolean; drip: Infusion; stopAtMs: number }): DripFigure | null {
  return input.settingOn ? dripFigure(input.drip, input.stopAtMs) : null;
}

// --- Lines for the charting screens ---

export const DRIP_STOPPED_TWICE = 'stopped twice';

/** The rate in force: the newest start or change of rate that counts. Null when none is on this phone. */
export function currentRate(drip: Infusion): CaseInfusionStep | null {
  const rated = byHappened([...(drip.start ? [drip.start] : []), ...drip.rates]);
  return rated.length > 0 ? rated[rated.length - 1]! : null;
}

/** "Made-up drug · 20 ml/h · running 42 min": one line of text for a drip that has no stop. */
export function runningDripLine(drip: Infusion, nowMs: number): string {
  const rate = currentRate(drip);
  const since = toMs((drip.start ?? rate)?.happenedAt);
  const parts = [drip.drug.trim()];
  if (rate) parts.push(rateText(rate));
  parts.push(since === null ? 'running' : `running ${formatMinutes(Math.max(0, nowMs - since))}`);
  return parts.join(' · ');
}

/**
 * The line of a drip that has no stop. While the case runs: the drug, the rate in force and how
 * long it has run. Once the case is over (`caseOver`: its end is charted, or the record is
 * signed) the phone cannot know that the drip runs, so it says neither "running" nor a length
 * of time that would count on for ever: "Made-up drug drip: no stop charted, started 14:10",
 * the sentence the Missing list and the web use. The line is the same whatever the time is now.
 * Nothing is stopped or totalled for anyone.
 */
export function dripLine(drip: Infusion, nowMs: number, caseOver: boolean): string {
  return caseOver ? dripNoStopLine(drip, screenReader()) : runningDripLine(drip, nowMs);
}

/** The drips of a case with no stop that counts, in the order they were started. */
export function runningDrips<T extends CaseInfusionStep>(steps: readonly T[]): Infusion<T>[] {
  return infusionsOf(steps).filter((d) => d.running);
}

/** "1 drip still running" / "2 drips still running", or null when none is. For the After tab and the Missing list. */
export function dripsStillRunningLine(steps: readonly CaseInfusionStep[]): string | null {
  const n = runningDrips(steps).length;
  if (n === 0) return null;
  return `${n} ${n === 1 ? 'drip' : 'drips'} still running`;
}

// --- The Summary ---

export interface DripSummary {
  id: string;
  /** "Made-up drug · strength 10 mg/mL · IV" */
  title: string;
  /** Each rate with its time and how long it ran, then the stop and the total a person entered. */
  lines: string[];
}

/**
 * Every drip of a case for the Summary, in the web record's words (shared infusionLines): what
 * was charted, in order. A total is the one a person entered, with `typed` or `taken` after it;
 * nothing is worked out here, whatever the mission's setting.
 */
export function dripSummaries(steps: readonly CaseInfusionStep[]): DripSummary[] {
  return infusionLines(steps).map((drip) => {
    const lines: string[] = [];
    if (drip.startNote) lines.push(drip.startNote);
    for (const r of drip.rates) {
      lines.push(`${r.time}  ${r.what === 'start' ? 'Started at' : 'Rate changed to'} ${r.rate}${r.ranFor ? ` · ran ${r.ranFor}` : ''}`);
    }
    lines.push(drip.stopped);
    for (const s of drip.stops) lines.push(drip.stops.length > 1 ? `${s.time}  Total: ${s.total}` : `Total: ${s.total}`);
    return { id: drip.id, title: drip.detail ? `${drip.drug} · ${drip.detail}` : drip.drug, lines };
  });
}
