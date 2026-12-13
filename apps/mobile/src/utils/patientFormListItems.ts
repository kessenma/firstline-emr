// apps/mobile/src/utils/patientFormListItems.ts
// The create-patient form's lists as draft text and as list items. The helpers live in
// @firstline/shared/clinical (formLists.ts, tested there) so the phone and the web form make
// the same rows; this file keeps the phone's import path.
//
// Drafts stay text in the phone's local-only patient_drafts table, one entry per line, and
// "No allergies" for the no-known-allergies answer. Publishing converts that text with the
// shared helpers, so a draft and a form filled in one go give the same rows.

export {
  CSV_LIST_COLUMNS,
  CSV_OPTIONAL_LIST_COLUMNS,
  ENTRY_MAX_LENGTH,
  MAX_ENTRIES,
  allergyItemsFromText,
  csvListCells,
  csvRowListItems,
  csvRowPreview,
  draftTextToFormLists,
  draftTextToListItems,
  emptyFormLists,
  formListItems,
  formListsDateError,
  formListsToDraftText,
  hasListContent,
  listItemsError,
  uniqueEntries,
  type AllergyAnswer,
  type CsvListCells,
  type DraftListText,
  type FormLists,
  type MedicationAnswer,
} from '@firstline/shared/clinical';
