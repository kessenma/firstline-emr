// apps/web/components/patient-chart/visits/visitsHelpers.ts
// Pure helpers for the Visits section, the latest-vitals card and the PDF: labels, value
// formatting, the vitals and labs forms (draft → request), the day's visit and the export shape.
// Values are stored as entered (Q74). They are shown in the viewer's units (`system`, from
// their settings) and converted only for display, BMI and the entry toggles (shared units.ts).
import { clinicalDateOr, currentI18n, displayNumber, plural, t } from "@firstline/shared/i18n";
import { VISIT_CONTEXT, shown } from "@/lib/i18n/labels";
import {
  DEFAULT_UNIT_SYSTEM,
  LOINC_SYSTEM,
  PRE_OP_LABS,
  VITAL_SIGNS,
  bmiForVisit,
  computeBmi,
  displayMeasure,
  emptyMeasureEntry,
  heightInMetres,
  isOutsideRange,
  isUnclearNumber,
  measureKindOf,
  readMeasureEntry,
  readTypedNumber,
  typedNumberHelp,
  vitalSignByCode,
  weightInKg,
  type EncounterClass,
  type EncounterRow,
  type EncounterStatus,
  type LabKey,
  type MeasureEntry,
  type MeasureKind,
  type ObservationInput,
  type ObservationRow,
  type UnitSystem,
  type UpdateObservationRequest,
  type VitalSignKey,
} from "@firstline/shared/visits";

export const CLASS_LABELS: Record<EncounterClass, string> = {
  AMB: "In person",
  VR: "Video",
  HH: "Home",
  FLD: "Field",
};

export const STATUS_LABELS: Record<EncounterStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  finished: "Finished",
  cancelled: "Cancelled",
  entered_in_error: "Removed",
};

/** Visit classes a clinician can pick for a new visit (video visits come from calls). */
export const PICKABLE_CLASSES: EncounterClass[] = ["AMB", "HH", "FLD", "VR"];
/** Statuses a clinician can set; removal has its own action. */
export const PICKABLE_STATUSES: Exclude<EncounterStatus, "entered_in_error">[] = [
  "in_progress",
  "finished",
  "planned",
  "cancelled",
];

/** Vitals on the form and in summaries, in this order. BMI is worked out, never entered. */
export const FORM_VITALS: Exclude<VitalSignKey, "bmi">[] = [
  "temperature",
  "heart_rate",
  "respiratory_rate",
  "blood_pressure",
  "oxygen_saturation",
  "height",
  "weight",
];

const SHORT_LABELS: Record<VitalSignKey, string> = {
  temperature: "Temp",
  heart_rate: "Pulse",
  respiratory_rate: "Resp",
  blood_pressure: "BP",
  oxygen_saturation: "SpO2",
  height: "Height",
  weight: "Weight",
  bmi: "BMI",
};

const LAB_UNIT_LABELS: Record<string, string> = {
  "10*3/uL": "×10³/µL",
  "{INR}": "",
  "mm/h": "mm/h",
};

// ---------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

/** The local calendar date (YYYY-MM-DD) of `d` on this device. */
export function localDateOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local time (HH:MM) of `d` on this device. */
export function localTimeOf(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Minutes east of UTC on this device at `d` (`-getTimezoneOffset()`), as the route expects. */
export function utcOffsetMinutesAt(d: Date): number {
  return -d.getTimezoneOffset();
}

/** A local date and time from the form as an ISO instant, or null when they don't parse. */
export function instantFromLocal(date: string, time: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time || "00:00");
  if (!m || !t) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function formatVisitDate(iso: string, withTime = true): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const english = d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
  return clinicalDateOr(english, d, withTime ? "dateTime" : "date");
}

/** "12 Dec 2026 · In person" (with the reason when there is one). */
export function visitLabel(enc: Pick<EncounterRow, "startAt" | "class" | "reasonText">, withReason = true): string {
  const parts = [formatVisitDate(enc.startAt, false), shown(CLASS_LABELS[enc.class] ?? enc.class, VISIT_CONTEXT)];
  if (withReason && enc.reasonText) parts.push(enc.reasonText);
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------------------------
// The day's visit (mirrors the server's rule in lib/visits/rules.ts, for defaults only)
// ---------------------------------------------------------------------------------------------

const OPEN: EncounterStatus[] = ["planned", "in_progress"];

/**
 * The open visit (planned or in progress) that started on `now`'s local date: the latest one
 * started at or before `now`, else the earliest after. The server decides for real (Q73); this
 * only picks defaults and labels on the forms.
 */
export function dayVisitFor<T extends Pick<EncounterRow, "id" | "startAt" | "status">>(
  encounters: readonly T[],
  now: Date,
): T | null {
  const today = localDateOf(now);
  const onDay = encounters.filter(
    (e) => OPEN.includes(e.status) && localDateOf(new Date(e.startAt)) === today,
  );
  if (onDay.length === 0) return null;
  const t = now.getTime();
  const before = onDay
    .filter((e) => Date.parse(e.startAt) <= t)
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
  if (before.length) return before[0];
  return [...onDay].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
}

/** Visits a note, vitals or labs can be filed under: not removed. Newest first as given. */
export function linkableVisits<T extends Pick<EncounterRow, "status">>(encounters: readonly T[]): T[] {
  return encounters.filter((e) => e.status !== "entered_in_error");
}

// ---------------------------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------------------------

/**
 * A clinical number as shown: up to two decimals, trailing zeros dropped, in the person's
 * number format (docs/features/languages README D21).
 */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  return displayNumber(n, 2);
}

/** The same number for an edit field: Latin digits and a point, which the reader always takes. */
export function editNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}

/** The form label of a UCUM unit ("Cel" → "°C"); the code itself when unknown. */
export function unitLabel(ucum: string | null | undefined): string {
  if (!ucum) return "";
  for (const def of Object.values(VITAL_SIGNS)) {
    const u = def.units.find((x) => x.ucum === ucum);
    if (u) return u.label;
  }
  if (ucum in LAB_UNIT_LABELS) return LAB_UNIT_LABELS[ucum];
  return ucum;
}

function withUnit(value: string, ucum: string | null | undefined): string {
  const label = unitLabel(ucum);
  if (!label) return value;
  return label === "%" ? `${value}%` : `${value} ${label}`;
}

/** The vital this row is (by LOINC code), or undefined for labs and unknown codes. */
export function vitalKeyOf(obs: Pick<ObservationRow, "category" | "code">): VitalSignKey | undefined {
  if (obs.category !== "vital_signs") return undefined;
  return vitalSignByCode(obs.code)?.key;
}

/** Systolic and diastolic of a blood pressure row (either may be null). */
export function bpParts(obs: Pick<ObservationRow, "components">): { systolic: number | null; diastolic: number | null } {
  const [sys, dia] = VITAL_SIGNS.blood_pressure.components!;
  const find = (code: string) => obs.components?.find((c) => c.code === code)?.value ?? null;
  return { systolic: find(sys.code), diastolic: find(dia.code) };
}

/** Vitals with a unit toggle: their values are shown in the viewer's units (Q74). */
export const MEASURE_VITALS: readonly MeasureKind[] = ["temperature", "height", "weight"];

export function isMeasureVital(key: VitalSignKey | undefined): key is MeasureKind {
  return key === "temperature" || key === "height" || key === "weight";
}

type DisplayObs = Pick<ObservationRow, "category" | "code" | "valueNum" | "unit" | "valueText" | "components">;

/**
 * A height, weight or temperature row as a viewer on `system` reads it (converted, with the
 * value as entered), or null for other rows and units the helper doesn't convert.
 */
export function observationMeasure(obs: DisplayObs, system: UnitSystem) {
  if (!isMeasureVital(vitalKeyOf(obs)) || obs.valueNum == null || !measureKindOf(obs.unit)) return null;
  return displayMeasure(obs.valueNum, obs.unit, system);
}

/**
 * The value as shown: "128/82 mmHg", "36.8 °C", "98%", "Negative". With `system`, heights,
 * weights and temperatures are in the viewer's units ("5 ft 7 in" on US); without it, as entered.
 */
export function formatObservationValue(obs: DisplayObs, system?: UnitSystem): string {
  if (system) {
    const m = observationMeasure(obs, system);
    if (m) return m.text;
  }
  const num = (v: number | null) => (v == null ? "–" : formatNumber(v));
  if (vitalKeyOf(obs) === "blood_pressure") {
    const { systolic, diastolic } = bpParts(obs);
    return withUnit(`${num(systolic)}/${num(diastolic)}`, obs.components?.[0]?.unit ?? "mm[Hg]");
  }
  if (obs.components && obs.components.length > 0) {
    return obs.components.map((c) => withUnit(num(c.value), c.unit)).join(", ");
  }
  if (obs.valueNum != null) return withUnit(formatNumber(obs.valueNum), obs.unit);
  return obs.valueText ?? "";
}

/** True when a vital is outside its plausible range (warn, never block). Labs: false. */
export function isObservationOutsideRange(
  obs: Pick<ObservationRow, "category" | "code" | "valueNum" | "unit" | "components">,
): boolean {
  const key = vitalKeyOf(obs);
  if (!key) return false;
  if (key === "blood_pressure") {
    const { systolic, diastolic } = bpParts(obs);
    const [sys, dia] = VITAL_SIGNS.blood_pressure.components!;
    return (
      (systolic != null && (systolic < sys.unit.min || systolic > sys.unit.max)) ||
      (diastolic != null && (diastolic < dia.unit.min || diastolic > dia.unit.max))
    );
  }
  if (obs.valueNum == null || !obs.unit) return false;
  return isOutsideRange(key, obs.valueNum, obs.unit);
}

const byNewest = (a: Pick<ObservationRow, "effectiveAt">, b: Pick<ObservationRow, "effectiveAt">) =>
  a.effectiveAt < b.effectiveAt ? 1 : a.effectiveAt > b.effectiveAt ? -1 : 0;

const live = <T extends Pick<ObservationRow, "status">>(rows: readonly T[]) =>
  rows.filter((r) => r.status !== "entered_in_error");

/** The latest row of each vital among `rows`, in form order. */
export function latestVitals(rows: readonly ObservationRow[]): Array<{ key: VitalSignKey; obs: ObservationRow }> {
  const sorted = live(rows).filter((r) => vitalKeyOf(r)).sort(byNewest);
  const out: Array<{ key: VitalSignKey; obs: ObservationRow }> = [];
  for (const key of FORM_VITALS) {
    const obs = sorted.find((r) => vitalKeyOf(r) === key);
    if (obs) out.push({ key, obs });
  }
  return out;
}

/** "BP 128/82 mmHg · Pulse 84 /min · …" for a visit's latest vitals; "" when none. */
export function vitalsSummary(rows: readonly ObservationRow[], system?: UnitSystem): string {
  return vitalsSummaryParts(rows, system)
    .map((part) => `${part.label} ${part.value}`)
    .join(" · ");
}

/**
 * The same line in parts, for a screen: the value of each part is drawn inside `<Clinical>`,
 * so a number and its unit stay together and left to right in every language.
 */
export function vitalsSummaryParts(
  rows: readonly ObservationRow[],
  system?: UnitSystem,
): Array<{ key: VitalSignKey; label: string; value: string }> {
  return latestVitals(rows).map(({ key, obs }) => ({
    key,
    label: shown(SHORT_LABELS[key]),
    value: formatObservationValue(obs, system),
  }));
}

/** A visit's vital rows: vitals in form order (newest first within one vital), then others. */
export function sortVitals(rows: readonly ObservationRow[]): ObservationRow[] {
  const order = (r: ObservationRow) => {
    const key = vitalKeyOf(r);
    const i = key ? FORM_VITALS.indexOf(key as Exclude<VitalSignKey, "bmi">) : -1;
    return i < 0 ? FORM_VITALS.length : i;
  };
  return live(rows)
    .filter((r) => r.category === "vital_signs")
    .sort((a, b) => order(a) - order(b) || byNewest(a, b));
}

/** A visit's lab rows: the pre-op set in form order, then others by name. */
export function sortLabs(rows: readonly ObservationRow[]): ObservationRow[] {
  const order = (r: ObservationRow) => {
    const i = PRE_OP_LABS.findIndex((l) => l.code === r.code);
    return i < 0 ? PRE_OP_LABS.length : i;
  };
  return live(rows)
    .filter((r) => r.category === "laboratory")
    .sort((a, b) => order(a) - order(b) || a.text.localeCompare(b.text) || byNewest(a, b));
}

/** BMI of a visit from its own height and weight, or null. */
export function visitBmi(encounterId: string, rows: readonly ObservationRow[]): number | null {
  return bmiForVisit(encounterId, rows)?.value ?? null;
}

/**
 * The newest visit (encounters newest first) whose own height and weight give a BMI: the
 * worked-out BMI shown beside Patient Info's typed one (Q75), on the chart and in the PDF.
 */
export function latestVisitBmi<T extends Pick<EncounterRow, "id" | "startAt" | "status">>(
  encounters: readonly T[],
  rows: readonly ObservationRow[],
): { visit: T; bmi: number } | null {
  for (const visit of encounters) {
    if (visit.status === "entered_in_error") continue;
    const bmi = visitBmi(visit.id, rows);
    if (bmi != null) return { visit, bmi };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Vitals form
// ---------------------------------------------------------------------------------------------

/** One vital's field: a number and its unit (heights may be feet + inches, unit "ft_in"). */
export type VitalFieldDraft = MeasureEntry;
export interface VitalsDraft {
  fields: Record<Exclude<VitalSignKey, "bmi" | "blood_pressure">, VitalFieldDraft>;
  systolic: string;
  diastolic: string;
}

/** An empty vitals form; heights, weights and temperatures start in `system`'s units (Q74). */
export function emptyVitalsDraft(system: UnitSystem = DEFAULT_UNIT_SYSTEM): VitalsDraft {
  const field = (key: Exclude<VitalSignKey, "bmi" | "blood_pressure">): VitalFieldDraft =>
    isMeasureVital(key) ? emptyMeasureEntry(key, system) : { value: "", unit: VITAL_SIGNS[key].units[0].ucum };
  return {
    fields: {
      temperature: field("temperature"),
      heart_rate: field("heart_rate"),
      respiratory_rate: field("respiratory_rate"),
      oxygen_saturation: field("oxygen_saturation"),
      height: field("height"),
      weight: field("weight"),
    },
    systolic: "",
    diastolic: "",
  };
}

/** A typed number ("36,8" and Arabic digits accepted), null for empty, NaN for anything else.
 * A number that could be read two ways ("2,500": 2.5 or 2500) is NaN too (plan D8). */
export function parseDecimal(text: string): number | null {
  const read = readTypedNumber(text);
  return read.ok ? read.value : NaN;
}

type Built<T> = { ok: true; value: T } | { ok: false; error: string };

function vitalInput(
  key: VitalSignKey,
  effectiveAt: string,
  extra: Partial<ObservationInput>,
): ObservationInput {
  const def = VITAL_SIGNS[key];
  return {
    category: "vital_signs",
    codeSystem: LOINC_SYSTEM,
    code: def.code,
    codeDisplay: def.display,
    text: def.label,
    effectiveAt,
    ...extra,
  };
}

/** Blood pressure as one reading (85354-9 with systolic and diastolic parts, D14). */
export function bloodPressureComponents(systolic: number, diastolic: number) {
  const [sys, dia] = VITAL_SIGNS.blood_pressure.components!;
  return [
    { code: sys.code, value: systolic, unit: sys.unit.ucum },
    { code: dia.code, value: diastolic, unit: dia.unit.ucum },
  ];
}

function readPositive(storedLabel: string, text: string): Built<number | null> {
  const label = shown(storedLabel);
  const read = readTypedNumber(text);
  if (!read.ok) {
    return { ok: false, error: isUnclearNumber(read) ? typedNumberHelp(label, currentI18n()) : t("{label}: enter a number", { label }) };
  }
  const n = read.value;
  if (n === null) return { ok: true, value: null };
  if (n <= 0) return { ok: false, error: t("{label}: enter a number above zero", { label }) };
  return { ok: true, value: n };
}

/**
 * The create items for what was typed. Empty fields are skipped; blood pressure needs both
 * numbers. `encounterId` left out lets the server use the day's visit (Q73).
 */
export function buildVitalsItems(
  draft: VitalsDraft,
  opts: { effectiveAt: string; encounterId?: string | null; newId?: () => string | undefined },
): Built<ObservationInput[]> {
  const items: ObservationInput[] = [];
  const common = (): Partial<ObservationInput> => {
    const id = opts.newId?.();
    return {
      ...(id ? { id } : {}),
      ...(opts.encounterId ? { encounterId: opts.encounterId } : {}),
    };
  };
  for (const key of FORM_VITALS) {
    if (key === "blood_pressure") {
      const sys = readPositive("Systolic", draft.systolic);
      if (!sys.ok) return sys;
      const dia = readPositive("Diastolic", draft.diastolic);
      if (!dia.ok) return dia;
      if ((sys.value === null) !== (dia.value === null)) {
        return { ok: false, error: "Blood pressure: enter both systolic and diastolic" };
      }
      if (sys.value !== null && dia.value !== null) {
        if (dia.value >= sys.value) {
          return { ok: false, error: "Blood pressure: systolic should be higher than diastolic" };
        }
        items.push(
          vitalInput(key, opts.effectiveAt, {
            ...common(),
            components: bloodPressureComponents(sys.value, dia.value),
          }),
        );
      }
      continue;
    }
    const field = draft.fields[key];
    // Stored in the unit the field's toggle shows; feet + inches as total inches (Q74).
    const n = readMeasureEntry(field, shown(VITAL_SIGNS[key].label), currentI18n());
    if (!n.ok) return n;
    if (n.value === null) continue;
    items.push(vitalInput(key, opts.effectiveAt, { ...common(), valueNum: n.value, unit: n.unit }));
  }
  if (items.length === 0) return { ok: false, error: "Enter at least one vital sign" };
  return { ok: true, value: items };
}

/** Labels of typed values outside the plausible range (a warning; saving still works). */
export function vitalsWarnings(draft: VitalsDraft): string[] {
  const out: string[] = [];
  for (const key of FORM_VITALS) {
    if (key === "blood_pressure") {
      const sys = parseDecimal(draft.systolic);
      const dia = parseDecimal(draft.diastolic);
      const [s, d] = VITAL_SIGNS.blood_pressure.components!;
      if (sys != null && !Number.isNaN(sys) && (sys < s.unit.min || sys > s.unit.max)) out.push("Systolic");
      if (dia != null && !Number.isNaN(dia) && (dia < d.unit.min || dia > d.unit.max)) out.push("Diastolic");
      continue;
    }
    const n = readMeasureEntry(draft.fields[key], VITAL_SIGNS[key].label);
    if (n.ok && n.value != null && isOutsideRange(key, n.value, n.unit)) {
      out.push(VITAL_SIGNS[key].label);
    }
  }
  return out;
}

/** BMI from the height and weight typed on the form (either unit), or null. */
export function draftBmi(draft: VitalsDraft): number | null {
  const h = readMeasureEntry(draft.fields.height, "Height");
  const w = readMeasureEntry(draft.fields.weight, "Weight");
  if (!h.ok || !w.ok || h.value == null || w.value == null) return null;
  const m = heightInMetres(h.value, h.unit);
  const kg = weightInKg(w.value, w.unit);
  if (m === null || kg === null) return null;
  return computeBmi(m, kg);
}

/** Edit form state for one vital row. */
export interface VitalEditDraft {
  value: string;
  unit: string;
  /** Heights switched to feet + inches (unit "ft_in"). */
  feet?: string;
  inches?: string;
  /** Kept by the unit toggle so flipping straight back restores what was typed. */
  previous?: MeasureEntry;
  systolic: string;
  diastolic: string;
}

export function vitalEditDraftOf(obs: ObservationRow): VitalEditDraft {
  const { systolic, diastolic } = bpParts(obs);
  return {
    value: obs.valueNum != null ? editNumber(obs.valueNum) : obs.valueText ?? "",
    unit: obs.unit ?? "",
    systolic: systolic != null ? editNumber(systolic) : "",
    diastolic: diastolic != null ? editNumber(diastolic) : "",
  };
}

/** The PATCH for an edited vital, null when nothing changed. */
export function buildVitalUpdate(obs: ObservationRow, draft: VitalEditDraft): Built<UpdateObservationRequest | null> {
  const key = vitalKeyOf(obs);
  if (key === "blood_pressure") {
    const sys = readPositive("Systolic", draft.systolic);
    if (!sys.ok) return sys;
    const dia = readPositive("Diastolic", draft.diastolic);
    if (!dia.ok) return dia;
    if (sys.value === null || dia.value === null) {
      return { ok: false, error: "Blood pressure: enter both systolic and diastolic" };
    }
    if (dia.value >= sys.value) {
      return { ok: false, error: "Blood pressure: systolic should be higher than diastolic" };
    }
    const cur = bpParts(obs);
    if (cur.systolic === sys.value && cur.diastolic === dia.value) return { ok: true, value: null };
    return { ok: true, value: { components: bloodPressureComponents(sys.value, dia.value) } };
  }
  // Heights, weights and temperatures: saved in the unit the toggle shows (Q74).
  let n: Built<number | null>;
  let unit: string | null = draft.unit || obs.unit || null;
  if (isMeasureVital(key)) {
    const read = readMeasureEntry({ ...draft, unit: unit ?? "" }, shown(obs.text), currentI18n());
    if (!read.ok) return read;
    n = { ok: true, value: read.value };
    unit = read.unit || unit;
  } else {
    n = readPositive(obs.text, draft.value);
  }
  if (!n.ok) return n;
  if (n.value === null) return { ok: false, error: `${obs.text}: enter a value, or remove it instead` };
  if (n.value === obs.valueNum && unit === obs.unit) return { ok: true, value: null };
  return { ok: true, value: { valueNum: n.value, unit } };
}

// ---------------------------------------------------------------------------------------------
// Labs form
// ---------------------------------------------------------------------------------------------

export interface OtherLabDraft {
  name: string;
  value: string;
  unit: string;
}
export interface LabsDraft {
  values: Partial<Record<LabKey, string>>;
  ranges: Partial<Record<LabKey, string>>;
  other: OtherLabDraft[];
}

export function emptyLabsDraft(): LabsDraft {
  return { values: {}, ranges: {}, other: [{ name: "", value: "", unit: "" }] };
}

/**
 * A lab value: a number (with its unit) when it reads as one, else text ("<0.5", "Negative").
 * A number that could be read two ways ("1,200": 1.2 or 1200) is refused with the help
 * sentence instead of being stored as either (plan D8).
 */
function labValue(text: string, unit: string | null, label: string): Built<Partial<ObservationInput>> {
  const read = readTypedNumber(text);
  if (read.ok && read.value !== null) return { ok: true, value: { valueNum: read.value, unit: unit || null } };
  if (isUnclearNumber(read)) return { ok: false, error: typedNumberHelp(label, currentI18n()) };
  return { ok: true, value: { valueText: text.trim() } };
}

/** The create items for the labs typed. Empty rows are skipped. */
export function buildLabItems(
  draft: LabsDraft,
  opts: { effectiveAt: string; encounterId?: string | null; newId?: () => string | undefined },
): Built<ObservationInput[]> {
  const items: ObservationInput[] = [];
  const common = (): Partial<ObservationInput> => {
    const id = opts.newId?.();
    return {
      ...(id ? { id } : {}),
      ...(opts.encounterId ? { encounterId: opts.encounterId } : {}),
    };
  };
  for (const lab of PRE_OP_LABS) {
    const text = (draft.values[lab.key] ?? "").trim();
    if (!text) continue;
    const range = (draft.ranges[lab.key] ?? "").trim();
    let value: Partial<ObservationInput> = { valueText: text };
    if (lab.valueKind === "quantity") {
      const read = labValue(text, lab.unit, shown(lab.label));
      if (!read.ok) return read;
      value = read.value;
    }
    items.push({
      ...common(),
      category: "laboratory",
      codeSystem: LOINC_SYSTEM,
      code: lab.code,
      codeDisplay: lab.display,
      text: lab.label,
      ...value,
      ...(range ? { referenceRangeText: range } : {}),
      effectiveAt: opts.effectiveAt,
    });
  }
  for (const [i, row] of draft.other.entries()) {
    const name = row.name.trim();
    const value = row.value.trim();
    if (!name && !value) continue;
    if (!name) return { ok: false, error: `Other test ${i + 1}: enter its name` };
    if (!value) return { ok: false, error: `${name}: enter a result` };
    const read = labValue(value, row.unit.trim() || null, name);
    if (!read.ok) return read;
    items.push({
      ...common(),
      category: "laboratory",
      text: name,
      ...read.value,
      effectiveAt: opts.effectiveAt,
    });
  }
  if (items.length === 0) return { ok: false, error: "Enter at least one result" };
  return { ok: true, value: items };
}

/** The PATCH for an edited lab result (a number keeps its unit), null when unchanged. */
export function buildLabUpdate(obs: ObservationRow, value: string): Built<UpdateObservationRequest | null> {
  const text = value.trim();
  if (!text) return { ok: false, error: `${obs.text}: enter a result, or remove it instead` };
  const read = readTypedNumber(text);
  if (isUnclearNumber(read)) return { ok: false, error: typedNumberHelp(shown(obs.text), currentI18n()) };
  const n = read.ok ? read.value : null;
  if (n !== null) {
    if (obs.valueNum === n && obs.valueText == null) return { ok: true, value: null };
    return { ok: true, value: { valueNum: n, valueText: null, unit: obs.unit ?? labUnitFor(obs) } };
  }
  if (obs.valueText === text && obs.valueNum == null) return { ok: true, value: null };
  return { ok: true, value: { valueText: text, valueNum: null } };
}

function labUnitFor(obs: Pick<ObservationRow, "code">): string | null {
  return PRE_OP_LABS.find((l) => l.code === obs.code)?.unit ?? null;
}

// ---------------------------------------------------------------------------------------------
// PDF export
// ---------------------------------------------------------------------------------------------

export interface ExportVisitLine {
  label: string;
  value: string;
  /** The value as entered when `value` is converted to the exporter's units (Q74). */
  entered?: string | null;
  range?: string | null;
  flag?: boolean;
}
export interface ExportVisit {
  id: string;
  when: string;
  classLabel: string;
  statusLabel: string;
  /** Full export only: free text that can name a person. */
  reason: string | null;
  /** Full export only (Anonymous leaves staff names out). */
  recordedBy: string | null;
  /** Full export only: free text written by staff. */
  note: string | null;
  vitals: ExportVisitLine[];
  bmi: number | null;
  labs: ExportVisitLine[];
}

/**
 * The Visits part of the PDF. Full: date and time, reason, who recorded the visit, its note.
 * Anonymous: the date, kind, status, vitals and labs only: no time of day, no staff names, and
 * no reason or note (free text). The patient part shows the birth year only (Q40).
 * Removed visits and rows are never printed.
 */
export function visitsForExport(
  encounters: readonly EncounterRow[],
  observations: readonly ObservationRow[],
  mode: "full" | "anon",
  system: UnitSystem = DEFAULT_UNIT_SYSTEM,
): ExportVisit[] {
  const anon = mode === "anon";
  return encounters
    .filter((e) => e.status !== "entered_in_error")
    .map((e) => {
      const rows = observations.filter((o) => o.encounterId === e.id);
      return {
        id: e.id,
        when: formatVisitDate(e.startAt, !anon),
        classLabel: shown(CLASS_LABELS[e.class] ?? e.class, VISIT_CONTEXT),
        statusLabel: shown(STATUS_LABELS[e.status] ?? e.status, VISIT_CONTEXT),
        reason: anon ? null : e.reasonText,
        recordedBy: anon ? null : e.recordedByName,
        note: anon ? null : e.note,
        vitals: sortVitals(rows).map((o) => {
          const m = observationMeasure(o, system);
          return {
            label: shown(o.text),
            value: m ? m.text : formatObservationValue(o),
            entered: m?.converted ? m.original : null,
            flag: isObservationOutsideRange(o),
          };
        }),
        bmi: visitBmi(e.id, rows),
        labs: sortLabs(rows).map((o) => ({
          label: shown(o.text),
          value: formatObservationValue(o),
          range: o.referenceRangeText,
        })),
      };
    });
}

/**
 * "Visit: Dec 14, 2026 · In person" under a note in the PDF: the date and kind only (no time,
 * no reason), so Full and Anonymous print the same. Null when the note has no visit or its
 * visit isn't printed (removed).
 */
export function noteVisitForExport(
  encounters: readonly Pick<EncounterRow, "id" | "startAt" | "class" | "status">[],
  encounterId: string | null | undefined,
): string | null {
  if (!encounterId) return null;
  const visit = encounters.find((e) => e.id === encounterId && e.status !== "entered_in_error");
  return visit ? t("Visit: {visit}", { visit: visitLabel({ ...visit, reasonText: null }, false) }) : null;
}

/**
 * The BMI line at the top of the PDF's visits part, as the chart's Latest vitals card shows it:
 * Patient Info's typed BMI beside the one worked out from the newest visit with a height and
 * weight (Q75).
 */
export function bmiLineForExport(
  typedBmi: string | null | undefined,
  encounters: readonly EncounterRow[],
  observations: readonly ObservationRow[],
): { typed: string; workedOut: string } {
  const typed = typeof typedBmi === "string" && typedBmi.trim() ? typedBmi.trim() : t("not entered");
  const latest = latestVisitBmi(encounters, observations);
  const workedOut = latest
    ? `${formatNumber(latest.bmi)} kg/m² · ${t("visit of {when}", { when: formatVisitDate(latest.visit.startAt, false) })}`
    : t("needs height and weight in one visit");
  return { typed, workedOut };
}

/**
 * The one line under a visit in the list: who recorded it, its vitals, and how many lab results,
 * notes and prescriptions belong to it (Q125).
 */
export function visitSummaryLine(parts: {
  recordedBy: string | null;
  vitals: string;
  labCount: number;
  noteCount: number;
  rxCount: number;
}): string {
  return [parts.recordedBy, parts.vitals || t("No vitals"), visitCountsLine(parts)].filter(Boolean).join(" · ");
}

/** The counts at the end of a visit's line: "2 lab results · 1 note · 1 prescription". */
export function visitCountsLine(parts: { labCount: number; noteCount: number; rxCount: number }): string {
  return [
    plural(parts.labCount, { one: "# lab result", other: "# lab results" }),
    plural(parts.noteCount, { one: "# note", other: "# notes" }),
    plural(parts.rxCount, { one: "# prescription", other: "# prescriptions" }),
  ].join(" · ");
}

/**
 * Prescriptions in the PDF (Q125): under their visit when that visit is printed, the rest under
 * Prescriptions. `printedVisitIds` is null when the visits part isn't printed (then every
 * prescription goes under Prescriptions).
 */
export function splitPrescriptionsForExport<T extends { encounterId?: string | null }>(
  orders: readonly T[],
  printedVisitIds: ReadonlySet<string> | null,
): { byVisit: Map<string, T[]>; rest: T[] } {
  const byVisit = new Map<string, T[]>();
  const rest: T[] = [];
  for (const o of orders) {
    const v = o.encounterId ?? null;
    if (v && printedVisitIds?.has(v)) {
      const list = byVisit.get(v) ?? [];
      list.push(o);
      byVisit.set(v, list);
    } else rest.push(o);
  }
  return { byVisit, rest };
}
