// Units for height, weight and temperature (Q74): the viewer's preference, exact conversion
// factors, display rounding and the entry toggles' "converter". Pure; web and phone both use it.
//
// Values are stored as entered with their UCUM unit (P4-0). Conversion happens only to show a
// value in the viewer's units, to work out BMI, and when someone flips an entry field's unit
// toggle (the typed number is converted so the field doubles as a converter).
//
// Rounding rules:
// - a value shown in the unit it was entered in keeps its own digits (up to two decimals);
// - a converted value is rounded to one decimal (`DISPLAY_DECIMALS`), trailing zero dropped;
// - feet and inches: whole feet, inches to one decimal, 12 in carries to the next foot;
// - a height typed as feet and inches is stored as total inches rounded to two decimals.
//
// Typed numbers are read strictly by `readTypedNumber` (typedNumber.ts).

import { createI18n, currentI18n, msg, shownNumbersIn, type I18n } from "../i18n";
import { isUnclearNumber, readTypedNumber, typedNumberHelp, type TypedNumberRead } from "./typedNumber";

const ENGLISH: I18n = createI18n("en");

/** The units a person sees and types in: metric (kg, cm, °C) or US (lb, ft/in, °F). */
export type UnitSystem = "metric" | "us";

export const UNIT_SYSTEMS: readonly UnitSystem[] = ["metric", "us"];

/** Everyone starts on metric until they pick otherwise (Q74). */
export const DEFAULT_UNIT_SYSTEM: UnitSystem = "metric";

export const UNIT_SYSTEM_LABELS: Record<UnitSystem, string> = {
  metric: "Metric (kg, cm, °C)",
  us: "US (lb, ft/in, °F)",
};

export function isUnitSystem(value: unknown): value is UnitSystem {
  return value === "metric" || value === "us";
}

/** `value` when it is a unit system, else the default (metric). */
export function unitSystemOr(value: unknown, fallback: UnitSystem = DEFAULT_UNIT_SYSTEM): UnitSystem {
  return isUnitSystem(value) ? value : fallback;
}

export type MeasureKind = "height" | "weight" | "temperature";

/** UCUM codes this file converts between (the ones `patient_observations.unit` holds). */
export const UCUM_UNITS = {
  cm: "cm",
  m: "m",
  inch: "[in_i]",
  foot: "[ft_i]",
  kg: "kg",
  g: "g",
  lb: "[lb_av]",
  celsius: "Cel",
  fahrenheit: "[degF]",
} as const;

/** Exact by definition (international yard and pound, 1959). */
export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const IN_PER_FT = 12;

/** Decimals of a converted value as shown. */
export const DISPLAY_DECIMALS = 1;

interface UnitDef {
  kind: MeasureKind;
  system: UnitSystem;
  label: string;
  /** To the kind's base unit (cm, kg, °C). */
  toBase: (v: number) => number;
  fromBase: (v: number) => number;
}

const UNITS: Record<string, UnitDef> = {
  cm: { kind: "height", system: "metric", label: "cm", toBase: (v) => v, fromBase: (v) => v },
  m: { kind: "height", system: "metric", label: "m", toBase: (v) => v * 100, fromBase: (v) => v / 100 },
  "[in_i]": {
    kind: "height",
    system: "us",
    label: "in",
    toBase: (v) => v * CM_PER_IN,
    fromBase: (v) => v / CM_PER_IN,
  },
  "[ft_i]": {
    kind: "height",
    system: "us",
    label: "ft",
    toBase: (v) => v * IN_PER_FT * CM_PER_IN,
    fromBase: (v) => v / (IN_PER_FT * CM_PER_IN),
  },
  kg: { kind: "weight", system: "metric", label: "kg", toBase: (v) => v, fromBase: (v) => v },
  g: { kind: "weight", system: "metric", label: "g", toBase: (v) => v / 1000, fromBase: (v) => v * 1000 },
  "[lb_av]": {
    kind: "weight",
    system: "us",
    label: "lb",
    toBase: (v) => v * KG_PER_LB,
    fromBase: (v) => v / KG_PER_LB,
  },
  Cel: { kind: "temperature", system: "metric", label: "°C", toBase: (v) => v, fromBase: (v) => v },
  "[degF]": {
    kind: "temperature",
    system: "us",
    label: "°F",
    toBase: (v) => ((v - 32) * 5) / 9,
    fromBase: (v) => (v * 9) / 5 + 32,
  },
};

/** Height, weight or temperature for a unit this file knows, else null. */
export function measureKindOf(ucum: string | null | undefined): MeasureKind | null {
  return (ucum && UNITS[ucum]?.kind) || null;
}

/** The system a unit belongs to (cm → metric, [lb_av] → us), else null. */
export function unitSystemOfUnit(ucum: string | null | undefined): UnitSystem | null {
  return (ucum && UNITS[ucum]?.system) || null;
}

/** Short label of a known unit ("[lb_av]" → "lb"), else the code itself. */
export function measureUnitLabel(ucum: string): string {
  return UNITS[ucum]?.label ?? ucum;
}

/** The unit a value of this kind is shown in for this system. */
export function displayUnitFor(kind: MeasureKind, system: UnitSystem): string {
  if (kind === "height") return system === "us" ? UCUM_UNITS.inch : UCUM_UNITS.cm;
  if (kind === "weight") return system === "us" ? UCUM_UNITS.lb : UCUM_UNITS.kg;
  return system === "us" ? UCUM_UNITS.fahrenheit : UCUM_UNITS.celsius;
}

/**
 * `value` in `from` expressed in `to`, unrounded. Null when either unit is unknown, the two
 * measure different things, or the value isn't a finite number.
 */
export function convertMeasure(value: number, from: string, to: string): number | null {
  if (!Number.isFinite(value)) return null;
  const a = UNITS[from];
  const b = UNITS[to];
  if (!a || !b || a.kind !== b.kind) return null;
  if (from === to) return value;
  return b.fromBase(a.toBase(value));
}

/** Half away from zero, without binary-fraction slips (1.005 → 1.01). */
export function roundTo(n: number, decimals: number): number {
  if (!Number.isFinite(n)) return n;
  const f = 10 ** decimals;
  const r = Math.round(Math.abs(n) * f * (1 + Number.EPSILON)) / f;
  return n < 0 ? -r : r;
}

/** A number as text: up to `decimals` decimals, trailing zeros dropped. */
export function formatMeasureNumber(n: number, decimals = 2): string {
  const r = roundTo(n, decimals);
  return String(Object.is(r, -0) ? 0 : r);
}

/** Whole feet and inches (one decimal) of a length in inches; 12 in carries to the next foot. */
export function splitFeetInches(totalInches: number): { feet: number; inches: number } {
  const sign = totalInches < 0 ? -1 : 1;
  const abs = Math.abs(totalInches);
  let feet = Math.floor(abs / IN_PER_FT);
  let inches = roundTo(abs - feet * IN_PER_FT, DISPLAY_DECIMALS);
  if (inches >= IN_PER_FT) {
    feet += 1;
    inches = roundTo(inches - IN_PER_FT, DISPLAY_DECIMALS);
  }
  return { feet: sign * feet, inches: sign * inches };
}

/** Total inches of feet + inches, rounded to two decimals (what a ft/in entry stores). */
export function feetInchesToInches(feet: number, inches: number): number {
  return roundTo(feet * IN_PER_FT + inches, 2);
}

/** "5 ft 7 in", "5 ft 7.5 in", "6 ft 0 in"; under a foot just inches ("10 in"). */
export function formatFeetInches(totalInches: number): string {
  const { feet, inches } = splitFeetInches(totalInches);
  if (feet === 0) return `${formatMeasureNumber(inches, DISPLAY_DECIMALS)} in`;
  return `${feet} ft ${formatMeasureNumber(inches, DISPLAY_DECIMALS)} in`;
}

function withLabel(text: string, ucum: string): string {
  return `${text} ${measureUnitLabel(ucum)}`;
}

/** A value as entered: "170 cm", "179.7 lb", "37.2 °C" (up to two decimals). */
export function formatMeasureAsEntered(value: number, ucum: string): string {
  return withLabel(formatMeasureNumber(value), ucum);
}

export interface MeasureDisplay {
  /** As shown to this viewer: "5 ft 7 in", "81.5 kg", "98.6 °F". */
  text: string;
  /** True when `text` is a conversion (show `original` on hover or tap). */
  converted: boolean;
  /** The value as entered: "170 cm". */
  original: string;
  /** The number shown, in `unit` (for heights in ft/in: total inches). */
  value: number;
  unit: string;
}

/**
 * How a stored height, weight or temperature reads for a viewer on `system`. A value already in
 * that system's unit keeps its own digits; another unit is converted and rounded to one decimal.
 * Heights read as feet and inches on US. Null for units this file doesn't convert (show those
 * as they are).
 */
export function displayMeasure(
  value: number,
  ucum: string | null | undefined,
  system: UnitSystem,
  i18n: I18n = currentI18n(),
): MeasureDisplay | null {
  const m = measureInSystem(value, ucum, system);
  // The person's number format (docs/features/languages README D21) changes the text only.
  const format = i18n.formats.number;
  if (!m || format === "point") return m;
  return { ...m, text: shownNumbersIn(m.text, format), original: shownNumbersIn(m.original, format) };
}

function measureInSystem(value: number, ucum: string | null | undefined, system: UnitSystem): MeasureDisplay | null {
  if (!ucum || !Number.isFinite(value)) return null;
  const def = UNITS[ucum];
  if (!def) return null;
  const original = formatMeasureAsEntered(value, ucum);
  if (def.system === system) {
    // Same system: as entered (m and g too), except that US heights read as feet and inches.
    if (def.kind === "height" && system === "us") {
      const inches = convertMeasure(value, ucum, UCUM_UNITS.inch)!;
      return { text: formatFeetInches(inches), converted: false, original, value: inches, unit: UCUM_UNITS.inch };
    }
    return { text: original, converted: false, original, value, unit: ucum };
  }
  const target = displayUnitFor(def.kind, system);
  const n = roundTo(convertMeasure(value, ucum, target)!, DISPLAY_DECIMALS);
  const text =
    def.kind === "height" && system === "us"
      ? formatFeetInches(n)
      : withLabel(formatMeasureNumber(n, DISPLAY_DECIMALS), target);
  return { text, converted: true, original, value: n, unit: target };
}

// ---------------------------------------------------------------------------------------------
// Entry toggles: the unit a field is typed in, and the converter behind flipping it
// ---------------------------------------------------------------------------------------------

/** A height typed as two numbers (feet and inches); stored as total inches. */
export const FEET_INCHES = "ft_in";

/** The units an entry field offers, in toggle order. */
export const ENTRY_UNITS: Record<MeasureKind, readonly string[]> = {
  height: [UCUM_UNITS.cm, FEET_INCHES, UCUM_UNITS.inch],
  weight: [UCUM_UNITS.kg, UCUM_UNITS.lb],
  temperature: [UCUM_UNITS.celsius, UCUM_UNITS.fahrenheit],
};

/** Toggle label of an entry unit ("ft_in" → "ft/in"). */
export function entryUnitLabel(unit: string): string {
  return unit === FEET_INCHES ? "ft/in" : measureUnitLabel(unit);
}

/** The unit an entry field starts in for someone on `system`. */
export function entryUnitFor(kind: MeasureKind, system: UnitSystem): string {
  if (kind === "height") return system === "us" ? FEET_INCHES : UCUM_UNITS.cm;
  return displayUnitFor(kind, system);
}

/** What an entry field holds: one number, or feet and inches when `unit` is `ft_in`. */
export interface MeasureEntry {
  unit: string;
  value: string;
  feet?: string;
  inches?: string;
  /** What was typed before the last flip, so flipping straight back restores it exactly. */
  previous?: MeasureEntry;
}

export function emptyMeasureEntry(kind: MeasureKind, system: UnitSystem): MeasureEntry {
  const unit = entryUnitFor(kind, system);
  return unit === FEET_INCHES ? { unit, value: "", feet: "", inches: "" } : { unit, value: "" };
}

/** A typed number ("36,8" and Arabic digits accepted): null for empty, NaN for anything else,
 * including a number that could be read two ways ("2,500": 2.5 or 2500?). See typedNumber.ts. */
export function parseMeasureNumber(text: string | null | undefined): number | null {
  const read = readTypedNumber(text);
  return read.ok ? read.value : NaN;
}

export type EntryRead =
  | { ok: true; value: number | null; unit: string }
  | { ok: false; error: string };

const ENTER_A_NUMBER = msg("{label}: enter a number");
const ABOVE_ZERO = msg("{label}: enter a number above zero");

/**
 * The value and UCUM unit to store for what was typed. Empty gives `value: null`. Feet and
 * inches give total inches ([in_i]). Numbers must be above zero (inches may be zero). An
 * unclear number ("2,500") is refused with the sentence that says what to type. The
 * sentences are English unless a reader's translator is passed.
 */
export function readMeasureEntry(entry: MeasureEntry, label: string, i18n: I18n = ENGLISH): EntryRead {
  const refused = (read: TypedNumberRead): EntryRead => ({
    ok: false,
    error: isUnclearNumber(read) ? typedNumberHelp(label, i18n) : i18n.t(ENTER_A_NUMBER, { label }),
  });
  const aboveZero: EntryRead = { ok: false, error: i18n.t(ABOVE_ZERO, { label }) };
  if (entry.unit === FEET_INCHES) {
    const ftRead = readTypedNumber(entry.feet);
    if (!ftRead.ok) return refused(ftRead);
    const inRead = readTypedNumber(entry.inches);
    if (!inRead.ok) return refused(inRead);
    const ft = ftRead.value;
    const inch = inRead.value;
    if (ft === null && inch === null) return { ok: true, value: null, unit: UCUM_UNITS.inch };
    if ((ft ?? 0) < 0 || (inch ?? 0) < 0) return aboveZero;
    const total = feetInchesToInches(ft ?? 0, inch ?? 0);
    if (total <= 0) return aboveZero;
    return { ok: true, value: total, unit: UCUM_UNITS.inch };
  }
  const read = readTypedNumber(entry.value);
  if (!read.ok) return refused(read);
  const n = read.value;
  if (n === null) return { ok: true, value: null, unit: entry.unit };
  if (n <= 0) return aboveZero;
  return { ok: true, value: n, unit: entry.unit };
}

/**
 * The entry after flipping its unit toggle to `to`: a number typed so far is converted (one
 * decimal; feet and inches split as on display), so the field works as a converter. Text that
 * isn't a number is kept as typed. Flipping straight back, without typing in between, restores
 * what was typed (180 lb → 81.6 kg → 180 lb, not 179.9).
 */
export function switchEntryUnit(entry: MeasureEntry, to: string): MeasureEntry {
  if (entry.unit === to) return entry;
  const prev = entry.previous;
  if (prev && prev.unit === to && sameTyped(convertEntry(prev, entry.unit), entry)) {
    const { previous: _drop, ...restored } = prev;
    return restored;
  }
  const next = convertEntry(entry, to);
  const read = readMeasureEntry(entry, "");
  if (!read.ok || read.value === null) return next;
  const { previous: _old, ...typed } = entry;
  return { ...next, previous: typed };
}

function sameTyped(a: MeasureEntry, b: MeasureEntry): boolean {
  return a.unit === b.unit && a.value === b.value && (a.feet ?? "") === (b.feet ?? "") && (a.inches ?? "") === (b.inches ?? "");
}

function convertEntry(entry: MeasureEntry, to: string): MeasureEntry {
  const read = readMeasureEntry(entry, "");
  const blank: MeasureEntry = to === FEET_INCHES ? { unit: to, value: "", feet: "", inches: "" } : { unit: to, value: "" };
  if (!read.ok) {
    // Keep what was typed rather than lose it.
    if (to === FEET_INCHES) return { ...blank, feet: entry.value };
    return { ...blank, value: entry.unit === FEET_INCHES ? entry.feet ?? "" : entry.value };
  }
  if (read.value === null) return blank;
  const target = to === FEET_INCHES ? UCUM_UNITS.inch : to;
  const converted = convertMeasure(read.value, read.unit, target);
  if (converted === null) return blank;
  if (to === FEET_INCHES) {
    const { feet, inches } = splitFeetInches(converted);
    return { ...blank, feet: String(feet), inches: formatMeasureNumber(inches, DISPLAY_DECIMALS) };
  }
  // Exact when nothing was converted (ft/in → in).
  const decimals = read.unit === target ? 2 : DISPLAY_DECIMALS;
  return { ...blank, value: formatMeasureNumber(converted, decimals) };
}

/** The entry for a stored value, in its own unit (edit forms start from what was entered). */
export function measureEntryOf(value: number | null, ucum: string | null): MeasureEntry {
  return { unit: ucum ?? "", value: value == null ? "" : formatMeasureNumber(value) };
}

// ---------------------------------------------------------------------------------------------
// Typed height and weight on the patient (Patient Info, intake form)
// ---------------------------------------------------------------------------------------------

/** Units a typed patient height or weight may be stored in. */
export const TYPED_MEASURE_UNITS = {
  height: [UCUM_UNITS.cm, UCUM_UNITS.inch],
  weight: [UCUM_UNITS.kg, UCUM_UNITS.lb],
} as const;

export interface TypedMeasures {
  heightValue: number | null;
  heightUnit: string | null;
  weightValue: number | null;
  weightUnit: string | null;
}

export type TypedMeasuresRead =
  | { ok: true; value: Partial<TypedMeasures> }
  | { ok: false; error: string };

/**
 * The patient's typed height and weight from a request body (`heightValue` + `heightUnit`,
 * `weightValue` + `weightUnit`). A pair left out isn't changed; a null or empty value clears
 * it. A value needs a unit from `TYPED_MEASURE_UNITS` and must be a number above zero.
 */
export function readTypedMeasures(body: Record<string, unknown>): TypedMeasuresRead {
  const out: Partial<TypedMeasures> = {};
  for (const kind of ["height", "weight"] as const) {
    const vKey = `${kind}Value` as const;
    const uKey = `${kind}Unit` as const;
    if (!(vKey in body) && !(uKey in body)) continue;
    const raw = body[vKey];
    if (raw === null || raw === undefined || raw === "") {
      out[vKey] = null;
      out[uKey] = null;
      continue;
    }
    const read = typeof raw === "string" ? readTypedNumber(raw) : null;
    if (read && isUnclearNumber(read)) return { ok: false, error: typedNumberHelp(vKey) };
    const n = typeof raw === "number" ? raw : read?.ok ? read.value : NaN;
    if (n === null || !Number.isFinite(n) || n <= 0 || n >= 10000) {
      return { ok: false, error: `${vKey} must be a number above zero` };
    }
    const unit = body[uKey];
    const allowed: readonly string[] = TYPED_MEASURE_UNITS[kind];
    if (typeof unit !== "string" || !allowed.includes(unit)) {
      return { ok: false, error: `${uKey} must be one of ${allowed.join(", ")}` };
    }
    out[vKey] = roundTo(n, 2);
    out[uKey] = unit;
  }
  return { ok: true, value: out };
}
