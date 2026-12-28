# Phase 2: read-only on the phone, and the Emergency manual row

Branch `feat/anes2-phone-read` off `origin/main`, after Phase 0 is merged. Phone worktree.
Read D6, D10, D11, D15 and F17.

**Starts:** after Phase 0. **Pushes alone:** no. **Phone build:** yes, JS only (no native change).
**Migration, sync rule, access:** none. It reads rows the phone already holds.

## What a person can do after it

- See the assessment's key facts in the open case's header.
- See "Given in theatre" in the chart's Medications, offline too, for charts the phone holds.
- Fill a procedure note from the case.
- Open the Emergency manual from the top of an open case; scroll and it moves away.

## Files

- `apps/mobile/src/components/patient-chart/anesthesia/KeyFactsLine.tsx` (new), drawn inside
  `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx`.
- `apps/mobile/src/components/patient-chart/medications/GivenInTheatre.tsx` (new), mounted at the
  foot of `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx`.
- `apps/mobile/src/components/patient-chart/notes/forms/ProcedureNoteForm.tsx`: the button.
- The Emergency manual: `EmergencyManualEntry` as the first child of the scrolling content in
  `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx`,
  `apps/mobile/src/components/patient-chart/anesthesia/WatcherView.tsx`,
  `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx` and
  `apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx`. Not in
  `apps/mobile/src/components/patient-chart/anesthesia/PageView.tsx`. Take two screenshots per tab
  (top, scrolled) before writing a sentence about where it sits: what scrolls is decided by the
  parent, and Watcher and Summary were not read for this plan.
- The header comment of
  `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx` and the Screens
  paragraph of [the first plan](../../README.md) get one sentence each: the row on the open case
  (Q64). The button in the chart's Info tab and in Start here stays.
- `apps/mobile/src/utils/anesthesia/rows.ts` moves onto `packages/shared/src/anesthesia/caseShape.ts`.

## Tests

Jest for the three components and for the manual row's place in each view (first child of the
scroll content, absent with the feature off). The existing manual tests
(`apps/mobile/src/components/patient-chart/anesthesia/__tests__/emergencyManual.test.tsx`) keep
passing.

## Looked at on a simulator

A large and a small iPhone, light and dark: each tab at the top and scrolled (the row is gone when
scrolled); the manual opened from the row and closed back onto the same tab; the header with a long
facts line and very large text; Medications with nothing answering (server stopped); a procedure
note filled offline. Android on the emulator for the row and the header.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/during.mdx` (keep the `#emergency-manual` anchor),
`apps/docs/content/docs/clinicians/mobile-app/index.mdx`,
`apps/docs/content/docs/clinicians/prescriptions.mdx`,
`apps/docs/content/docs/clinicians/notes.mdx`. Phone shots.

`CHANGELOG.md`, Added:

- `[staff] [phone] An open anesthesia case shows the assessment's key facts (beta).`
- `[staff] [phone] The chart's Medications lists what was given in theatre (beta).`
- `[staff] [phone] The Emergency manual opens from the top of an open anesthesia case.`

## Done when

The screenshots show the row at the top of each of the four tabs and gone when scrolled, the three
read-only parts work with the server stopped, and jest and types match the baseline.
