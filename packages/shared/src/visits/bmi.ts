// BMI from the latest height and weight of one visit. Pure; shown on web and phone, exported to
// files as 39156-5 and never sent to OpenEMR (it computes its own, E2).

import type { ObservationRow } from "./types";
import { VITAL_SIGNS } from "./vitals";

/** Height in metres, or null for an unknown unit or a value that isn't positive. */
export function heightInMetres(value: number, unit: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  switch (unit) {
    case "cm":
      return value / 100;
    case "m":
      return value;
    case "[in_i]":
      return value * 0.0254;
    default:
      return null;
  }
}

/** Weight in kilograms, or null for an unknown unit or a value that isn't positive. */
export function weightInKg(value: number, unit: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  switch (unit) {
    case "kg":
      return value;
    case "g":
      return value / 1000;
    case "[lb_av]":
      return value * 0.45359237;
    default:
      return null;
  }
}

/** kg / m², rounded to one decimal. */
export function computeBmi(heightM: number, weightKg: number): number {
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

export interface VisitBmi {
  value: number;
  heightObservationId: string;
  weightObservationId: string;
}

type BmiInput = Pick<
  ObservationRow,
  "id" | "encounterId" | "code" | "valueNum" | "unit" | "status" | "effectiveAt"
>;

function latest(rows: BmiInput[], code: string): BmiInput | undefined {
  return rows
    .filter((r) => r.code === code && r.status !== "entered_in_error" && r.valueNum !== null)
    .sort((a, b) => (a.effectiveAt < b.effectiveAt ? 1 : a.effectiveAt > b.effectiveAt ? -1 : 0))[0];
}

/**
 * BMI of one visit from its latest height and latest weight. Null when either is missing, in a
 * unit it can't convert, or not positive. Observations of other visits are ignored.
 */
export function bmiForVisit(encounterId: string, observations: readonly BmiInput[]): VisitBmi | null {
  const rows = observations.filter((o) => o.encounterId === encounterId);
  const height = latest(rows, VITAL_SIGNS.height.code);
  const weight = latest(rows, VITAL_SIGNS.weight.code);
  if (!height || !weight) return null;
  const m = heightInMetres(height.valueNum as number, height.unit);
  const kg = weightInKg(weight.valueNum as number, weight.unit);
  if (m === null || kg === null) return null;
  return { value: computeBmi(m, kg), heightObservationId: height.id, weightObservationId: weight.id };
}
