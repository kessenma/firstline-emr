// lib/fhir/export/visits.ts
//
// Visits, vitals and labs in an export (fhir-mapping.md → Visits, vitals and labs): which
// computed BMIs a set of visits gets. Shared by the chart download and export-all so the two
// can't disagree. Pure.

import type { Observation } from "fhir/r4";
import { bmiForVisit, VITAL_SIGNS } from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "../types";
import { parseTimestamp } from "../dates";
import type { EncounterRowInput } from "../mappers/encounter";
import { bmiToFhir, type ObservationRowInput } from "../mappers/observation";

type BmiObservation = Pick<
  ObservationRowInput,
  "id" | "encounterId" | "code" | "valueNum" | "unit" | "status" | "effectiveAt" | "updatedAt"
>;

function iso(value: Timestamp | null | undefined): string {
  return parseTimestamp(value ?? null)?.toISOString() ?? "";
}

/** The later of the visit's and its height and weight readings' last change, if any is known. */
function lastChange(values: Array<Timestamp | null | undefined>): string | undefined {
  let best: Date | undefined;
  for (const v of values) {
    const d = parseTimestamp(v ?? null);
    if (d && (!best || d > best)) best = d;
  }
  return best?.toISOString();
}

/**
 * One BMI Observation (39156-5) per visit that has a height and a weight it can compute from
 * (`bmiForVisit`: the latest of each, units converted). Removed visits get none. Its time is the
 * later of the two measurements; its `meta.lastUpdated` the latest change of the visit or its
 * height and weight readings (the rows it is built from). Files only: never sent to OpenEMR (E2).
 */
export function visitBmiObservations(
  encounters: readonly Pick<EncounterRowInput, "id" | "patientId" | "status" | "updatedAt">[],
  observations: readonly BmiObservation[],
  ctx: MapperContext,
): Observation[] {
  const rows = observations.map((o) => ({
    id: o.id,
    encounterId: o.encounterId ?? null,
    code: o.code ?? null,
    valueNum: typeof o.valueNum === "number" ? o.valueNum : null,
    unit: o.unit ?? null,
    status: o.status,
    effectiveAt: iso(o.effectiveAt),
  }));
  const out: Observation[] = [];
  for (const e of encounters) {
    if (e.status === "entered_in_error") continue;
    const bmi = bmiForVisit(e.id, rows);
    if (!bmi) continue;
    const times = rows
      .filter((r) => r.id === bmi.heightObservationId || r.id === bmi.weightObservationId)
      .map((r) => r.effectiveAt)
      .sort();
    const changed = lastChange([
      e.updatedAt,
      ...observations
        .filter((o) => o.encounterId === e.id && (o.code === VITAL_SIGNS.height.code || o.code === VITAL_SIGNS.weight.code))
        .map((o) => o.updatedAt),
    ]);
    out.push(
      bmiToFhir(
        { patientId: e.patientId, encounterId: e.id, bmi, effectiveAt: times[times.length - 1] ?? "", updatedAt: changed },
        ctx,
      ),
    );
  }
  return out;
}
