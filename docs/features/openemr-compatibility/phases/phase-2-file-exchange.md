# Phase 2: patients both ways by file

Export a chart or all charts as FHIR. Import a FHIR file (what OpenEMR's bulk export produces)
with a preview, a report and an undo. List imported staff.

- Depends on: Phase 1 merged; Phase 0 fixtures (`apps/web/lib/fhir/__fixtures__/openemr-8.6.0/`).
- Read: README → F5, F10, F13–F15, D4, D6–D9, D11, D19, Flows, Edge cases (Identity, Data
  fidelity, Privacy, Import side effects); all of `fhir-mapping.md`;
  `apps/web/components/adminDashboard/CLAUDE.md`.
- Not in this phase: any network call to another server from the app (Phase 3), encounters,
  vitals, notes import (Phase 4), phone screens.

Honest limit to state in the docs: OpenEMR has no button that produces this file. Someone has to
run its bulk export through the API, which Phase 3 does for them. File import is still worth
having first: it is the engine Phase 3 reuses, it works for other FHIR systems, and it can be
tested without a network.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P2-0 | Contract: jobs, tables, mapper interfaces | lead | first | schema, migration, `apps/web/lib/fhir/jobs/types.ts` |
| P2-A | Mappers out and the export routes | server | after 0 | `apps/web/lib/fhir/mappers/**`, `lib/fhir/export/**`, `app/api/patient/[id]/export/fhir/**` |
| P2-B | Import engine | server | after 0 | `apps/web/lib/fhir/import/**` |
| P2-C | Job runner and admin API | server | after 0 | `apps/web/lib/fhir/jobs/**`, `app/api/admin/data-exchange/**` |
| P2-D | Admin screens and chart export option | web UI | after 0 | `components/adminDashboard/sections/data-exchange/**`, `components/patient-chart/export/**` |
| P2-E | End-to-end and size measurement | test infra | after A, B, C | `scripts/openemr-test/e2e/phase-2.ts` |
| P2-F | Docs | docs | after D | pages named in `docs-section.md` → Phase 2 |

A, B, C and D run in parallel.

### P2-0 · Contract (lead)

- [x] Schema: `fhir_jobs`, `imported_practitioners` (README → Data model). Migration, baseline.
  Decide and log: are these two and the Phase 0 tables in backups? Default: `external_identifiers`
  and `imported_practitioners` yes (losing them breaks re-import matching), `fhir_jobs` and
  `data_exchange_log` yes, without uploaded file contents.
- [x] `lib/fhir/jobs/types.ts`: job kinds, statuses, the step function signature
  (`(job, budgetMs) → { cursor, done, counts }`), the report shape (per resource type: new,
  matched, possible duplicate, skipped with reason, failed with reason).
- [x] Mapper interface: every mapper exports `toFhir(row, ctx)` and, where import applies,
  `fromFhir(resource, ctx)` returning a write intent, not a database call.
- [x] Admin section id in `packages/shared/src/admin/constants.ts` and the registry entry
  (F15). Check how the phone's admin screen treats an id it has no view for; write the answer in
  the log before D starts.
- [x] Update `support.ts` and the "What moves" table for anything Phase 0's checks changed.
- **Done when:** merged; types compile; the fixtures folder is in place.

### P2-A · Mappers out and export

- [x] Mappers per `fhir-mapping.md`: list items (five kinds), the patient-row Conditions and
  social-history Observations, notes → DocumentReference (call transcripts marked as such),
  care team → CareTeam, medicine-order lines and prescriptions from their JSON arrays.
- [x] `notes/renderText.ts` (pure): one note → plain text with headings, for every note type.
  Phase 3 uploads exactly this text, so test it with long, empty and non-Latin content.
- [x] "No known allergies" carries the HL7 code. Check whether SNOMED `716186003` is in SNOMED's
  free Global Patient Set; add it as a second coding only if it is, and log what you found.
- [x] `export/patientBundle.ts`: one patient → `collection` Bundle. Decide how the download says
  what it leaves out (media, Telegram, video, staff chat): a `meta.tag`, or a line in the export
  dialog. Keep it simple; record the choice.
- [x] `GET /api/patient/{id}/export/fhir`: same session and access check as the existing
  `GET /api/patient/{id}/export` route; writes a `data_exchange_log` row.
- [x] Export-all step function: NDJSON per resource type to object storage through
  `storageService`, then a signed link that lasts 1 hour.
- [x] Tests: fixture patient with every kind → snapshot; nothing Telegram-related in any output;
  drafts excluded; `entered_in_error` rows carry that status, not left out.
- [x] Run `scripts/fhir-validate/validate.sh` on a Bundle from the seeded scratch DB. Zero errors.
- **Done when:** the demo patient's Bundle validates; export-all of the seeded DB produces one
  file per resource type whose line counts match the database.

### P2-B · Import engine

- [x] `import/parse.ts`: Bundle, NDJSON, or a zip of NDJSON files, streamed (a big export must
  not sit in memory). Limits on file size, file count and unzipped size; reject anything that
  isn't JSON lines. Add a zip library only if none is already in the lockfile; say which.
- [x] `import/plan.ts` (pure): resources + current database facts → a list of write intents and
  the preview report. Matching rules from README → Flows. Patients first; a resource whose
  patient wasn't imported is skipped with that reason.
- [x] `import/apply.ts`: executes intents in batches inside transactions through
  `lib/clinical/listItems.ts` and a small patient-insert helper that **does not** call the
  notification service (F10). Writes `external_identifiers` with the job id. Idempotent per
  resource: a crash mid-batch and a re-run give the same result.
- [x] `import/undo.ts`: removes rows the job created that haven't been edited since
  (`updated_at` unchanged); reports what it kept and why.
- [x] Practitioners → `imported_practitioners` with a record count; names copied to
  `recorded_by_name` on rows they authored (D9).
- [x] Where imported patients land: the admin picks a mission for the run, or none; status and
  priority keep today's defaults (Kyle). Keep it behind one function.
- [x] Tests against the Phase 0 fixture: first run creates N patients and M items; second run
  creates nothing; a locally edited item is kept; undo leaves the database as before the run
  except for edited rows; a 1-patient Bundle with unknown code systems keeps the codes.
- [x] What OpenEMR files really carry (V8, V16, V18): ICD-10 arrives as
  `http://hl7.org/fhir/sid/icd-10-cm`, `http://hl7.org/fhir/sid/icd-10` or the OID
  `urn:oid:2.16.840.1.113883.6.90` / bare `2.16.840.1.113883.6.90`; store all three as
  ICD-10-CM. 8.6.0 problems carry `code.text` only, so most arrive uncoded: that is expected,
  not a warning per row. Documents Firstline sent earlier come back as DocumentReference with
  category "Medical Record" and the file name in `content[0].attachment.title`: match them to
  the note by `external_identifiers` (or the file name pattern) and skip, never import a copy.
  Test with both fixture folders (`openemr-8.6.0/`, `openemr-7.0.x/`).
- **Done when:** all of the above pass with `bun test` on a scratch DB.

### P2-C · Job runner and admin API

- [x] `jobs/runner.ts`: claim a job (`FOR UPDATE SKIP LOCKED`), run one step within a time
  budget, save cursor and counts. Two browsers stepping the same job must not double-apply.
- [x] Routes under `app/api/admin/data-exchange/` (admin only, the same check other admin routes
  use): create job (upload or export-all), get job, step job, confirm import, undo import, list
  jobs, list imported practitioners. Every action writes `data_exchange_log`.
- [x] Upload goes to object storage; the object is deleted when the job finishes, is undone, or
  after 7 days (delete on next list call; no scheduler needed).
- [x] One summary notification to admins when an import finishes (through
  `notificationService`, per the root `CLAUDE.md`).
- **Done when:** a job driven only by repeated step calls completes; killing the dev server
  mid-job and stepping again finishes it with correct counts.

### P2-D · Admin screens and chart export option

- [x] **Data exchange** section (View + ViewModel): Export all (start, progress, download);
  Import (choose file → preview table → confirm → report → Undo); past runs; People from
  OpenEMR (read-only list, no invite button).
- [x] (Built; the paused state was read from code, not seen in a run.) The page keeps stepping the job while open and shows "paused, reopen to continue" state
  honestly when it isn't.
- [x] Chart export dialog: a FHIR option next to the PDF modes with the same patient-data
  warning.
- [x] Wording short and plain. No "sync", no "integration platform". Secrets never shown.
- [x] Browser pass, both themes.
- **Done when:** an admin can export all, import the Phase 0 fixture, read the report and undo
  it, using only the screen.

### P2-E · End-to-end and size measurement

- [x] `phase-2.ts`: seeded scratch DB → export one chart and all charts → validate → import the
  OpenEMR fixture → assert counts → re-import → assert nothing new → undo → assert clean.
- [x] Round trip out: post the exported resources of two demo patients into the test OpenEMR
  with a throwaway script (resource by resource, using the Phase 0 client), read them back, and
  list what OpenEMR kept, changed or refused. This previews Phase 3; put the findings in
  `fhir-mapping.md`.
- [x] Measure for the import warning: generate 1,000 and 5,000 made-up patients with lists, import them, and
  record import time, database growth and the size of the PowerSync `reference_data` download
  for the patient rows. Put the numbers, with the date and machine, in `testing.md` and propose
  the warning threshold.
- **Done when:** the script passes twice; the numbers are written down.

### P2-F · Docs

- [x] Pages listed in `docs-section.md` → Phase 2, with `<Shot>` placeholders.
- **Done when:** docs build passes; internal links checked in `out/`.

## Phase check (lead)

- [x] `phase-1.ts` and `phase-2.ts` both pass.
- [x] Import of the fixture sends no per-patient notification (count rows in `notifications`
  before and after).
- [x] No route outside `app/api/admin/data-exchange/` and the chart export route can start an
  export or import.
- [x] The branch runs on the test install; export, import, report and undo repeated there in the
  browser.
- [x] Status rows flipped in the docs overview page (`docs-section.md`).

## Done when

- A clinician downloads a chart as FHIR; an admin exports all charts.
- OpenEMR's exported patients import with their problems, allergies, medicines and surgeries; a
  second run adds nothing; undo works.
- Imported staff are listed and nobody was added as a user.
