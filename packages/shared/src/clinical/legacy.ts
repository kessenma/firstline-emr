// Conversions between the six old free-text history columns and list items (plan D5).
// Pure functions: used by the migration test, the server bridge, CSV upload and restore.

import {
  LEGACY_COLUMN_KIND,
  LEGACY_NO_ALLERGY_STRINGS,
  NO_KNOWN_ALLERGIES,
  type LegacyColumn,
  type ListItemKind,
  type ListItemStatus,
} from "./constants";
import type { LegacyComparableItem } from "./types";

/**
 * Splits an old text field into items. Separators are newline and `;` (no writer joins items
 * today; commas stay inside one item, e.g. "metformin 500 mg, twice daily"). Trims, drops
 * empties and exact duplicates, keeps the order.
 */
export function splitLegacyText(text: string | null | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n|\r|;/)) {
    const line = raw.trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out;
}

/** True when an old allergies line means "no known allergies". */
export function isLegacyNoAllergy(line: string): boolean {
  return LEGACY_NO_ALLERGY_STRINGS.includes(normalizeLine(line));
}

/** True for the reserved "no known allergies" row. */
export function isNoKnownAllergies(item: Pick<LegacyComparableItem, "code" | "codeSystem">): boolean {
  return item.code === NO_KNOWN_ALLERGIES.code && item.codeSystem === NO_KNOWN_ALLERGIES.codeSystem;
}

/** Trim, collapse inner whitespace, case-fold. */
export function normalizeLine(line: string): string {
  return line.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

const NKA_TOKEN = "\u0000nka";

function itemKey(item: LegacyComparableItem): string {
  if (item.kind === "allergy" && (isNoKnownAllergies(item) || isLegacyNoAllergy(item.text))) {
    return NKA_TOKEN;
  }
  return normalizeLine(item.text);
}

function lineKey(line: string, kind: ListItemKind): string {
  if (kind === "allergy" && isLegacyNoAllergy(line)) return NKA_TOKEN;
  return normalizeLine(line);
}

/** A new list item described by an old text line. */
export interface LegacyItemDraft {
  kind: ListItemKind;
  status: Extract<ListItemStatus, "active" | "inactive">;
  text: string;
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
}

/** Turns one old column's text into item drafts (the migration and restore use this). */
export function legacyTextToItems(
  column: LegacyColumn,
  text: string | null | undefined,
): LegacyItemDraft[] {
  const { kind, status } = LEGACY_COLUMN_KIND[column];
  return splitLegacyText(text).map((line) => lineToDraft(line, kind, status));
}

function lineToDraft(
  line: string,
  kind: ListItemKind,
  status: Extract<ListItemStatus, "active" | "inactive">,
): LegacyItemDraft {
  if (kind === "allergy" && isLegacyNoAllergy(line)) {
    return {
      kind,
      status: "active",
      text: NO_KNOWN_ALLERGIES.text,
      codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
      code: NO_KNOWN_ALLERGIES.code,
      codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
    };
  }
  return { kind, status, text: line, codeSystem: null, code: null, codeDisplay: null };
}

function createdMs(item: LegacyComparableItem): number {
  const v = item.createdAt;
  if (!v) return 0;
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * The text an old column shows for a patient's items: one item per line, in creation order.
 * `prev_meds` takes inactive medicines, `current_meds` active ones; the other columns take
 * active items of their kind. The "no known allergies" row shows as "No allergies", the string
 * old apps treat as the "No" answer. Returns null when nothing qualifies.
 */
export function summarize(
  items: readonly LegacyComparableItem[],
  column: LegacyColumn,
): string | null {
  const { kind, status } = LEGACY_COLUMN_KIND[column];
  const lines: string[] = [];
  const seen = new Set<string>();
  const picked = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.kind === kind && item.status === status)
    .sort((a, b) => createdMs(a.item) - createdMs(b.item) || a.index - b.index);
  for (const { item } of picked) {
    const line =
      kind === "allergy" && isNoKnownAllergies(item) ? NO_KNOWN_ALLERGIES.legacyText : item.text.trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.length ? lines.join("\n") : null;
}

/**
 * Lines of an old text field that match no existing item of the column's kind (compared
 * trimmed, whitespace-collapsed and case-folded). Items of every status count as a match, so
 * stale text from an offline phone never brings back an item that was removed or stopped on
 * the web. Missing lines are ignored (D5): an old app can add, never remove.
 */
export function newLinesIn(
  text: string | null | undefined,
  items: readonly LegacyComparableItem[],
  column?: LegacyColumn,
): string[] {
  const kind = column ? LEGACY_COLUMN_KIND[column].kind : undefined;
  const relevant = kind ? items.filter((i) => i.kind === kind) : items;
  const lineKind: ListItemKind = kind ?? relevant[0]?.kind ?? "problem";
  const known = new Set(relevant.map(itemKey));
  const out: string[] = [];
  for (const line of splitLegacyText(text)) {
    const key = lineKey(line, lineKind);
    if (known.has(key)) continue;
    known.add(key);
    out.push(line);
  }
  return out;
}

/** Item drafts for the new lines of an old column (the bridge for old phone builds). */
export function newItemsFromLegacyText(
  column: LegacyColumn,
  text: string | null | undefined,
  items: readonly LegacyComparableItem[],
): LegacyItemDraft[] {
  const { kind, status } = LEGACY_COLUMN_KIND[column];
  return newLinesIn(text, items, column).map((line) => lineToDraft(line, kind, status));
}
