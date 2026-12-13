# Phase 1: clinical lists on the server and web

History, allergies and medicines become list rows. The web chart, intake form and create-patient
forms use them. Old phone builds keep working (D5). Patients get a record number. ICD-10
search works on a new install.

- Depends on: Phase 0 merged.
- Read: README → F1, F2, F6, F9, F11, F12, D2, D3, D5, Data model, Edge cases (Data fidelity,
  Phone app); `apps/web/components/patient-chart/CLAUDE.md`;
  `apps/mobile/src/services/powersync/CLAUDE.md` (to understand what the old app sends).
- Not in this phase: any `apps/mobile` code, sync rules, FHIR mapping of the new rows (Phase 2),
  RxNorm or LOINC, dropping the old columns.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P1-0 | Contract: types, table, migration | lead | first | schema, migration, `packages/shared/src/clinical/` |
| P1-A | API and the old-field bridge | server | after 0 | `apps/web/app/api/patient/**` (list routes, bridge), `apps/web/lib/clinical/` |
| P1-B | Web chart | web UI | after 0 | `apps/web/components/patient-chart/**`, `components/messages/PatientDetailSheet.tsx`, `components/notifications/UnassignedSpecialtyPatientModal.tsx` |
| P1-C | Intake and create-patient forms | web UI | after 0 | `apps/web/components/telegram-patient/**`, `components/create-patient/**`, `components/form/PMHxSelection.tsx`, `PSHxSelection.tsx`, `app/api/telegram-intake-form/**` |
| P1-D | Backup, restore, seed | server | after A | `apps/web/lib/backup/restoreService.ts`, `backupGenerator.ts`, `apps/web/scripts/seed-demo.ts` |
| P1-E | Docs and legal check | docs | after B, C | pages named in `docs-section.md` → Phase 1 |
| P1-G | Code search with ICD-10-CM | server | after 0 | `apps/web/lib/codes/**`, `apps/web/app/api/icd10/**`, `apps/web/scripts/load-codes.ts`, `apps/web/lib/medical-codes-helpers.ts` |
| P1-F | Old phone build against the new server | check only | last | nothing (reports) |

A, B, C and G run in parallel. B and C call routes A is still building: they code against the
contract below and switch from a stub when A merges.

### P1-0 · Contract (lead)

- [x] `packages/shared/src/clinical/`: `types.ts` (`ListItem`, `ListItemKind`, `ListItemStatus`,
  `ListItemSource`, per-kind field rules as a discriminated union), `constants.ts` (kinds, the
  reserved "no known allergies" code, which old column each kind maps to), `legacy.ts`, `index.ts`.
  Add the `./clinical` entry to `packages/shared/package.json` → `exports`.
- [x] `legacy.ts`, pure and unit-tested:
  - `splitLegacyText(text)` → items. Separators: newline and `;` only. Trim, drop empties, drop
    exact duplicates. (P0-A, 2026-12-13: no writer joins items. The Telegram intake form trims and
    stores what was typed; web create-patient, both CSV uploads, the phone form and drafts pass
    the string through. Commas are not split: they occur inside one item, such as a dose.)
    The exact string `No allergies` (case-insensitive; also `None` in the allergies column) is
    written as a sentinel by the web form, the intake form, the phone form, the CSV template and
    the seed: it becomes the "no known allergies" row, not an allergy called "No allergies".
  - `summarize(items, column)` → text, one active item per line, in creation order. `prev_meds`
    takes inactive medicines; `current_meds` takes active ones.
  - `newLinesIn(text, items)` → lines of `text` that match no item (compare trimmed, case-folded).
- [x] `apps/web/db/schema/patientListItems.ts`: table per README → Data model. Indexes on
  (`patient_id`, `kind`) and `updated_at`. `patients.mrn` with a sequence; it is stored as a
  number and shown padded to six digits (`000123`).
- [x] `code_concepts` (`system`, `code`, `display`, unique on system + code, a text-search
  index on `display`) in `medicalCodes.ts`. The migration copies `icd10_codes` rows into it with
  system `http://hl7.org/fhir/sid/icd-10-cm` and drops `icd10_codes`. `cpt_codes` is untouched.
  Server-only: not in the sync rules. Gender values aligned
  with what the clients send (F6): decide the final set here and write it in the log.
- [x] One migration that also: turns each non-empty old column into rows through the same split
  rule (`source = legacy_text`), then rewrites the old column with `summarize` so both agree;
  fills `mrn` in creation order. Test it on a scratch DB seeded from `main`'s seed before and
  after; row counts in the log.
- [x] Baseline; `TABLE_COLUMN_MAPS` entry for `patient_list_items` and `mrn`. `code_concepts` is
  reference data that ships with the app: leave it out of backups and say so in the log.
- [x] Route shapes (below) pinned in `packages/shared/src/clinical/api.ts` as types plus small
  validators (`validateCreateListItems`, `validateUpdateListItem`), not zod: shared has no zod,
  and web (zod 4) and the phone (zod 3) differ.
- **Done when:** types, tests and migration are merged to `openemr`; a scratch DB built from the
  baseline has the table; a scratch DB migrated from `main` has rows that match the old text.

Route contract:

| Route | Does | Notes |
|---|---|---|
| `GET /api/patient/{id}/list-items?kind=` | All items for the patient, `entered_in_error` included only with `&all=1` | Same access check as `GET /api/patient/{id}` |
| `POST /api/patient/{id}/list-items` | Create one or many (`items: []`); accepts a client-made `id` | Returns the rows |
| `PATCH /api/patient/{id}/list-items/{itemId}` | Edit fields or status | |
| `DELETE /api/patient/{id}/list-items/{itemId}` | Sets `entered_in_error`; no hard delete | |

Every write refreshes the matching old column on the patient row in the same transaction.

### P1-A · API and the old-field bridge

- [x] `apps/web/lib/clinical/listItems.ts`: the one place that reads and writes list rows and
  refreshes the summary columns. Routes and the import service (Phase 2) both call it.
- [x] The four routes above.
- [x] Bridge in `POST /api/patient`, `PATCH /api/patient` and `PATCH /api/patient/{id}`: when a
  request carries one of the six old fields, call `newLinesIn` and create rows
  (`source = legacy_app`); never remove rows; never write the request's text to the column
  directly (D5). Grep for other writers of these columns and list any you find.
- [x] `app/api/patient/drafts/publish/route.ts`: draft text becomes rows on publish (F11).
- [x] Reads that return the old fields (`patient/route.ts`, `[id]/route.ts`,
  `archived/route.ts`, `unassigned-specialty/route.ts`) keep returning them: they are now the
  summaries. No response shape changes in this phase.
- [x] Unit tests for the bridge: stale text from an offline phone, reordered lines, a line that
  differs only by case or spacing, empty text, the same line twice.
- [x] `scripts/openemr-test/e2e/phase-1.ts` against a scratch DB and a running dev server:
  create, edit, remove an item and read the summary; old-style `PATCH` adds a row; old-style
  `PATCH` with a line missing leaves the row and the summary intact; publish a draft.
- **Done when:** the e2e script passes twice in a row; web types at baseline.

### P1-B · Web chart

- [x] New chart sections (View + ViewModel, the pattern in the chart's `CLAUDE.md`): Problems,
  Surgeries, Family history, Allergies, Medicines. Add, edit, mark inactive, remove with
  confirmation. Optional ICD-10 search on problems, reusing
  `PatientNotes/search/icd10-search.tsx`. "From old record" label for `legacy_text` and
  `legacy_app` rows. "No known allergies" as a one-tap entry.
- [x] Remove the six fields from `patient-info/` (form, view model, zod schema). The record
  number shows in the chart header.
- [x] `export/ExportPatientChartView.tsx` and `AdvancedExportOptions.tsx` print from the rows.
- [x] `PatientDetailSheet.tsx`, `UnassignedSpecialtyPatientModal.tsx`, `PatientViewModel.tsx`:
  read rows, or the summary where a one-line view is all that's shown. Say which, per file.
- [x] Notes: an "add to problem list" action beside a picked ICD-10 code (D6).
- [x] Browser pass in light and dark themes with the demo data; note this app's quirks (use
  `flex gap-*`, not `space-y-*`; a space between `{expr}` and text needs `{" "}`).
- **Done when:** a clinician can do everything above on a seeded scratch stack, and the PDF shows
  the lists.

### P1-C · Intake and create-patient forms

- [x] Telegram intake form: `AllergiesField` and `CurrentMedicationsField` become "add another"
  lists; the submit route writes rows with `source = patient`.
- [x] New strings go into `patient-form-translations.ts` for every language it has. Mark machine
  translations in `testing.md` for a person to check; don't invent medical wording.
- [x] `CreatePatientForm.tsx`, `PMHxSelection.tsx`, `PSHxSelection.tsx`: submit list items.
- [x] `BulkPatientUploadCSV.tsx`: the CSV columns stay text for the person filling the sheet;
  each cell is split with `splitLegacyText`. Update the template's help text.
- **Done when:** an intake submission and a web-created patient both show list rows in the chart;
  a CSV row with two medicines in one cell creates two rows.

### P1-D · Backup, restore, seed

- [x] Backup includes `patient_list_items`. Restore of a backup made before this phase runs the
  same text → rows conversion (F12). Test with a backup taken from a scratch DB on `main`.
- [x] `seed-demo.ts`: seed rows instead of text, including one "no known allergies", one coded
  problem, one inactive medicine. Old columns are filled by the service, not by hand.
- **Done when:** old-backup restore and new-backup restore both give the same list rows.

### P1-E · Docs and legal check

- [x] Pages listed in `docs-section.md` → Phase 1.
- [x] `packages/shared/src/legal-content/templates/patient.ts` names "medicines, allergies" as
  data collected. Nothing changes in what is collected; confirm that and write one line in
  `questions.md` only if something does. Don't edit the template.
- **Done when:** docs build passes; shot list updated.

### P1-G · Code search with ICD-10-CM

- [x] `lib/codes/search.ts`: search `code_concepts` by system, matching code prefix or words in
  the display. `GET /api/icd10/search` keeps its request and response shape (the web note forms
  call it; the phone's note form holds codes but no caller of this route was found, so check
  how it gets them) and reads from the new table. `medical-codes-helpers.ts` keeps its CPT
  functions; its ICD-10 functions move or go.
- [x] `scripts/load-codes.ts icd10cm <file>`: loads the US government's yearly ICD-10-CM
  "code descriptions" file (the one OpenEMR loads, O12). Re-running updates displays and adds
  new codes; it never deletes a code a record uses.
- [x] Ship the list so a new install has it without a download: a compressed copy in the repo
  loaded on first start or by the installer, whichever fits how the starter stack seeds data.
  First confirm the file's terms (US government work; write the source URL, edition year and
  what you found in the log). If it can't be bundled, the admin gets a one-click "load" that
  fetches it, and that is a new outbound call to document.
- [x] `seed-demo.ts` stops inserting its own ICD rows if the list is present.
- [x] Tests: search by code prefix, by two words out of order, a code with a dot and without
  (`E11.9`, `E119`), 70,000+ rows searched in well under a second on a scratch DB.
- **Done when:** on a fresh scratch stack, typing "diab" in the problem search and in a note's
  ICD-10 search both return ICD-10-CM codes without anyone loading a list.

### P1-F · Old phone build against the new server (check only)

No code. Use the phone app from `main`, on the iOS simulator and on the Pixel, pointed at the
Phase 1 stack (local first, then the test install).

- [x] History shows as text (the summaries). Adding a line on the phone creates a row on web.
  Deleting a line on the phone: it comes back after sync, and nothing is lost on web.
- [x] Creating a patient on the phone with allergies and medicines creates rows.
- [x] A patient whose gender is one of the newly allowed values displays without a crash.
- [x] The record number doesn't break anything it isn't shown in.
- [x] ICD-10 codes on a note written on web are kept when the note is edited on the phone (the
  old app doesn't display codes).
- Report results into `testing.md`. If a build can't be made tonight, list these as human checks
  and say what blocked it.

## Phase check (lead)

- [x] Fresh scratch DB from baseline + seed: lists show on the web chart.
- [x] Scratch DB migrated from `main` with seed data: same lists, no lost text. Compare every
  patient's old text with the summary after migration; they must match line for line.
- [x] `phase-1.ts` passes twice. All checks at baseline or better.
- [x] The branch runs on the test install: lists show on a seeded patient, and the web and phone
  passes above were repeated there.
- [x] Edge-case rows for Phase 1 in the README are each covered by a test or a `testing.md` line.

## Done when

- The six old fields are gone from every web screen and form, and nothing on web writes them
  directly.
- An old phone build can still read history and add to it.
- Each patient has a record number shown on the web chart.
- ICD-10 search returns codes on a new install.
