// Route shapes for visits and observations (P4-0 contract; P4-A builds the routes). Plain
// TypeScript plus small validators, no zod, as in clinical/api.ts.
//
//   GET    /api/patient/{id}/encounters[?all=1]            → EncountersResponse
//   POST   /api/patient/{id}/encounters      body EncounterInput            → EncounterResponse
//   PATCH  /api/patient/{id}/encounters/{encId}  body UpdateEncounterRequest → EncounterResponse
//   GET    /api/patient/{id}/observations[?category=&encounter=]           → ObservationsResponse
//   POST   /api/patient/{id}/observations    body CreateObservationsRequest → CreateObservationsResponse
//   PATCH  /api/patient/{id}/observations/{obsId}  body UpdateObservationRequest → ObservationResponse
//   DELETE /api/patient/{id}/observations/{obsId}  → ObservationResponse (status entered_in_error,
//                                                     with removedAt)
//   POST   /api/patient/{id}/encounters/{encId}/restore   → RestoreEncounterResponse (Q95)
//   POST   /api/patient/{id}/observations/{obsId}/restore → ObservationResponse (Q108): 200 with
//          the reading as it was; 403 not the person who removed it and not an admin; 409 past
//          the window, not removed, or its visit is removed; 404 not found or no chart access
//
// Same access check as GET /api/patient/{id}. GET leaves out entered_in_error rows unless all=1.
// Client-made ids make POST safe to retry (same id again → the existing row). An observation
// without `encounterId` goes into the patient's open visit of `localDate` (the client's local
// date: there is no organization time zone), else a new AMB visit (Q73). POST and PATCH of
// notes accept an optional `encounterId`; the rx-order route accepts an optional `encounterId`.

import type { ValidationResult } from "../clinical/api";
import {
  ENCOUNTER_CLASSES,
  ENCOUNTER_STATUSES,
  OBSERVATION_CATEGORIES,
  OBSERVATION_STATUSES,
  type EncounterClass,
  type EncounterRow,
  type EncounterStatus,
  type ObservationCategory,
  type ObservationComponent,
  type ObservationRow,
  type ObservationStatus,
} from "./types";

export type { ValidationResult };

export const VISIT_LIMITS = {
  reasonMax: 1000,
  noteMax: 10_000,
  textMax: 255,
  valueTextMax: 4000,
  shortFieldMax: 255,
  itemsPerRequest: 50,
} as const;

/** Fields a client may set when creating a visit. */
export interface EncounterInput {
  /** Optional client-made uuid. */
  id?: string;
  class: EncounterClass;
  /** Defaults to in_progress. */
  status?: Exclude<EncounterStatus, "entered_in_error">;
  /** ISO timestamp. */
  startAt: string;
  endAt?: string | null;
  reasonText?: string | null;
  missionId?: string | null;
  note?: string | null;
}

/** PATCH body: any subset. `entered_in_error` removes the visit. */
export type UpdateEncounterRequest = Partial<Omit<EncounterInput, "id" | "status">> & {
  status?: EncounterStatus;
};

/** A visit in the list, with what hangs off it. */
export interface EncounterSummary extends EncounterRow {
  observationCount: number;
  noteIds: string[];
}

export interface EncountersResponse {
  encounters: EncounterSummary[];
}
export interface EncounterResponse {
  encounter: EncounterRow;
}

/** Fields a client may set when creating an observation. */
export interface ObservationInput {
  id?: string;
  /** Omitted: the open visit of `localDate`, else a new AMB visit (Q73). */
  encounterId?: string | null;
  category: ObservationCategory;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  text: string;
  valueNum?: number | null;
  unit?: string | null;
  valueText?: string | null;
  components?: ObservationComponent[] | null;
  referenceRangeText?: string | null;
  /** ISO timestamp. */
  effectiveAt: string;
  note?: string | null;
}

export interface CreateObservationsRequest {
  items: ObservationInput[];
  /** The client's local date (YYYY-MM-DD), used to find "the day's visit". */
  localDate?: string;
  /**
   * The client's offset from UTC in minutes (east positive: `-new Date().getTimezoneOffset()`).
   * Makes "the day's visit" exact near midnight; send it with `localDate`.
   */
  utcOffsetMinutes?: number;
}

export type UpdateObservationRequest = Partial<
  Omit<ObservationInput, "id" | "category" | "encounterId">
> & { status?: ObservationStatus };

export interface ObservationsResponse {
  observations: ObservationRow[];
}
export interface ObservationResponse {
  observation: ObservationRow;
}
export interface CreateObservationsResponse {
  observations: ObservationRow[];
  /** Every visit the new rows went into (including one made for them). */
  encounters: EncounterRow[];
}

/**
 * How long after removing a visit it can be brought back (Q95: "about 20 minutes"), by the
 * person who removed it or an admin: `POST /api/patient/{id}/encounters/{encId}/restore`.
 */
export const RESTORE_WINDOW_MINUTES = 20;
export const RESTORE_WINDOW_MS = RESTORE_WINDOW_MINUTES * 60_000;

/** The restore route's answer: the visit as it was, and the vitals and labs that came back with it. */
export interface RestoreEncounterResponse {
  encounter: EncounterRow;
  observations: ObservationRow[];
}

/** When the undo of a removed visit stops being offered (ISO), or null when it can't be undone. */
export function restoreDeadline(row: { status: string; removedAt?: string | null }): string | null {
  if (row.status !== "entered_in_error" || !row.removedAt) return null;
  const t = Date.parse(row.removedAt);
  return Number.isFinite(t) ? new Date(t + RESTORE_WINDOW_MS).toISOString() : null;
}

/**
 * When the undo of a single removed vital or lab result stops being offered (ISO), or null when
 * it can't be undone (Q108: the same window as visits).
 */
export function observationRestoreDeadline(row: Pick<ObservationRow, "status" | "removedAt">): string | null {
  return restoreDeadline(row);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

function isInstant(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));
}

type Obj = Record<string, unknown>;

function str(obj: Obj, key: string, max: number, errors: string[], prefix: string) {
  const v = obj[key];
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") {
    errors.push(`${prefix}${key} must be a string`);
    return undefined;
  }
  const t = v.trim();
  if (t.length > max) errors.push(`${prefix}${key} is longer than ${max} characters`);
  return t === "" ? null : t;
}

function instant(obj: Obj, key: string, errors: string[], prefix: string, nullable: boolean) {
  const v = obj[key];
  if (v === undefined) return undefined;
  if (v === null && nullable) return null;
  if (!isInstant(v)) {
    errors.push(`${prefix}${key} must be an ISO timestamp`);
    return undefined;
  }
  return v;
}

function readEncounter(obj: Obj, errors: string[]): UpdateEncounterRequest {
  const out: UpdateEncounterRequest = {};
  if (obj.class !== undefined) {
    if (oneOf(ENCOUNTER_CLASSES, obj.class)) out.class = obj.class;
    else errors.push(`class must be one of ${ENCOUNTER_CLASSES.join(", ")}`);
  }
  if (obj.status !== undefined) {
    if (oneOf(ENCOUNTER_STATUSES, obj.status)) out.status = obj.status;
    else errors.push(`status must be one of ${ENCOUNTER_STATUSES.join(", ")}`);
  }
  const startAt = instant(obj, "startAt", errors, "", false);
  if (startAt) out.startAt = startAt;
  const endAt = instant(obj, "endAt", errors, "", true);
  if (endAt !== undefined) out.endAt = endAt;
  const reason = str(obj, "reasonText", VISIT_LIMITS.reasonMax, errors, "");
  if (reason !== undefined) out.reasonText = reason;
  const note = str(obj, "note", VISIT_LIMITS.noteMax, errors, "");
  if (note !== undefined) out.note = note;
  if (obj.missionId !== undefined) {
    if (obj.missionId === null || isUuid(obj.missionId)) out.missionId = obj.missionId;
    else errors.push("missionId must be a uuid");
  }
  if (out.startAt && out.endAt && out.endAt < out.startAt) errors.push("endAt is before startAt");
  return out;
}

export function validateCreateEncounter(body: unknown): ValidationResult<EncounterInput> {
  if (!body || typeof body !== "object") return { ok: false, errors: ["body must be an object"] };
  const obj = body as Obj;
  const errors: string[] = [];
  if (obj.id !== undefined && !isUuid(obj.id)) errors.push("id must be a uuid");
  if (obj.class === undefined) errors.push("class is required");
  if (obj.startAt === undefined) errors.push("startAt is required");
  const fields = readEncounter(obj, errors);
  if (fields.status === "entered_in_error") errors.push("status can't be entered_in_error on create");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { ...(fields as EncounterInput), ...(isUuid(obj.id) ? { id: obj.id } : {}) },
  };
}

export function validateUpdateEncounter(body: unknown): ValidationResult<UpdateEncounterRequest> {
  if (!body || typeof body !== "object") return { ok: false, errors: ["body must be an object"] };
  const obj = body as Obj;
  const errors: string[] = [];
  if (obj.id !== undefined) errors.push("id can't change");
  const fields = readEncounter(obj, errors);
  if (Object.keys(fields).length === 0 && errors.length === 0) errors.push("nothing to change");
  return errors.length ? { ok: false, errors } : { ok: true, value: fields };
}

function readComponents(v: unknown, errors: string[], prefix: string) {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (!Array.isArray(v) || v.length === 0 || v.length > 10) {
    errors.push(`${prefix}components must be a list of 1 to 10 parts`);
    return undefined;
  }
  const out: ObservationComponent[] = [];
  v.forEach((c, i) => {
    const o = (c ?? {}) as Obj;
    const ok =
      typeof o.code === "string" &&
      o.code.trim() !== "" &&
      (o.value === null || (typeof o.value === "number" && Number.isFinite(o.value))) &&
      (o.unit === null || typeof o.unit === "string");
    if (!ok) errors.push(`${prefix}components[${i}] needs code, value (number or null), unit`);
    else out.push({ code: (o.code as string).trim(), value: o.value as number | null, unit: o.unit as string | null });
  });
  return out;
}

function readObservation(obj: Obj, errors: string[], prefix: string): UpdateObservationRequest {
  const out: UpdateObservationRequest = {};
  const L = VISIT_LIMITS;
  const set = (k: keyof UpdateObservationRequest, v: unknown) => {
    if (v !== undefined) (out as Obj)[k] = v;
  };
  if (obj.text !== undefined) {
    if (typeof obj.text !== "string" || obj.text.trim() === "") errors.push(`${prefix}text must be a non-empty string`);
    else if (obj.text.trim().length > L.textMax) errors.push(`${prefix}text is longer than ${L.textMax} characters`);
    else out.text = obj.text.trim();
  }
  set("codeSystem", str(obj, "codeSystem", L.shortFieldMax, errors, prefix));
  set("code", str(obj, "code", 64, errors, prefix));
  set("codeDisplay", str(obj, "codeDisplay", L.shortFieldMax * 4, errors, prefix));
  set("unit", str(obj, "unit", 32, errors, prefix));
  set("valueText", str(obj, "valueText", L.valueTextMax, errors, prefix));
  set("referenceRangeText", str(obj, "referenceRangeText", L.shortFieldMax, errors, prefix));
  set("note", str(obj, "note", L.noteMax, errors, prefix));
  set("effectiveAt", instant(obj, "effectiveAt", errors, prefix, false));
  set("components", readComponents(obj.components, errors, prefix));
  if (obj.valueNum !== undefined) {
    if (obj.valueNum === null || (typeof obj.valueNum === "number" && Number.isFinite(obj.valueNum))) {
      out.valueNum = obj.valueNum as number | null;
    } else errors.push(`${prefix}valueNum must be a number`);
  }
  if (obj.status !== undefined) {
    if (oneOf(OBSERVATION_STATUSES, obj.status)) out.status = obj.status;
    else errors.push(`${prefix}status must be one of ${OBSERVATION_STATUSES.join(", ")}`);
  }
  if ((out.code && !out.codeSystem && obj.codeSystem === undefined) || (out.codeSystem && !out.code)) {
    errors.push(`${prefix}code and codeSystem go together`);
  }
  return out;
}

/** True when the input carries a value: a number, a text or components. */
function hasValue(v: UpdateObservationRequest): boolean {
  return v.valueNum != null || (v.valueText != null && v.valueText !== "") || (v.components?.length ?? 0) > 0;
}

export function validateCreateObservations(body: unknown): ValidationResult<CreateObservationsRequest> {
  if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
    return { ok: false, errors: ["items must be an array"] };
  }
  const { items: raw, localDate } = body as { items: unknown[]; localDate?: unknown };
  const errors: string[] = [];
  if (raw.length === 0) return { ok: false, errors: ["items is empty"] };
  if (raw.length > VISIT_LIMITS.itemsPerRequest) {
    return { ok: false, errors: [`at most ${VISIT_LIMITS.itemsPerRequest} items per request`] };
  }
  if (localDate !== undefined && (typeof localDate !== "string" || !DATE_RE.test(localDate))) {
    errors.push("localDate must be a date (YYYY-MM-DD)");
  }
  const items: ObservationInput[] = [];
  raw.forEach((entry, i) => {
    const prefix = `items[${i}].`;
    if (!entry || typeof entry !== "object") {
      errors.push(`items[${i}] must be an object`);
      return;
    }
    const obj = entry as Obj;
    if (!oneOf(OBSERVATION_CATEGORIES, obj.category)) {
      errors.push(`${prefix}category must be one of ${OBSERVATION_CATEGORIES.join(", ")}`);
      return;
    }
    if (obj.id !== undefined && !isUuid(obj.id)) errors.push(`${prefix}id must be a uuid`);
    if (obj.encounterId != null && !isUuid(obj.encounterId)) errors.push(`${prefix}encounterId must be a uuid`);
    if (obj.text === undefined) errors.push(`${prefix}text is required`);
    if (obj.effectiveAt === undefined) errors.push(`${prefix}effectiveAt is required`);
    const fields = readObservation(obj, errors, prefix);
    if (fields.status !== undefined) errors.push(`${prefix}status is set by the server on create`);
    if (!hasValue(fields)) errors.push(`${prefix}needs valueNum, valueText or components`);
    items.push({
      ...(fields as ObservationInput),
      ...(isUuid(obj.id) ? { id: obj.id } : {}),
      ...(isUuid(obj.encounterId) ? { encounterId: obj.encounterId } : {}),
      category: obj.category,
    });
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { items, ...(typeof localDate === "string" ? { localDate } : {}) } };
}

export function validateUpdateObservation(body: unknown): ValidationResult<UpdateObservationRequest> {
  if (!body || typeof body !== "object") return { ok: false, errors: ["body must be an object"] };
  const obj = body as Obj;
  const errors: string[] = [];
  for (const k of ["id", "category", "encounterId"]) {
    if (obj[k] !== undefined) errors.push(`${k} can't change`);
  }
  const fields = readObservation(obj, errors, "");
  if (Object.keys(fields).length === 0 && errors.length === 0) errors.push("nothing to change");
  return errors.length ? { ok: false, errors } : { ok: true, value: fields };
}
