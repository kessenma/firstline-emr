// The old-field bridge (OpenEMR compatibility plan, D5). Pure functions, no database: the
// routes and lib/clinical/listItems.ts use them, and the unit tests cover them directly.
//
// Old phone builds (and, until P1-B, the web chart) still send the six free-text history
// fields. The server never stores that text as it arrives: lines the list doesn't have yet
// become rows, missing lines are ignored, and the column is rewritten from the rows.

import {
  LEGACY_COLUMNS,
  LEGACY_COLUMN_CAMEL,
  isNoMedicationAnswer,
  isUnansweredAllergies,
  newItemsFromLegacyText,
  type LegacyColumn,
  type LegacyComparableItem,
  type LegacyItemDraft,
} from "@firstline/shared/clinical";

/** Old-field text found in a request body, keyed by column. Only keys that were present. */
export type LegacyFields = Partial<Record<LegacyColumn, string | null>>;

/** A row to create, with the column its text came from. */
export interface PlannedLegacyItem extends LegacyItemDraft {
  column: LegacyColumn;
}

/** Every request key that names an old column (camelCase as sent, snake_case just in case). */
function keysFor(column: LegacyColumn): string[] {
  const camel = LEGACY_COLUMN_CAMEL[column];
  return camel === column ? [column] : [camel, column];
}

const ALL_LEGACY_KEYS = new Set(LEGACY_COLUMNS.flatMap(keysFor));

/**
 * Reads the six old fields from a request body. A key that is present with a string or null
 * is returned; other value types are ignored (nothing to bridge).
 */
export function pickLegacyFields(body: unknown): LegacyFields {
  const out: LegacyFields = {};
  if (!body || typeof body !== "object") return out;
  const obj = body as Record<string, unknown>;
  for (const column of LEGACY_COLUMNS) {
    for (const key of keysFor(column)) {
      if (!(key in obj)) continue;
      const v = obj[key];
      if (typeof v === "string" || v === null) {
        out[column] = v;
        break;
      }
    }
  }
  return out;
}

/** True when the body carries at least one old field with text in it. */
export function hasLegacyText(fields: LegacyFields): boolean {
  return Object.values(fields).some((v) => typeof v === "string" && v.trim() !== "");
}

/** A copy of `obj` without the six old fields, so nothing writes them to the column. */
export function stripLegacyFields<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!ALL_LEGACY_KEYS.has(k)) out[k] = v;
  }
  return out as T;
}

/**
 * The old fields an older phone build sent, minus the placeholders that mean "no answer", by
 * the same rules as the CSV uploads (`csvRowListItems` in @firstline/shared/clinical, Q46):
 * a whole medicines field of "None" (the old CSV template's example) and a whole allergies
 * field of "Unknown" (what old builds sent for an empty allergies cell) make no row. "No
 * allergies" / "None" under allergies stays the no-known-allergies row (planLegacyItems).
 * Only for requests from older apps; column text already stored is never re-read this way.
 */
export function oldAppLegacyFields(fields: LegacyFields): LegacyFields {
  const out: LegacyFields = { ...fields };
  if (isUnansweredAllergies(out.allergies)) delete out.allergies;
  if (isNoMedicationAnswer(out.current_meds)) delete out.current_meds;
  if (isNoMedicationAnswer(out.prev_meds)) delete out.prev_meds;
  return out;
}

/**
 * The rows to create for old-field text, given the patient's existing items (every status).
 * Columns are handled in LEGACY_COLUMNS order and each planned row counts as existing for the
 * next column, so a medicine listed under both `current_meds` and `prev_meds` becomes one row
 * (active). Never plans a removal or an edit.
 */
export function planLegacyItems(
  fields: LegacyFields,
  existing: readonly LegacyComparableItem[],
): PlannedLegacyItem[] {
  const known: LegacyComparableItem[] = [...existing];
  const planned: PlannedLegacyItem[] = [];
  for (const column of LEGACY_COLUMNS) {
    const text = fields[column];
    if (typeof text !== "string" || text.trim() === "") continue;
    for (const draft of newItemsFromLegacyText(column, text, known)) {
      planned.push({ ...draft, column });
      known.push({ kind: draft.kind, text: draft.text, status: draft.status, code: draft.code, codeSystem: draft.codeSystem });
    }
  }
  return planned;
}
