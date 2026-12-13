// Route shapes for /api/patient/{id}/list-items. Plain TypeScript plus a small validator, so
// the web app (zod 4) and the phone (zod 3) share one definition without a zod dependency here.
//
//   GET    /api/patient/{id}/list-items?kind=<kind>[&all=1]   → ListItemsResponse
//   POST   /api/patient/{id}/list-items       body CreateListItemsRequest → ListItemsResponse
//   PATCH  /api/patient/{id}/list-items/{itemId}  body UpdateListItemRequest → ListItemResponse
//   DELETE /api/patient/{id}/list-items/{itemId}  → ListItemResponse (status entered_in_error)
//
// GET leaves out entered_in_error rows unless all=1. Every write refreshes the matching old
// text column on the patient row in the same transaction.

import {
  ALLERGY_SEVERITIES,
  LIST_ITEM_KINDS,
  LIST_ITEM_LIMITS,
  LIST_ITEM_STATUSES,
  type AllergySeverity,
  type ListItemKind,
  type ListItemStatus,
} from "./constants";
import type { ListItemRow } from "./types";

/** Fields a client may set when creating an item. */
export interface ListItemInput {
  /** Optional client-made uuid (offline clients create ids themselves). */
  id?: string;
  kind: ListItemKind;
  text: string;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  status?: Exclude<ListItemStatus, "entered_in_error">;
  startDate?: string | null;
  endDate?: string | null;
  note?: string | null;
  relation?: string | null;
  reaction?: string | null;
  severity?: AllergySeverity | null;
  doseText?: string | null;
}

export interface CreateListItemsRequest {
  items: ListItemInput[];
}

/** PATCH body: any subset; `kind` and `id` can't change. */
export type UpdateListItemRequest = Partial<Omit<ListItemInput, "id" | "kind" | "status">> & {
  status?: ListItemStatus;
};

export interface ListItemsResponse {
  items: ListItemRow[];
}
export interface ListItemResponse {
  item: ListItemRow;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isListItemKind(v: unknown): v is ListItemKind {
  return typeof v === "string" && (LIST_ITEM_KINDS as readonly string[]).includes(v);
}

function optString(
  obj: Record<string, unknown>,
  key: string,
  max: number,
  errors: string[],
  prefix: string,
): string | null | undefined {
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

function optDate(
  obj: Record<string, unknown>,
  key: string,
  errors: string[],
  prefix: string,
): string | null | undefined {
  const v = obj[key];
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string" || !DATE_RE.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    errors.push(`${prefix}${key} must be a date (YYYY-MM-DD)`);
    return undefined;
  }
  return v;
}

type ReadFields = Omit<Partial<ListItemInput>, "status"> & { status?: ListItemStatus };

function readFields(
  obj: Record<string, unknown>,
  errors: string[],
  prefix: string,
): ReadFields {
  const out: ReadFields = {};
  const L = LIST_ITEM_LIMITS;
  if (obj.text !== undefined) {
    if (typeof obj.text !== "string" || obj.text.trim() === "") {
      errors.push(`${prefix}text must be a non-empty string`);
    } else if (obj.text.trim().length > L.textMax) {
      errors.push(`${prefix}text is longer than ${L.textMax} characters`);
    } else {
      out.text = obj.text.trim();
    }
  }
  const set = <K extends keyof ListItemInput>(k: K, v: ListItemInput[K] | undefined) => {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  };
  set("codeSystem", optString(obj, "codeSystem", L.shortFieldMax, errors, prefix));
  set("code", optString(obj, "code", 64, errors, prefix));
  set("codeDisplay", optString(obj, "codeDisplay", L.shortFieldMax * 4, errors, prefix));
  set("startDate", optDate(obj, "startDate", errors, prefix));
  set("endDate", optDate(obj, "endDate", errors, prefix));
  set("note", optString(obj, "note", L.noteMax, errors, prefix));
  set("relation", optString(obj, "relation", L.shortFieldMax, errors, prefix));
  set("reaction", optString(obj, "reaction", L.shortFieldMax, errors, prefix));
  set("doseText", optString(obj, "doseText", L.shortFieldMax, errors, prefix));
  if (obj.severity !== undefined && obj.severity !== null) {
    if (!(ALLERGY_SEVERITIES as readonly unknown[]).includes(obj.severity)) {
      errors.push(`${prefix}severity must be one of ${ALLERGY_SEVERITIES.join(", ")}`);
    } else {
      out.severity = obj.severity as AllergySeverity;
    }
  } else if (obj.severity === null) {
    out.severity = null;
  }
  if (obj.status !== undefined) {
    if (!(LIST_ITEM_STATUSES as readonly unknown[]).includes(obj.status)) {
      errors.push(`${prefix}status must be one of ${LIST_ITEM_STATUSES.join(", ")}`);
    } else {
      out.status = obj.status as ListItemStatus;
    }
  }
  if ((out.code && !out.codeSystem && obj.codeSystem === undefined) || (out.codeSystem && !out.code)) {
    errors.push(`${prefix}code and codeSystem go together`);
  }
  return out;
}

/** Checks kind-specific fields: e.g. `reaction` only on allergies. */
function checkKindFields(
  kind: ListItemKind,
  v: ReadFields,
  errors: string[],
  prefix: string,
) {
  const only: Array<[keyof ReadFields, ListItemKind]> = [
    ["relation", "family_history"],
    ["reaction", "allergy"],
    ["severity", "allergy"],
    ["doseText", "medication"],
  ];
  for (const [field, allowed] of only) {
    if (v[field] != null && kind !== allowed) {
      errors.push(`${prefix}${String(field)} is only for ${allowed} items`);
    }
  }
}

export function validateCreateListItems(body: unknown): ValidationResult<CreateListItemsRequest> {
  const errors: string[] = [];
  if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
    return { ok: false, errors: ["items must be an array"] };
  }
  const raw = (body as { items: unknown[] }).items;
  if (raw.length === 0) return { ok: false, errors: ["items is empty"] };
  if (raw.length > LIST_ITEM_LIMITS.itemsPerRequest) {
    return { ok: false, errors: [`at most ${LIST_ITEM_LIMITS.itemsPerRequest} items per request`] };
  }
  const items: ListItemInput[] = [];
  raw.forEach((entry, i) => {
    const prefix = `items[${i}].`;
    if (!entry || typeof entry !== "object") {
      errors.push(`items[${i}] must be an object`);
      return;
    }
    const obj = entry as Record<string, unknown>;
    if (!isListItemKind(obj.kind)) {
      errors.push(`${prefix}kind must be one of ${LIST_ITEM_KINDS.join(", ")}`);
      return;
    }
    if (obj.id !== undefined && (typeof obj.id !== "string" || !UUID_RE.test(obj.id))) {
      errors.push(`${prefix}id must be a uuid`);
    }
    if (obj.text === undefined) errors.push(`${prefix}text is required`);
    const fields = readFields(obj, errors, prefix);
    if (fields.status === "entered_in_error") {
      errors.push(`${prefix}status can't be entered_in_error on create`);
    }
    checkKindFields(obj.kind, fields, errors, prefix);
    items.push({
      ...(fields as unknown as ListItemInput),
      ...(typeof obj.id === "string" ? { id: obj.id } : {}),
      kind: obj.kind,
      text: fields.text ?? "",
    } as ListItemInput);
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: { items } };
}

export function validateUpdateListItem(
  body: unknown,
  kind: ListItemKind,
): ValidationResult<UpdateListItemRequest> {
  const errors: string[] = [];
  if (!body || typeof body !== "object") return { ok: false, errors: ["body must be an object"] };
  const obj = body as Record<string, unknown>;
  if (obj.kind !== undefined && obj.kind !== kind) errors.push("kind can't change");
  if (obj.id !== undefined) errors.push("id can't change");
  const fields = readFields(obj, errors, "");
  checkKindFields(kind, fields, errors, "");
  if (Object.keys(fields).length === 0 && errors.length === 0) errors.push("nothing to change");
  return errors.length ? { ok: false, errors } : { ok: true, value: fields as UpdateListItemRequest };
}
