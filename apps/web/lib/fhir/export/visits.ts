// lib/fhir/export/visits.ts
//
// Visits, vitals and labs in an export (fhir-mapping.md → Visits, vitals and labs): which
// computed BMIs a set of visits gets. Shared by the chart download and export-all so the two
// can't disagree. Pure.

import type { Observation } from "fhir/r4";
import { bmiForVisit } from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "../types";
import { parseTimestamp } from "../dates";
import type { EncounterRowInput } from "../mappers/encounter";
import { bmiToFhir, type ObservationRowInput } from "../mappers/observation";

type BmiObservation = Pick<
  ObservationRowInput,
  "id" | "encounterId" | "code" | "valueNum" | "unit" | "status" | "effectiveAt"
>;

function iso(value: Timestamp | null | undefined): string {
  return parseTimestamp(value ?? null)?.toISOString() ?? "";
}

/**
 * One BMI Observation (39156-5) per visit that has a height and a weight it can compute from
 * (`bmiForVisit`: the latest of each, units converted). Removed visits get none. Its time is the
 * later of the two measurements. Files only: never sent to OpenEMR (E2).
 */
export function visitBmiObservations(
  encounters: readonly Pick<EncounterRowInput, "id" | "patientId" | "status">[],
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
    out.push(
      bmiToFhir(
        { patientId: e.patientId, encounterId: e.id, bmi, effectiveAt: times[times.length - 1] ?? "" },
        ctx,
      ),
    );
  }
  return out;
}
