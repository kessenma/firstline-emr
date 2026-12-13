// lib/fhir/ids.ts
//
// Resource ids and references (fhir-mapping.md → "Ids and identifiers").
//
// - A resource built from a Firstline row uses the row's uuid as its FHIR id.
// - A resource built from one field of a patient row (diagnosis, smoking, …) uses a stable uuid
//   v5 of `<patient id>:<field>` under FIRSTLINE_FHIR_NAMESPACE, so exporting twice gives the
//   same id.
// - Prescription lines exported from the `rx_orders.prescriptions` JSON array (before Phase 4)
//   use uuid v5 of `<rx_orders.id>:<index>`. These change if the array is edited, so they are
//   for files only and are never sent.

import { v5 as uuidv5, validate as uuidValidate } from "uuid";
import type { Reference } from "./types";
import { normalizeServerUrl } from "./systems";

/**
 * Namespace for every uuid v5 Firstline derives for FHIR. Generated once at random for this
 * purpose. Never change it: every derived id in every export, and every id stored on another
 * server, depends on it.
 */
export const FIRSTLINE_FHIR_NAMESPACE = "2683c2d8-151d-4ea2-b4b6-685124015b3d";

/** uuid v5 of `name` under the Firstline namespace. */
export function derivedUuid(name: string): string {
  return uuidv5(name, FIRSTLINE_FHIR_NAMESPACE);
}

/**
 * Field names used for resources built from patient-row fields. Keep these spellings: changing
 * one changes the id of every resource built from that field.
 */
export const PATIENT_FIELD = {
  primaryDiagnosis: "primary-diagnosis",
  chiefComplaint: "chief-complaint",
  smoking: "smoking",
  drinking: "drinking",
  otherDrugs: "other-drugs",
  careTeam: "care-team",
  /** The "Firstline summary" document sent to OpenEMR (Q17; send/summary.ts). */
  firstlineSummary: "firstline-summary",
} as const;

export type PatientField = (typeof PATIENT_FIELD)[keyof typeof PATIENT_FIELD];

/** Stable id of a resource built from one field of a patient row: v5 of `<patient id>:<field>`. */
export function patientFieldId(patientId: string, field: PatientField | string): string {
  return derivedUuid(`${patientId.toLowerCase()}:${field}`);
}

/**
 * Id of a prescription line read from the `rx_orders.prescriptions` JSON array:
 * v5 of `<rx_orders.id>:<index>`. Files only; never sent (the id moves if the array is edited).
 */
export function rxLineId(rxOrderRowId: string, index: number): string {
  if (!Number.isInteger(index) || index < 0) throw new Error("rxLineId: index must be >= 0");
  return derivedUuid(`${rxOrderRowId.toLowerCase()}:${index}`);
}

/**
 * Id of this server's Organization resource. `organization_profile` is a single row with id 1,
 * so there is no row uuid; the id is v5 of `<server URL>:organization`, which differs per
 * server so two Firstline servers' exports don't collide on a receiving system.
 */
export function organizationId(serverUrl: string): string {
  return derivedUuid(`${normalizeServerUrl(serverUrl).toLowerCase()}:organization`);
}

export function isUuid(value: string): boolean {
  return uuidValidate(value);
}

/** `Patient/<id>` as a Reference, with an optional display. */
export function reference(resourceType: string, id: string, display?: string): Reference {
  const ref: Reference = { reference: `${resourceType}/${id}` };
  if (display) ref.display = display;
  return ref;
}

export interface ParsedReference {
  /** Null for `urn:uuid:` and `#contained` references. */
  resourceType: string | null;
  id: string;
  /** Server base for absolute references, else null. */
  baseUrl: string | null;
  /** `_history` version when the reference carries one. */
  version: string | null;
}

const RESOURCE_TYPE = /^[A-Z][A-Za-z]+$/;
const FHIR_ID = /^[A-Za-z0-9\-.]{1,64}$/;

/**
 * Reads `Patient/1`, `Patient/1/_history/2`, `https://host/fhir/Patient/1`, `urn:uuid:<uuid>` and
 * `#contained` references. Returns null for anything else (or for a missing reference).
 */
export function parseReference(ref: Reference | string | null | undefined): ParsedReference | null {
  const raw = typeof ref === "string" ? ref : ref?.reference;
  if (!raw) return null;
  const value = raw.trim();

  if (value.startsWith("urn:uuid:")) {
    const id = value.slice("urn:uuid:".length);
    return isUuid(id) ? { resourceType: null, id, baseUrl: null, version: null } : null;
  }
  if (value.startsWith("#")) {
    const id = value.slice(1);
    return FHIR_ID.test(id) ? { resourceType: null, id, baseUrl: null, version: null } : null;
  }

  const parts = value.split("/");
  let version: string | null = null;
  if (parts.length >= 4 && parts[parts.length - 2] === "_history") {
    version = parts[parts.length - 1];
    parts.splice(parts.length - 2, 2);
  }
  if (parts.length < 2) return null;
  const id = parts[parts.length - 1];
  const resourceType = parts[parts.length - 2];
  if (!RESOURCE_TYPE.test(resourceType) || !FHIR_ID.test(id)) return null;
  const base = parts.slice(0, -2).join("/");
  if (base && !/^https?:\/\//i.test(base)) return null;
  return { resourceType, id, baseUrl: base || null, version };
}
