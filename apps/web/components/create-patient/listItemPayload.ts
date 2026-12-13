// What the web create-patient form and CSV upload send as list items (OpenEMR plan, P1-C, Q53).
// The rules live in @firstline/shared/clinical (formLists.ts), shared with the phone's form, so
// a patient added on either gets the same rows. This file maps the web form's fields onto them.

import {
  csvRowListItems as sharedCsvRowListItems,
  draftTextToFormLists,
  emptyFormLists,
  formListItems as sharedFormListItems,
  formListsToDraftText,
  type AllergyAnswer,
  type CsvListCells,
  type FormLists,
  type ListItemInput,
  type MedicationAnswer,
} from "@firstline/shared/clinical";

export type { AllergyAnswer, FormLists, MedicationAnswer };

/** List items for the lists given; lists left out count as empty. */
export function formListItems(lists: Partial<FormLists>): ListItemInput[] {
  return sharedFormListItems({ ...emptyFormLists(), ...lists });
}

/** The web form's list fields (react-hook-form values). */
export interface CreatePatientListFields {
  problemItems: string[];
  surgeryItems: string[];
  /** Optional date per surgery row (same index), YYYY-MM-DD. */
  surgeryDates: string[];
  familyHistoryItems: string[];
  /** Optional relation per family history row (same index). */
  familyRelations: string[];
  medicationAnswer: MedicationAnswer;
  medicationItems: string[];
  allergyAnswer: AllergyAnswer;
  allergyItems: string[];
}

export function fieldsToFormLists(f: CreatePatientListFields): FormLists {
  return {
    problems: f.problemItems,
    surgeries: f.surgeryItems,
    surgeryDates: f.surgeryDates,
    familyHistory: f.familyHistoryItems,
    familyRelations: f.familyRelations,
    medicationAnswer: f.medicationAnswer,
    medications: f.medicationItems,
    allergyAnswer: f.allergyAnswer,
    allergies: f.allergyItems,
  };
}

export function formListsToFields(lists: FormLists): CreatePatientListFields {
  return {
    problemItems: lists.problems,
    surgeryItems: lists.surgeries,
    surgeryDates: lists.surgeryDates ?? [],
    familyHistoryItems: lists.familyHistory,
    familyRelations: lists.familyRelations ?? [],
    medicationAnswer: lists.medicationAnswer,
    medicationItems: lists.medications,
    allergyAnswer: lists.allergyAnswer,
    allergyItems: lists.allergies,
  };
}

/** The list text a web draft request carries (keys as the draft routes read them). */
export interface DraftListPayload {
  pmhx: string;
  pshx: string;
  famhx: string;
  currentMeds: string;
  allergies: string;
}

/**
 * Draft rows keep text (plan F11): one entry per line, and "No allergies" for the
 * no-known-allergies answer. An empty list is "", not null: on publish a present "" replaces
 * the draft's saved text, while a missing key or null would fall back to it.
 */
export function draftListPayload(lists: FormLists): DraftListPayload {
  const t = formListsToDraftText(lists);
  return {
    pmhx: t.pmhx ?? "",
    pshx: t.pshx ?? "",
    famhx: t.famhx ?? "",
    currentMeds: t.current_meds ?? "",
    allergies: t.allergies ?? "",
  };
}

/** A saved web draft (GET /api/patient/drafts/{id}) back into the form's lists. */
export function draftRowToFormLists(draft: {
  pmhx?: string | null;
  pshx?: string | null;
  famhx?: string | null;
  currentMeds?: string | null;
  allergies?: string | null;
}): FormLists {
  return draftTextToFormLists({
    pmhx: draft.pmhx,
    pshx: draft.pshx,
    famhx: draft.famhx,
    current_meds: draft.currentMeds,
    allergies: draft.allergies,
  });
}

/**
 * CSV cells stay text for the person filling the sheet; each cell is split on newline and
 * ";". "No allergies" / "None" in the allergies column is the no-known-allergies row; "None"
 * in the medicines and history columns means no rows. Same rules as the phone's CSV upload.
 */
export function csvRowListItems(row: CsvListCells): ListItemInput[] {
  return sharedCsvRowListItems(row);
}

/** Sends list items for a patient. Throws with the server's message on failure. */
export async function postListItems(patientId: string, items: ListItemInput[]): Promise<void> {
  if (items.length === 0) return;
  const res = await fetch(`/api/patient/${patientId}/list-items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = Array.isArray(body?.errors) ? body.errors.join("; ") : body?.error || body?.message;
    throw new Error(detail || `Saving the lists failed (${res.status})`);
  }
}
