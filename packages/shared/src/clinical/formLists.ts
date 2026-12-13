// The create-patient forms' lists (problems, surgeries, family history, allergies, medicines)
// as draft text and as list items. Pure; the phone form and the web form both use it, so a
// patient added on either gets the same rows.
//
// Drafts keep text, one entry per line, and "No allergies" for the no-known-allergies answer
// (the strings the old forms wrote): the phone in its local-only patient_drafts table, the web
// in the server's patient_drafts table. Publishing converts that text with splitLegacyText /
// legacyTextToItems, so a draft and a form filled in one go give the same rows. The CSV
// uploads use the same rules per cell.
//
// A surgery's date and a family member's relation (Q68) ride on their draft line as a tag at
// its end: "Appendectomy [date: 2019-04-01]", "Diabetes [relation: Mother]". Lines without a
// tag (every draft saved before) read as before.

import { LIST_ITEM_LIMITS, NO_KNOWN_ALLERGIES, type LegacyColumn } from "./constants";
import { isLegacyNoAllergy, legacyTextToItems, normalizeLine, splitLegacyText } from "./legacy";
import { validateCreateListItems, type ListItemInput } from "./api";
import { noKnownAllergiesInput } from "./chart";

/** Allergy question: not answered, "Yes" (with a list), or "No allergies". */
export type AllergyAnswer = "" | "yes" | "none";
/** Medicines question: not answered, "Yes" (with a list), or "No". */
export type MedicationAnswer = "" | "yes" | "no";

/** What a form holds for the five lists. Entries are what the person typed, one per input. */
export interface FormLists {
  problems: string[];
  surgeries: string[];
  /** Optional date per surgery, same index as `surgeries` (YYYY-MM-DD, as the chart takes). */
  surgeryDates?: string[];
  familyHistory: string[];
  /** Optional relation per family history entry, same index ("Mother"; free text, as the chart). */
  familyRelations?: string[];
  medicationAnswer: MedicationAnswer;
  medications: string[];
  allergyAnswer: AllergyAnswer;
  allergies: string[];
}

export function emptyFormLists(): FormLists {
  return {
    problems: [],
    surgeries: [],
    surgeryDates: [],
    familyHistory: [],
    familyRelations: [],
    medicationAnswer: "",
    medications: [],
    allergyAnswer: "",
    allergies: [],
  };
}

/** A draft's text columns for the lists (null when empty). */
export interface DraftListText {
  pmhx: string | null;
  pshx: string | null;
  famhx: string | null;
  current_meds: string | null;
  allergies: string | null;
}

/** Longest entry the forms accept (the API's short-field limit keeps entries one line long). */
export const ENTRY_MAX_LENGTH = LIST_ITEM_LIMITS.shortFieldMax;
/** Most entries one list on a form takes. */
export const MAX_ENTRIES = 30;

/** Trimmed, non-empty entries with repeats removed (compared case-folded), in order. */
export function uniqueEntries(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of entries) {
    const text = raw.trim();
    if (!text) continue;
    const key = normalizeLine(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function joinEntries(entries: readonly string[]): string | null {
  const unique = uniqueEntries(entries);
  return unique.length ? unique.join("\n") : null;
}

/** The tag a draft line carries for each column that has one. */
const DETAIL_TAG = { pshx: "date", famhx: "relation" } as const;
type DetailColumn = keyof typeof DETAIL_TAG;

/** A detail value as it can sit in a tag: one line, no "]" or ";" (they split or end it). */
function cleanDetail(value: string | undefined): string {
  return (value ?? "").replace(/[\]\r\n;]/g, " ").replace(/\s+/g, " ").trim();
}

/** One draft line: the entry, plus its tag when it has a detail. */
export function draftLine(column: DetailColumn, text: string, detail?: string): string {
  const d = cleanDetail(detail);
  return d ? `${text} [${DETAIL_TAG[column]}: ${d}]` : text;
}

/** A draft line → its entry and detail ("" when it has no tag). */
export function parseDraftLine(column: DetailColumn, line: string): { text: string; detail: string } {
  const m = new RegExp(`^(.*?)\\s*\\[${DETAIL_TAG[column]}:\\s*([^\\]]*)\\]\\s*$`).exec(line);
  if (!m || !m[1].trim()) return { text: line.trim(), detail: "" };
  return { text: m[1].trim(), detail: m[2].trim() };
}

/** Entries with their details, trimmed, empty entries dropped, repeats (case-folded) kept once. */
function uniquePairs(texts: readonly string[], details: readonly string[] = []): Array<{ text: string; detail: string }> {
  const seen = new Set<string>();
  const out: Array<{ text: string; detail: string }> = [];
  texts.forEach((raw, i) => {
    const text = raw.trim();
    if (!text) return;
    const key = normalizeLine(text);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ text, detail: cleanDetail(details[i]) });
  });
  return out;
}

function joinWithDetails(column: DetailColumn, texts: readonly string[], details?: readonly string[]): string | null {
  const pairs = uniquePairs(texts, details);
  return pairs.length ? pairs.map((p) => draftLine(column, p.text, p.detail)).join("\n") : null;
}

function splitWithDetails(column: DetailColumn, text: string | null): { texts: string[]; details: string[] } {
  const parsed = splitLegacyText(text).map((l) => parseDraftLine(column, l));
  return { texts: parsed.map((p) => p.text), details: parsed.map((p) => p.detail) };
}

const FULL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isRealDate(s: string): boolean {
  if (!FULL_DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * A sentence for a surgery date the chart wouldn't take (it takes YYYY-MM-DD only), or null.
 * Both create forms check this before creating, so a half-typed date gets a clear message.
 */
export function formListsDateError(lists: FormLists): string | null {
  for (const p of uniquePairs(lists.surgeries, lists.surgeryDates)) {
    if (p.detail && !isRealDate(p.detail)) {
      return `Surgery date for "${p.text}": enter the date as YYYY-MM-DD, or leave it empty.`;
    }
  }
  return null;
}

/** True when the form has anything in its lists (auto-save skips empty forms). */
export function hasListContent(lists: FormLists): boolean {
  return Object.values(formListsToDraftText(lists)).some((v) => v !== null);
}

/** Form lists → the draft's text columns. */
export function formListsToDraftText(lists: FormLists): DraftListText {
  let allergies: string | null = null;
  if (lists.allergyAnswer === "none") allergies = NO_KNOWN_ALLERGIES.legacyText;
  else if (lists.allergyAnswer === "yes") allergies = joinEntries(lists.allergies);
  return {
    pmhx: joinEntries(lists.problems),
    pshx: joinWithDetails("pshx", lists.surgeries, lists.surgeryDates),
    famhx: joinWithDetails("famhx", lists.familyHistory, lists.familyRelations),
    current_meds: lists.medicationAnswer === "yes" ? joinEntries(lists.medications) : null,
    allergies,
  };
}

/** A draft row's text columns → the form's lists. Missing columns read as empty. */
export function draftTextToFormLists(row: Partial<Record<keyof DraftListText, unknown>>): FormLists {
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const medications = splitLegacyText(text(row.current_meds));
  const allergyLines = splitLegacyText(text(row.allergies));
  let allergyAnswer: AllergyAnswer = "";
  let allergies: string[] = [];
  if (allergyLines.length > 0 && allergyLines.every(isLegacyNoAllergy)) {
    allergyAnswer = "none";
  } else if (allergyLines.length > 0) {
    allergyAnswer = "yes";
    allergies = allergyLines.filter((l) => !isLegacyNoAllergy(l));
  }
  const surgeries = splitWithDetails("pshx", text(row.pshx));
  const family = splitWithDetails("famhx", text(row.famhx));
  return {
    problems: splitLegacyText(text(row.pmhx)),
    surgeries: surgeries.texts,
    surgeryDates: surgeries.details,
    familyHistory: family.texts,
    familyRelations: family.details,
    medicationAnswer: medications.length > 0 ? "yes" : "",
    medications,
    allergyAnswer,
    allergies,
  };
}

function columnItems(column: LegacyColumn, text: string | null | undefined): ListItemInput[] {
  return legacyTextToItems(column, text).map((d) => ({ kind: d.kind, text: d.text, status: d.status }));
}

/**
 * The allergy rows for one block of text. "No allergies" (and the other no-allergy words)
 * becomes the no-known-allergies row; when the same text also names a real allergy, the real
 * allergy wins and the "no" is dropped, since the two can't both be active.
 */
export function allergyItemsFromText(text: string | null | undefined): ListItemInput[] {
  const real: ListItemInput[] = [];
  let nka = false;
  for (const d of legacyTextToItems("allergies", text)) {
    if (d.code === NO_KNOWN_ALLERGIES.code) nka = true;
    else real.push({ kind: "allergy", text: d.text, status: d.status });
  }
  if (real.length > 0) return real;
  return nka ? [noKnownAllergiesInput()] : [];
}

/** Draft lines of a tagged column → items, with the surgery date or the relation set. */
function detailItems(column: DetailColumn, text: string | null | undefined): ListItemInput[] {
  return splitLegacyText(text).map((line) => {
    const { text: entry, detail } = parseDraftLine(column, line);
    const item: ListItemInput = { kind: column === "pshx" ? "surgery" : "family_history", text: entry, status: "active" };
    if (detail && column === "pshx") item.startDate = detail;
    if (detail && column === "famhx") item.relation = detail;
    return item;
  });
}

/**
 * The draft's text columns → list items, in the chart's order. Empty columns make no rows. A
 * surgery line's date tag becomes the item's date, a family line's relation tag its relation.
 */
export function draftTextToListItems(text: Partial<DraftListText>): ListItemInput[] {
  return [
    ...columnItems("pmhx", text.pmhx),
    ...detailItems("pshx", text.pshx),
    ...detailItems("famhx", text.famhx),
    ...allergyItemsFromText(text.allergies),
    ...columnItems("current_meds", text.current_meds),
  ];
}

/** List items for a patient created from a form (the same as publishing its draft). */
export function formListItems(lists: FormLists): ListItemInput[] {
  return draftTextToListItems(formListsToDraftText(lists));
}

/** A whole CSV cell meaning "nothing to list" (the old template used "None" for medicines). */
const NONE_CELLS = ["none", "no", "nil", "n/a", "na", "-"];
/**
 * An allergies cell meaning "not asked". Old phone builds wrote "Unknown" for an empty
 * allergies cell, so the server sees the word, not the empty cell.
 */
const UNANSWERED_ALLERGY_CELLS = ["unknown"];

/** True when a whole medicines cell (or old-app field) says "no medicines" ("None", "N/A"…). */
export function isNoMedicationAnswer(text: string | null | undefined): boolean {
  return typeof text === "string" && NONE_CELLS.includes(normalizeLine(text));
}

/** True when a whole allergies cell (or old-app field) is the "Unknown" an empty cell became. */
export function isUnansweredAllergies(text: string | null | undefined): boolean {
  return typeof text === "string" && UNANSWERED_ALLERGY_CELLS.includes(normalizeLine(text));
}

/**
 * The list columns of both CSV templates (web and phone), in the chart's order. Each cell is
 * text; several items in one cell are separated by ";" (or a line break). `currentMeds` and
 * `allergies` are required columns; the three history columns are optional, so files made
 * from the older template still load.
 */
export const CSV_LIST_COLUMNS = ["problems", "surgeries", "familyHistory", "currentMeds", "allergies"] as const;
export const CSV_OPTIONAL_LIST_COLUMNS = ["problems", "surgeries", "familyHistory"] as const;
export type CsvListColumn = (typeof CSV_LIST_COLUMNS)[number];
/** One CSV row's list cells, as typed. */
export type CsvListCells = Partial<Record<CsvListColumn, string>>;

/** The list cells of a parsed CSV row (header → value); missing columns read as "". */
export function csvListCells(row: Record<string, string | undefined>): Record<CsvListColumn, string> {
  const out = {} as Record<CsvListColumn, string>;
  for (const c of CSV_LIST_COLUMNS) out[c] = row[c] ?? "";
  return out;
}

const HISTORY_CSV_COLUMNS: ReadonlyArray<[CsvListColumn, LegacyColumn]> = [
  ["problems", "pmhx"],
  ["surgeries", "pshx"],
  ["familyHistory", "famhx"],
];

/**
 * List items for one CSV row, in the chart's order. Cells stay text for the person filling the
 * sheet; each cell is split on newline and ";". An empty cell makes no row, and so does a whole
 * cell of "None" (or "N/A", "-") in the problems, surgeries, family history and medicines
 * columns. "No allergies" (or "None") in the allergies column is the no-known-allergies row;
 * "Unknown" there makes no row. The server applies the same allergy and medicine rules to the
 * old text fields older phone builds still send (apps/web/lib/clinical/bridge.ts).
 */
export function csvRowListItems(row: CsvListCells): ListItemInput[] {
  const history = HISTORY_CSV_COLUMNS.flatMap(([cell, column]) =>
    isNoMedicationAnswer(row[cell]) ? [] : columnItems(column, row[cell]),
  );
  const medItems = isNoMedicationAnswer(row.currentMeds) ? [] : columnItems("current_meds", row.currentMeds);
  const allergyItems = isUnansweredAllergies(row.allergies) ? [] : allergyItemsFromText(row.allergies);
  return [...history, ...allergyItems, ...medItems];
}

/** The rows a CSV row will create, as short text per list for its preview ("" when none). */
export function csvRowPreview(row: CsvListCells): {
  problems: string;
  surgeries: string;
  familyHistory: string;
  medicines: string;
  allergies: string;
} {
  const items = csvRowListItems(row);
  const of = (kind: ListItemInput["kind"]) =>
    items
      .filter((i) => i.kind === kind)
      .map((i) => i.text)
      .join("; ");
  return {
    problems: of("problem"),
    surgeries: of("surgery"),
    familyHistory: of("family_history"),
    medicines: of("medication"),
    allergies: of("allergy"),
  };
}

/**
 * Checks items with the API's own validator, so the server has no reason to refuse them.
 * Returns the first error as a sentence, or null when they are fine (or there are none).
 */
export function listItemsError(items: readonly ListItemInput[]): string | null {
  if (items.length === 0) return null;
  const checked = validateCreateListItems({ items });
  return checked.ok ? null : checked.errors.join("; ");
}
