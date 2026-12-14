// Height and weight from the patient's intake form (Q74). The form has a units toggle; it
// sends what the patient typed with its UCUM unit (feet and inches already as total inches),
// and the patient row stores it as entered. Empty answers are skipped, never cleared: a value
// staff typed on Patient Info isn't wiped by a patient who left the question blank.
import { readTypedMeasures, type TypedMeasures } from "@firstline/shared/visits";

export type IntakeMeasuresRead =
  | { ok: true; value: Partial<TypedMeasures> }
  | { ok: false; error: string };

export function readIntakeMeasures(formData: Record<string, unknown> | null | undefined): IntakeMeasuresRead {
  const body: Record<string, unknown> = {};
  for (const key of ["heightValue", "heightUnit", "weightValue", "weightUnit"] as const) {
    if (formData && key in formData) body[key] = formData[key];
  }
  const read = readTypedMeasures(body);
  if (!read.ok) return read;
  const value: Partial<TypedMeasures> = {};
  for (const [k, v] of Object.entries(read.value) as [keyof TypedMeasures, number | string | null][]) {
    if (v !== null) (value as Record<string, unknown>)[k] = v;
  }
  return { ok: true, value };
}
