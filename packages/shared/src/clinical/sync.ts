// packages/shared/src/clinical/sync.ts
// The phone's local copy of patient_list_items (PowerSync, SQLite) in both directions:
// a synced row → ListItemRow, and a ListItemInput → the row the phone inserts locally.
// Pure and tested in sync.test.ts. Upload of local writes is a separate concern (the phone's
// PowerSync connector posts to /api/patient/{id}/list-items).
//
// Local columns are the ones the `clinical_lists` bucket selects (sync-rules.yaml) and the
// phone schema declares (powerSyncSchema.ts); every value is text or null there.
import {
  ALLERGY_SEVERITIES,
  LIST_ITEM_KINDS,
  LIST_ITEM_SOURCES,
  LIST_ITEM_STATUSES,
  type AllergySeverity,
  type ListItemKind,
  type ListItemSource,
  type ListItemStatus,
} from "./constants";
import type { ListItemInput, UpdateListItemRequest } from "./api";
import type { ListItemRow } from "./types";

/** Columns of a local patient_list_items row, in the bucket's order (besides `id`). */
export const LIST_ITEM_SYNC_COLUMNS = [
  "patient_id",
  "kind",
  "text",
  "code_system",
  "code",
  "code_display",
  "status",
  "start_date",
  "end_date",
  "reaction",
  "severity",
  "dose_text",
  "relation",
  "note",
  "source",
  "recorded_by_id",
  "recorded_by_name",
  "created_at",
  "updated_at",
] as const;

export type ListItemSyncColumn = (typeof LIST_ITEM_SYNC_COLUMNS)[number];

/** A local patient_list_items row as SQLite returns it (snake_case, text or null). */
export type ListItemSyncRow = { id: string } & Record<ListItemSyncColumn, string | null>;

/** camelCase field → local column, for the fields a client may write. */
export const LIST_ITEM_FIELD_COLUMNS: {
  readonly [K in keyof UpdateListItemRequest]-?: ListItemSyncColumn;
} = {
  text: "text",
  codeSystem: "code_system",
  code: "code",
  codeDisplay: "code_display",
  status: "status",
  startDate: "start_date",
  endDate: "end_date",
  note: "note",
  relation: "relation",
  reaction: "reaction",
  severity: "severity",
  doseText: "dose_text",
};

const DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/;
// "2026-12-13 11:36:31.123Z", "2026-12-13 11:36:31+00", "2026-12-13T11:36:31.123456+00:00"
const TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}(?::?\d{2})?)?$/;

/** Text or null: empty strings and non-strings become null. */
function textOrNull(v: unknown): string | null {
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  return typeof v === "string" && v !== "" ? v : null;
}

/** A date column as `YYYY-MM-DD` (a longer date-time keeps only its date part), else null. */
export function syncDate(v: unknown): string | null {
  const s = textOrNull(v);
  if (!s) return null;
  const m = DATE_PREFIX_RE.exec(s.trim());
  return m ? m[1] : null;
}

/**
 * A timestamp column as an ISO string that every JS engine parses (`T` separator, `Z` or a
 * `±HH:MM` offset). Postgres text (`2026-12-13 11:36:31.123+00`) arrives with a space, which
 * Hermes' Date.parse doesn't accept. Unknown shapes are kept as they are.
 */
export function syncTimestamp(v: unknown): string | null {
  const s = textOrNull(v);
  if (!s) return null;
  const m = TIMESTAMP_RE.exec(s.trim());
  if (!m) return s;
  const [, date, time, zone] = m;
  let tz = zone ?? "Z";
  if (tz !== "Z") {
    const digits = tz.slice(1).replace(":", "");
    const hh = digits.slice(0, 2);
    const mm = digits.slice(2, 4) || "00";
    tz = hh === "00" && mm === "00" ? "Z" : `${tz[0]}${hh}:${mm}`;
  }
  return `${date}T${time}${tz}`;
}

function oneOf<T extends string>(allowed: readonly T[], v: unknown): T | null {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

/**
 * A local patient_list_items row → ListItemRow. Never throws: missing text becomes "", an
 * unknown status reads as active, an unknown source as clinician, an unknown severity as null.
 * Callers drop rows whose `kind` is unknown with {@link isListItemSyncRow} first.
 */
export function listItemFromSyncRow(row: Partial<ListItemSyncRow> & { id: string }): ListItemRow {
  const kind = (oneOf(LIST_ITEM_KINDS, row.kind) ?? "problem") as ListItemKind;
  const createdAt = syncTimestamp(row.created_at) ?? "";
  return {
    id: row.id,
    patientId: textOrNull(row.patient_id) ?? "",
    kind,
    text: textOrNull(row.text) ?? "",
    codeSystem: textOrNull(row.code_system),
    code: textOrNull(row.code),
    codeDisplay: textOrNull(row.code_display),
    status: (oneOf(LIST_ITEM_STATUSES, row.status) ?? "active") as ListItemStatus,
    startDate: syncDate(row.start_date),
    endDate: syncDate(row.end_date),
    note: textOrNull(row.note),
    source: (oneOf(LIST_ITEM_SOURCES, row.source) ?? "clinician") as ListItemSource,
    recordedById: textOrNull(row.recorded_by_id),
    recordedByName: textOrNull(row.recorded_by_name),
    createdAt,
    updatedAt: syncTimestamp(row.updated_at) ?? createdAt,
    relation: textOrNull(row.relation),
    reaction: textOrNull(row.reaction),
    severity: oneOf(ALLERGY_SEVERITIES, row.severity) as AllergySeverity | null,
    doseText: textOrNull(row.dose_text),
  };
}

/** True when the row has an id and a kind this code knows (newer servers may add kinds). */
export function isListItemSyncRow(row: { id?: unknown; kind?: unknown }): boolean {
  return typeof row.id === "string" && row.id !== "" && oneOf(LIST_ITEM_KINDS, row.kind) !== null;
}

/** A random uuid v4. Uses crypto when the runtime has it (the phone polyfills getRandomValues). */
export function newListItemId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } })
    .crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Kind-specific columns: set only on their own kind, null on the others (as the server does). */
function kindColumn<K extends keyof ListItemInput>(
  input: ListItemInput,
  key: K,
  kinds: readonly ListItemKind[],
): string | null {
  return kinds.includes(input.kind) ? textOrNull(input[key]) : null;
}

/**
 * A create input → the row the phone inserts into its local patient_list_items. The id is the
 * input's own (a client-made uuid, so a retried upload finds the same row) or a new one;
 * `source` is clinician, `status` defaults to active, both timestamps are `nowIso`, and the
 * recorded-by columns stay null until the server's row syncs back. Dates are `YYYY-MM-DD`.
 */
export function syncRowFromInput(
  input: ListItemInput,
  patientId: string,
  nowIso: string,
  newId: () => string = newListItemId,
): ListItemSyncRow {
  return {
    id: input.id && input.id.trim() !== "" ? input.id : newId(),
    patient_id: patientId,
    kind: input.kind,
    text: input.text,
    code_system: textOrNull(input.codeSystem),
    code: textOrNull(input.code),
    code_display: textOrNull(input.codeDisplay),
    status: input.status ?? "active",
    start_date: syncDate(input.startDate),
    end_date: syncDate(input.endDate),
    reaction: kindColumn(input, "reaction", ["allergy"]),
    severity: kindColumn(input, "severity", ["allergy"]),
    dose_text: kindColumn(input, "doseText", ["medication"]),
    relation: kindColumn(input, "relation", ["family_history"]),
    note: textOrNull(input.note),
    source: "clinician",
    recorded_by_id: null,
    recorded_by_name: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

/**
 * An update (only the changed fields, e.g. from `buildUpdate` or `statusChange`) → the local
 * columns to SET, plus `updated_at`. Fields that are absent stay out; `null` clears a column.
 */
export function syncColumnsFromUpdate(
  update: UpdateListItemRequest,
  nowIso: string,
): Partial<Record<ListItemSyncColumn, string | null>> {
  const out: Partial<Record<ListItemSyncColumn, string | null>> = {};
  for (const [field, column] of Object.entries(LIST_ITEM_FIELD_COLUMNS) as [
    keyof UpdateListItemRequest,
    ListItemSyncColumn,
  ][]) {
    if (!(field in update)) continue;
    const value = update[field];
    if (value === undefined) continue;
    out[column] = column === "start_date" || column === "end_date" ? syncDate(value) : textOrNull(value);
  }
  out.updated_at = nowIso;
  return out;
}
