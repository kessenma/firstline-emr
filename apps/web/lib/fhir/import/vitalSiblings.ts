// lib/fhir/import/vitalSiblings.ts
//
// Vitals OpenEMR shows under more than one Observation id (fhir-mapping.md → V27). OpenEMR 8.6.0
// keeps one oxygen saturation per vitals form (`form_vitals.oxygen_saturation`) but maps it to two
// codes, 2708-6 and 59408-5 (FhirObservationVitalsService COLUMN_MAPPINGS), each with its own
// Observation id. Both read back with the two codings; only the 2708-6 one carries the value.
// Firstline's send creates the reading as 59408-5 and links the id OpenEMR answers with, which is
// the one without a value. So a pull afterwards finds the valued sibling unlinked.
//
// The import treats such an Observation as the record Firstline sent when a sibling code at the
// same visit and time (to the second: OpenEMR stores vitals times in seconds) is linked to a vital
// a send job wrote. No other vital in COLUMN_MAPPINGS shares a storage column. Pure.

import { LOINC_SYSTEM } from "@firstline/shared/visits";

/** Codes OpenEMR stores in one column: each set is one value under several Observation ids. */
export const SAME_VALUE_VITAL_CODES: ReadonlyArray<ReadonlySet<string>> = [new Set(["59408-5", "2708-6"])];

/** Every code of the sets above. */
export const SIBLING_VITAL_CODES: readonly string[] = SAME_VALUE_VITAL_CODES.flatMap((s) => [...s]);

/** A stable name for the set `code` belongs to (its first code), or null when it has no siblings. */
export function vitalSiblingGroup(code: string | null | undefined, codeSystem?: string | null): string | null {
  if (!code || (codeSystem && codeSystem !== LOINC_SYSTEM)) return null;
  const set = SAME_VALUE_VITAL_CODES.find((s) => s.has(code));
  return set ? [...set][0] : null;
}

/** Whole seconds since the epoch, or null for a value that isn't a time. */
function epochSeconds(value: string | Date): number | null {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/**
 * Key of one stored value in OpenEMR: the visit's external id, the code set and the time in
 * whole seconds (Firstline keeps milliseconds; OpenEMR drops them). Null when any part is missing.
 */
export function vitalSiblingKey(
  encounterExternalId: string | null | undefined,
  code: string | null | undefined,
  effectiveAt: string | Date | null | undefined,
  codeSystem?: string | null,
): string | null {
  const group = vitalSiblingGroup(code, codeSystem);
  if (!group || !encounterExternalId || !effectiveAt) return null;
  const s = epochSeconds(effectiveAt);
  return s === null ? null : `${encounterExternalId}|${group}|${s}`;
}
