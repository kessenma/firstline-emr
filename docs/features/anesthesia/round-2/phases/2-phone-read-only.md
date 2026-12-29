# Phase 2: read-only on the phone (the twin of Phase 1)

Branch `feat/anes2-phone-read` off `origin/main`, after 1B. Phone lane.
Read D6, D10, D11 and Phase 1's file as it stands after honing.

**Starts:** after 1B: Kyle has seen the three things on the web and his notes are in. (The
Emergency manual row was part of this phase; it is now Phase 2A and does not wait.)
**Pushes alone:** no. **Phone build:** yes, JS only (no native change).
**Migration, sync rule, access:** none. It reads rows the phone already holds.

## What a person can do after it

- See the assessment's key facts in the open case's header.
- See "Given in theatre" in the chart's Medications, offline too, for charts the phone holds.
- Fill a procedure note from the case.

## Files

- `apps/mobile/src/components/patient-chart/anesthesia/KeyFactsLine.tsx` (new), drawn inside
  `apps/mobile/src/components/patient-chart/anesthesia/CaseHeader.tsx`.
- `apps/mobile/src/components/patient-chart/medications/GivenInTheatre.tsx` (new), mounted at the
  foot of `apps/mobile/src/components/patient-chart/medications/MedicationsView.tsx`.
- `apps/mobile/src/components/patient-chart/notes/forms/ProcedureNoteForm.tsx`: the button.
- The phone's reader moves onto the one helper, in three steps and in this order (Phase 0's
  build left them for here):
  1. `apps/mobile/src/utils/anesthesia/rows.ts` reads a case's staffing and monitors through
     `packages/shared/src/anesthesia/caseShape.ts`. Today it falls back to "provider" and builds
     the monitors by itself.
  2. The phone's folders join the roots of the guard test Phase 0 wrote
     (`apps/web/lib/anesthesia/caseShape.guard.test.ts`), each file that names the two fields
     with its count and what it does with them.
  3. Only then: `staffingLabel` in `packages/shared/src/anesthesia/catalog.ts` loses its branch
     for a mode that is null. Types must pass with it gone: a caller that still hands it null
     moves onto the helper first.
- The wording and the order of the facts follow the web as honed in 1B; both read
  `packages/shared/src/anesthesia/facts.ts`.

## Tests

Jest for the three components. The row reader gives the same case as before for every row of the
existing row tests (`apps/mobile/src/utils/__tests__/anesthesiaRows.test.ts`). The guard test
passes with the phone's folders in its roots, and types pass with the null branch gone.

## Looked at on a simulator

A large and a small iPhone, light and dark: the header with a long facts line and very large text;
Medications with nothing answering (server stopped); a procedure note filled offline. Android on
the emulator for the header.

## Review

Screenshots and a short recording to Kyle. The build goes to his phone with its group (Kyle,
Q73; the work order's D29).

## Docs that travel with it

`apps/docs/content/docs/clinicians/mobile-app/index.mdx`,
`apps/docs/content/docs/clinicians/prescriptions.mdx`,
`apps/docs/content/docs/clinicians/notes.mdx`. Phone shots.

`CHANGELOG.md`, Added:

- `[staff] [phone] An open anesthesia case shows the assessment's key facts (beta).`
- `[staff] [phone] The chart's Medications lists what was given in theatre (beta).`
- `[staff] [phone] A procedure note can be filled from the case.`

## Done when

The three read-only parts work with the server stopped, and jest and types match the baseline.
