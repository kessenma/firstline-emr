// The create-patient forms' lists (problems, surgeries, family history, allergies, medicines)
// as draft text and as list items. Pure; the phone form and the web form both use it, so a
// patient added on either gets the same rows.
//
// Drafts keep text, one entry per line, and "No allergies" for the no-known-allergies answer
// (the strings the old forms wrote): the phone in its local-only patient_drafts table, the web
// in the server's patient_drafts table. Publishing converts that text with splitLegacyText /
// legacyTextToItems, so a draft and a form filled in one go give the same rows. The CSV
// uploads use the same rules per cell.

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
  familyHistory: string[];
  medicationAnswer: MedicationAnswer;
  medications: string[];
  allergyAnswer: AllergyAnswer;
  allergies: string[];
}

export function emptyFormLists(): FormLists {
  return {
    problems: [],
    surgeries: [],
    familyHistory: [],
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
    pshx: joinEntries(lists.surgeries),
    famhx: joinEntries(lists.familyHistory),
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
  return {
    problems: splitLegacyText(text(row.pmhx)),
    surgeries: splitLegacyText(text(row.pshx)),
    familyHistory: splitLegacyText(text(row.famhx)),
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

/** The draft's text columns → list items, in the chart's order. Empty columns make no rows. */
export function draftTextToListItems(text: Partial<DraftListText>): ListItemInput[] {
  return [
    ...columnItems("pmhx", text.pmhx),
    ...columnItems("pshx", text.pshx),
    ...columnItems("famhx", text.famhx),
    ...allergyItemsFromText(text.allergies),
    ...columnItems("current_meds", text.current_meds),
  ];
}

/** List items for a patient created from a form (the same as publishing its draft). */
export function formListItems(lists: FormLists): ListItemInput[] {
  return draftTextToListItems(formListsToDraftText(lists));
}

/** A CSV medicines cell meaning "takes no medicines" (the template's own example uses "None"). */
const NO_MEDICATION_CELLS = ["none", "no", "nil", "n/a", "na", "-"];
/**
 * An allergies cell meaning "not asked". Old phone builds wrote "Unknown" for an empty
 * allergies cell, so the server sees the word, not the empty cell.
 */
const UNANSWERED_ALLERGY_CELLS = ["unknown"];

/** True when a whole medicines cell (or old-app field) says "no medicines" ("None", "N/A"…). */
export function isNoMedicationAnswer(text: string | null | undefined): boolean {
  return typeof text === "string" && NO_MEDICATION_CELLS.includes(normalizeLine(text));
}

/** True when a whole allergies cell (or old-app field) is the "Unknown" an empty cell became. */
export function isUnansweredAllergies(text: string | null | undefined): boolean {
  return typeof text === "string" && UNANSWERED_ALLERGY_CELLS.includes(normalizeLine(text));
}

/**
 * List items for one CSV row. Cells stay text for the person filling the sheet; each cell is
 * split on newline and ";". An empty cell makes no row. "None" in the medicines column makes
 * no row; "No allergies" (or "None") in the allergies column is the no-known-allergies row;
 * "Unknown" in the allergies column makes no row. The server applies the same rules to the
 * old text fields older phone builds still send (apps/web/lib/clinical/bridge.ts).
 */
export function csvRowListItems(row: { currentMeds?: string; allergies?: string }): ListItemInput[] {
  const medItems = isNoMedicationAnswer(row.currentMeds) ? [] : columnItems("current_meds", row.currentMeds);
  const allergyItems = isUnansweredAllergies(row.allergies) ? [] : allergyItemsFromText(row.allergies);
  return [...allergyItems, ...medItems];
}

/** The rows a CSV row will create, as short text for its preview ("" when none). */
export function csvRowPreview(row: { currentMeds?: string; allergies?: string }): {
  medicines: string;
  allergies: string;
} {
  const items = csvRowListItems(row);
  const of = (kind: ListItemInput["kind"]) =>
    items
      .filter((i) => i.kind === kind)
      .map((i) => i.text)
      .join("; ");
  return { medicines: of("medication"), allergies: of("allergy") };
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
