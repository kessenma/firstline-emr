# Phase 8: one chart change record for staff and patients

Branch `pp-p8-change-record` off `patient-portal` after Phase 1 is merged. Runs beside Phases 2
and 4 (first wave's late starter). Web only. No patient-facing code.

Read: README → D13, F15, F16, F29, Edge cases "Chart and edits"; `contract.md` → Tables
(`chart_changes`), Staff side; `apps/web/lib/clinical/listItems.ts`,
`apps/web/app/api/patient/[id]/route.ts` (PATCH), `apps/web/app/api/patient/[id]/list-items/[itemId]/route.ts`,
`apps/web/components/patient-chart/CLAUDE.md`, `apps/web/components/patient-chart/PatientNotes/NoteContributors.tsx`
(how the chart shows note history today).

Default used until R2-Q2 is answered: the record covers staff and patient edits alike.

## Owns

- New: `apps/web/lib/patient/chartChanges.ts` (`recordChartChange(tx, change)`, `diffFields`,
  `listChartChanges`), `apps/web/lib/patient/patientDetails.ts` (`applyPatientDetails(tx,
  patientId, changes, actor)` — the patient-detail write both staff and portal use), tests
  `apps/web/lib/patient/chartChanges.test.ts`, `apps/web/lib/patient/chartChanges.db.test.ts`
  (variable `CHART_CHANGES_TEST_DATABASE_URL`), route
  `apps/web/app/api/patient/[id]/chart-changes/route.ts`, component
  `apps/web/components/patient-chart/ChartHistory.tsx`.
- Edits: `apps/web/lib/clinical/listItems.ts` (`createListItems`, `updateListItem`,
  `removeListItem`, `applyLegacyText` take an `actor` and write one change row each in their
  transaction), `apps/web/app/api/patient/[id]/route.ts` (PATCH moves its field writes into
  `applyPatientDetails`, same answers), callers of the list helpers (pass the actor: staff with
  `via` web or phone by the request's auth kind; imports `system`/`import`), the chart's details
  block and clinical lists views (History link, "From patient" mark).

Needs from lead: the history route in `apps/web/lib/patient/chartAccessRoutes.test.ts`.

## Checklist

- [x] Record "before" answers first (the skill's "Answers as on the base with the feature off"
  recipe): for a seeded DB, a script makes the same set of staff requests (patient PATCH of
  several fields, list item create/edit/remove, legacy text from an old client) and saves status
  and body. After the change the answers must be the same (times masked), and the only new rows
  in the database are `chart_changes` rows.
- [x] Every write path to `patient_list_items` and to the patient detail fields goes through the
  helpers. Grep proof: list every `update(patients)` and `insert/update(patientListItems)` call in
  `apps/web/app` and `apps/web/lib` before and after, each either moved into a helper or listed
  with a reason (status changes, care team, dashboard rows and other non-detail fields stay where
  they are; say which fields count as "details": README F29).
- [x] Change rows hold only changed fields, before and after; no row for a request that changes
  nothing.
- [x] Phone writes (PowerSync uploads hit the same routes) are recorded with via `phone`.
- [x] History in the web chart: per list item and for the details block, newest first: when, who
  (staff name and role, or "the patient"), what changed. A "From patient" chip when the newest
  change was the patient's.
- [x] Demo: the seed writes no change rows; visitor edits make rows that the reset wipes.

## Docs (same package; rules: `docs.md`)

- [x] `apps/docs/content/docs/clinicians/patient-chart.mdx`: the History link (what it lists: who, when, before and
  after, for staff and patient changes alike, web and phone). New shot slot with the next free
  `chart-` number (web).

## Done when

- The before/after answers are equal; a DB test shows one change row per real change for every
  helper and none for no-op requests; the UPDATE trigger refuses an update.
- Browser: edit an allergy and the phone number as a seeded doctor, open History: both changes
  with before/after and the doctor's name.

## Checks

Web types, web tests, the DB suite, guards, commitlint; browser look of History (light, dark).
