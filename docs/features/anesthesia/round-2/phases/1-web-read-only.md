# Phase 1: read-only on the web

Branch `feat/anes2-web-read` off `origin/main`, after Phase 0 is merged. Web/server worktree.
Read D6, D10, D11 and the edge cases under "The record".

**Starts:** after Phase 0. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule:** none. **Access:** one new read route that follows the record's read rule.

## What a person can do after it

- Open a case on the web chart and read the assessment's key facts under the header; the printed
  page carries the same line.
- Tick "Airway expected to be difficult: yes / no" on the assessment form.
- Open the chart's Medications and read "Given in theatre".
- Open a procedure note draft and tap "Fill from the case".

## Files

- `apps/web/components/patient-chart/anesthesia/KeyFacts.tsx` (new), mounted in
  `apps/web/components/patient-chart/anesthesia/CaseRecordView.tsx` and
  `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx`.
- `packages/shared/src/anesthesia/webAssessment.ts`: one more entry in `AIRWAY_ITEMS`, with a key
  of its own. The form (`apps/web/components/patient-chart/anesthesia/AssessmentForm.tsx`) draws
  the list as it is. Old assessments have no answer for it and say nothing.
- `apps/web/app/api/anesthesia/given/route.ts` (new): `GET ?patientId=`, answered to whoever may
  read the patient's record today (the chart rule, `denyUnlessChartAccess`, with the record's own
  rule for non-clinician accounts). Its demo policy rule in `apps/web/lib/demo/policy.ts`: read
  allowed.
- `apps/web/components/patient-chart/Medications/GivenInTheatre.tsx` (new), mounted at the foot of
  `apps/web/components/patient-chart/Medications/MedicationsView.tsx`. Read-only, with the Beta
  badge (`apps/web/components/patient-chart/anesthesia/BetaBadge.tsx`). Empty: "Nothing charted in
  theatre."
- `apps/web/components/patient-chart/PatientNotes/forms/FillFromCase.tsx` (new), mounted in
  `apps/web/components/patient-chart/PatientNotes/forms/ProcedureNoteView.tsx`. It shows only when
  the patient has a case that has started.
- Everything draws only while the Beta feature is on.

## Tests

Unit tests beside each new component and for the route's rule (signed out, a triage account, a
clinician with and without the chart, the feature off, a demo visitor). A render test that a struck
dose is absent. A test that "Fill from the case" changes only empty Procedure Name and appends to
Notes once.

## Looked at in a browser

A local stack with the demo seed, light and dark, desktop and a narrow window: the case view with
and without an assessment; the print preview; Medications with the sample case; a procedure note
filled, edited and saved; the same as a triage account (reads, cannot chart).

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/before.mdx`,
`apps/docs/content/docs/clinicians/anesthesia/during.mdx`,
`apps/docs/content/docs/clinicians/prescriptions.mdx`,
`apps/docs/content/docs/clinicians/patient-chart.mdx`,
`apps/docs/content/docs/clinicians/notes.mdx`, and a new section on
`apps/docs/content/docs/about/sources-and-credits.mdx` with the five links of
[../../research/05-five-more-sources.md](../../research/05-five-more-sources.md). Shot blocks for
each; the docs checks.

`CHANGELOG.md`, under `[Unreleased]`, Added:

- `[staff] [web] An open anesthesia case shows the assessment's key facts (beta).`
- `[staff] [web] The chart's Medications lists what was given in theatre (beta).`
- `[staff] [web] A procedure note can be filled from the case.`

## Done when

The four things above work in a browser as a clinician, the triage account reads them, nothing
shows with the feature off, and the docs build.
