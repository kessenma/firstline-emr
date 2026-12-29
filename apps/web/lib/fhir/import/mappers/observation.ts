// lib/fhir/import/mappers/observation.ts
//
// Incoming Observation → one `patient_observations` row (fhir-mapping.md → Import rules):
//
//   - category vital-signs → a vital, laboratory → a lab result; other categories (social
//     history, surveys, …) aren't taken.
//   - One row per measured value. Skipped with a reason: no value (`dataAbsentReason`, as
//     OpenEMR sends every vital nobody measured), panels that only group other measurements
//     (85353-1), values Firstline works out itself or doesn't keep (BMI 39156-5, average
//     blood pressure 96607-7), and systolic or diastolic sent alone (8480-6, 8462-4).
//   - UCUM units kept as sent (`[lb_av]`, `[in_i]`, `[degF]`); blood pressure keeps its
//     components (8480-6, 8462-4) as one reading. A component's code is its LOINC coding when
//     it has one (Oracle Health puts its own code first).
//   - OpenMRS files vital signs under category `exam` with CIEL concept codes: an `exam`
//     reading whose CIEL code is one of the vitals below becomes that vital (its LOINC code).
//     Other `exam` readings aren't taken. Vital units written as words (`DEG C`, `beats/min`)
//     become UCUM.
//   - The visit from `encounter`; the planner links it when that visit is in the file or was
//     imported before.

import type { Observation, Quantity } from "fhir/r4";
import {
  LOINC_SYSTEM,
  PRE_OP_LABS,
  UCUM_SYSTEM,
  VISIT_LIMITS,
  VITAL_SIGNS,
  vitalSignByCode,
  type ObservationCategory,
  type ObservationComponent,
  type VitalSignKey,
} from "@firstline/shared/visits";
import type { ImportContext } from "../../jobs/types";
import { clean, cutText } from "../../text";
import { normalizeCodeSystem } from "../codes";
import {
  annotationText,
  authorRef,
  CUT_TEXT_NOTE,
  encounterRef,
  instantOf,
  joinNotes,
  ownIdOf,
  precheck,
  skip,
  type ObservationIntent,
  type SkipIntent,
} from "./shared";

/** Observation category codes Firstline takes. */
const CATEGORIES: Record<string, ObservationCategory> = {
  "vital-signs": "vital_signs",
  laboratory: "laboratory",
};

/** CIEL concept → the LOINC code Firstline keeps the vital under (OpenMRS reference vitals). */
export const CIEL_VITAL_CODES: Readonly<Record<string, string>> = {
  "5088": "8310-5", // temperature
  "5087": "8867-4", // pulse
  "5242": "9279-1", // respiratory rate
  "5092": "59408-5", // oxygen saturation
  "5090": "8302-2", // height
  "5089": "29463-7", // weight
  "5085": "8480-6", // systolic (alone: skipped like any blood pressure part)
  "5086": "8462-4", // diastolic
};
const CIEL_SYSTEMS: ReadonlySet<string> = new Set([
  "https://cielterminology.org",
  "http://cielterminology.org",
  "https://openconceptlab.org/orgs/CIEL/sources/CIEL",
]);
/** Vital units written as words → UCUM, per vital (only for a vital Firstline knows). */
const VITAL_UNIT_ALIASES: Readonly<Partial<Record<VitalSignKey, Readonly<Record<string, string>>>>> = {
  temperature: { "deg c": "Cel", degc: "Cel", "°c": "Cel", c: "Cel", "deg f": "[degF]", degf: "[degF]", "°f": "[degF]", f: "[degF]" },
  heart_rate: { "beats/min": "/min", bpm: "/min", "per min": "/min", "1/min": "/min" },
  respiratory_rate: { "breaths/min": "/min", "per min": "/min", "1/min": "/min" },
  blood_pressure: { mmhg: "mm[Hg]" },
};

/** Panels: they only group other Observations (`hasMember`). */
export const PANEL_CODES: ReadonlySet<string> = new Set(["85353-1"]);
/** Worked out from other values: BMI (computed here from height and weight), average BP. */
export const COMPUTED_CODES: ReadonlySet<string> = new Set(["39156-5", "96607-7"]);
/**
 * Systolic and diastolic sent on their own: blood pressure is one reading (85354-9 with these
 * as components). OpenEMR 7.0.0 sends both forms for the same reading.
 */
export const BP_PART_CODES: ReadonlySet<string> = new Set(["8480-6", "8462-4"]);

export type ObservationMapped = ObservationIntent | SkipIntent | { kind: "not_taken"; resourceType: "Observation"; externalId?: string };

function categoryOf(resource: Observation): ObservationCategory | null {
  let exam = false;
  for (const c of resource.category ?? []) {
    for (const coding of c.coding ?? []) {
      const code = clean(coding.code) ?? "";
      const hit = CATEGORIES[code];
      if (hit) return hit;
      if (code === "exam") exam = true;
    }
  }
  return exam && cielVitalCode(resource) ? "vital_signs" : null;
}

/** The LOINC code of a vital the resource names by CIEL concept, or null. */
function cielVitalCode(resource: Observation): string | null {
  for (const c of resource.code?.coding ?? []) {
    const system = clean(c.system)?.replace(/\/+$/, "");
    const code = clean(c.code);
    if (system && code && CIEL_SYSTEMS.has(system) && CIEL_VITAL_CODES[code]) return CIEL_VITAL_CODES[code];
  }
  return null;
}

/** A vital's unit in UCUM when it was written as a word; anything else as it came. */
function vitalUnit(key: VitalSignKey, unit: string | null): string | null {
  if (!unit) return unit;
  return VITAL_UNIT_ALIASES[key]?.[unit.trim().toLowerCase()] ?? unit;
}

interface Code {
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
}

/**
 * The coding to keep: a LOINC code the vitals/lab lists know, else a vital named by CIEL concept
 * (as its LOINC code), else the first LOINC, else any.
 */
function pickObservationCode(resource: Observation): Code {
  const codings = (resource.code?.coding ?? [])
    .map((c) => ({
      codeSystem: normalizeCodeSystem(c.system),
      code: clean(c.code) ?? null,
      codeDisplay: clean(c.display) ?? null,
    }))
    .filter((c) => c.codeSystem && c.code && c.code.length <= 64);
  const loinc = codings.filter((c) => c.codeSystem === LOINC_SYSTEM);
  const known = loinc.find(
    (c) => vitalSignByCode(c.code) || PRE_OP_LABS.some((l) => l.code === c.code),
  );
  if (known) return known;
  const ciel = cielVitalCode(resource);
  const cielDef = ciel ? vitalSignByCode(ciel) : undefined;
  if (ciel) {
    const part = VITAL_SIGNS.blood_pressure.components?.find((c) => c.code === ciel);
    return { codeSystem: LOINC_SYSTEM, code: ciel, codeDisplay: cielDef?.display ?? part?.display ?? null };
  }
  return loinc[0] ?? codings[0] ?? { codeSystem: null, code: null, codeDisplay: null };
}

/** Every code in the resource's `code` (for the skip rules). */
function allCodes(resource: Observation): string[] {
  return (resource.code?.coding ?? []).map((c) => clean(c.code)).filter((c): c is string => !!c);
}

/** Unit to store: the UCUM code when the quantity is UCUM-coded, else its code or unit text. */
function unitOf(q: Quantity | undefined): string | null {
  if (!q) return null;
  const code = clean(q.code);
  const unit = code && (clean(q.system) === UCUM_SYSTEM || !clean(q.system)) ? code : (code ?? clean(q.unit));
  if (!unit) return null;
  return unit.length <= 32 ? unit : null;
}

function numberOf(q: Quantity | undefined): number | null {
  return typeof q?.value === "number" && Number.isFinite(q.value) ? q.value : null;
}

/** A value that isn't a quantity, as text. */
function textValue(resource: Observation | NonNullable<Observation["component"]>[number]): string | null {
  if (clean(resource.valueString)) return clean(resource.valueString)!;
  if (resource.valueCodeableConcept) {
    const c = resource.valueCodeableConcept;
    return clean(c.text) ?? clean(c.coding?.find((x) => clean(x.display))?.display) ?? clean(c.coding?.[0]?.code) ?? null;
  }
  if (typeof resource.valueBoolean === "boolean") return resource.valueBoolean ? "Yes" : "No";
  if (resource.valueRange) {
    const low = numberOf(resource.valueRange.low);
    const high = numberOf(resource.valueRange.high);
    const unit = unitOf(resource.valueRange.high) ?? unitOf(resource.valueRange.low);
    if (low !== null || high !== null) return `${low ?? ""}–${high ?? ""}${unit ? ` ${unit}` : ""}`;
  }
  if (resource.valueRatio) {
    const n = numberOf(resource.valueRatio.numerator);
    const d = numberOf(resource.valueRatio.denominator);
    if (n !== null && d !== null) return `${n}/${d}`;
  }
  if (clean(resource.valueTime)) return clean(resource.valueTime)!;
  if (clean(resource.valueDateTime)) return clean(resource.valueDateTime)!;
  return null;
}

function rangeText(resource: Observation): string | null {
  const r = resource.referenceRange?.[0];
  if (!r) return null;
  if (clean(r.text)) return clean(r.text)!;
  const low = numberOf(r.low);
  const high = numberOf(r.high);
  if (low === null && high === null) return null;
  const unit = unitOf(r.high) ?? unitOf(r.low);
  return `${low ?? ""}–${high ?? ""}${unit ? ` ${unit}` : ""}`;
}

export function observationFromFhir(resource: Observation, ctx: ImportContext): ObservationMapped {
  const category = categoryOf(resource);
  if (!category) {
    return { kind: "not_taken", resourceType: "Observation", ...(resource.id ? { externalId: resource.id } : {}) };
  }
  const checked = precheck(resource, resource.subject);
  if (typeof checked !== "string") return checked;
  const id = resource.id!;
  if (resource.status === "entered-in-error") return skip("Observation", "entered_in_error", id);
  if (resource.status === "cancelled") return skip("Observation", "not_done", id);

  const codes = allCodes(resource);
  if (codes.some((c) => COMPUTED_CODES.has(c))) return skip("Observation", "computed", id);
  if (codes.some((c) => PANEL_CODES.has(c))) return skip("Observation", "panel", id);
  if (codes.length && codes.every((c) => BP_PART_CODES.has(c))) return skip("Observation", "bp_part", id);
  const picked = pickObservationCode(resource);
  const pickedVital = vitalSignByCode(picked.code);
  const cielPart = cielVitalCode(resource);
  if (!pickedVital && cielPart && BP_PART_CODES.has(cielPart)) return skip("Observation", "bp_part", id);

  const notes: string[] = [];
  const valueNum = numberOf(resource.valueQuantity);
  const rawUnit = valueNum !== null ? unitOf(resource.valueQuantity) : null;
  const unit = pickedVital ? vitalUnit(pickedVital.key, rawUnit) : rawUnit;
  let valueText = valueNum === null ? textValue(resource) : null;
  if (valueText) {
    const { head, rest } = cutText(valueText, VISIT_LIMITS.valueTextMax, { ellipsis: "…" });
    valueText = head;
    if (rest) notes.push(CUT_TEXT_NOTE);
  }
  const components: ObservationComponent[] = [];
  for (const c of resource.component ?? []) {
    const value = numberOf(c.valueQuantity);
    const codings = (c.code?.coding ?? []).filter((x) => {
      const code = clean(x.code);
      return !!code && code.length <= 64;
    });
    const coding = codings.find((x) => clean(x.system) === LOINC_SYSTEM) ?? codings[0];
    const code = coding ? clean(coding.code) : null;
    if (value === null || !code) continue;
    const componentUnit = unitOf(c.valueQuantity);
    components.push({ code, value, unit: pickedVital ? vitalUnit(pickedVital.key, componentUnit) : componentUnit });
  }
  if (valueNum === null && !valueText && components.length === 0) {
    return skip("Observation", "no_value", id);
  }

  const effectiveAt =
    instantOf(resource.effectiveDateTime) ??
    instantOf(resource.effectivePeriod?.start) ??
    instantOf(resource.effectiveInstant) ??
    instantOf(resource.issued);
  if (!effectiveAt) return skip("Observation", "no_date", id);

  const known =
    pickedVital?.label ?? PRE_OP_LABS.find((l) => l.code === picked.code)?.label;
  const label =
    clean(resource.code?.text) ?? known ?? picked.codeDisplay ?? picked.code ?? null;
  if (!label) return skip("Observation", "no_text", id);
  const text = cutText(label, VISIT_LIMITS.textMax, { ellipsis: "…" }).head;

  const interpretation = (resource.interpretation ?? [])
    .map((i) => clean(i.text) ?? clean(i.coding?.[0]?.display) ?? clean(i.coding?.[0]?.code))
    .filter(Boolean)
    .join(", ");
  let note = joinNotes(
    interpretation ? `Interpretation: ${interpretation}` : null,
    annotationText(resource.note),
  );
  if (note) {
    const { head, rest } = cutText(note, VISIT_LIMITS.noteMax, { ellipsis: "…" });
    note = head;
    if (rest && !notes.includes(CUT_TEXT_NOTE)) notes.push(CUT_TEXT_NOTE);
  }
  const range = rangeText(resource);
  const author = authorRef(...(resource.performer ?? []));

  const intent: ObservationIntent = {
    kind: "observation",
    resourceType: "Observation",
    externalId: id,
    patientExternalId: checked,
    encounterExternalId: encounterRef(resource.encounter),
    observation: {
      category,
      codeSystem: picked.code ? picked.codeSystem : null,
      code: picked.code,
      codeDisplay: picked.code ? picked.codeDisplay : null,
      text,
      valueNum,
      unit,
      valueText,
      components: components.length ? components : null,
      referenceRangeText: range ? cutText(range, VISIT_LIMITS.shortFieldMax).head : null,
      effectiveAt,
      status: resource.status === "amended" || resource.status === "corrected" ? "amended" : "final",
      note,
    },
    warnings: [],
  };
  if (author?.externalId) intent.authorExternalId = author.externalId;
  if (author?.display) intent.authorDisplay = author.display;
  if (notes.length) intent.notes = notes;
  const own = ownIdOf(resource, ctx);
  if (own) intent.ownId = own;
  return intent;
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { observationFromFhir as fromFhir };
