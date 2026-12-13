// lib/fhir/mappers/common.ts
//
// Pieces every outgoing mapper shares (fhir-mapping.md → Ids and identifiers, Field rules).
// Pure: no database, no clock, no Next.js.

import type { ListItemKind, ListItemStatus } from "@firstline/shared/clinical";
import type { MapperContext } from "../jobs/types";
import type {
  Annotation,
  CodeableConcept,
  Coding,
  Meta,
  Reference,
  Timestamp,
} from "./fhirTypes";
import { normalizeServerUrl } from "../systems";
import { parseFhirDate, toFhirInstant } from "../dates";
import { clean } from "../text";

/**
 * The list-item fields the mappers read. A `patient_list_items` row (Drizzle) and the shared
 * `ListItemRow` (API shape) both fit; anything else on the row is ignored.
 */
export interface ListItemRowInput {
  id: string;
  patientId: string;
  kind: ListItemKind;
  text: string;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  status: ListItemStatus;
  /** `YYYY-MM-DD`: onset / done / started. */
  startDate?: string | null;
  /** `YYYY-MM-DD`: resolved / stopped. */
  endDate?: string | null;
  reaction?: string | null;
  severity?: string | null;
  doseText?: string | null;
  relation?: string | null;
  note?: string | null;
  recordedByName?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

/** `meta.source` = this server, `meta.lastUpdated` = the row's `updated_at` when known. */
export function resourceMeta(ctx: MapperContext, updatedAt?: Timestamp | null): Meta {
  const meta: Meta = { source: normalizeServerUrl(ctx.serverUrl) };
  const lastUpdated = toFhirInstant(updatedAt);
  if (lastUpdated) meta.lastUpdated = lastUpdated;
  return meta;
}

/** Relative reference to the patient inside the same Bundle (`Patient/<id>`). */
export function patientReference(patientId: string): Reference {
  return { reference: `Patient/${patientId}` };
}

/** A display-only reference (an author or recorder named as text, D9). */
export function displayReference(name: string | null | undefined): Reference | undefined {
  const display = clean(name);
  return display ? { display } : undefined;
}

/** A stored `YYYY-MM-DD` as a FHIR date, or undefined when missing or not a real date. */
export function fhirDay(value: string | null | undefined): string | undefined {
  const v = clean(value);
  if (!v) return undefined;
  const parsed = parseFhirDate(v);
  return parsed && parsed.precision === "day" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
}

/** One coding from a stored system / code / display, or undefined when there is no code. */
export function codingOf(
  system: string | null | undefined,
  code: string | null | undefined,
  display?: string | null,
): Coding | undefined {
  const c = clean(code);
  if (!c) return undefined;
  const coding: Coding = {};
  const s = clean(system);
  if (s) coding.system = s;
  coding.code = c;
  const d = clean(display);
  if (d) coding.display = d;
  return coding;
}

/** `code.text` = what the person typed, plus the coding when the item is coded. */
export function itemCode(item: Pick<ListItemRowInput, "text" | "codeSystem" | "code" | "codeDisplay">): CodeableConcept {
  const concept: CodeableConcept = {};
  const coding = codingOf(item.codeSystem, item.code, item.codeDisplay);
  if (coding) concept.coding = [coding];
  const text = clean(item.text);
  if (text) concept.text = text;
  return concept;
}

/** `note` as FHIR annotations, one per non-empty line group; undefined when empty. */
export function annotations(...texts: Array<string | null | undefined>): Annotation[] | undefined {
  const list = texts.map((t) => clean(t)).filter((t): t is string => !!t);
  return list.length ? list.map((text) => ({ text })) : undefined;
}

/** A CodeableConcept with one coding from a fixed code table entry. */
export function conceptOf(coding: { system: string; code: string; display?: string }): CodeableConcept {
  return { coding: [{ ...coding }] };
}
