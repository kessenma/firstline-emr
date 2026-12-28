# Phase 8: the web record: drips, After, short cases, paper pages, print, export

Branch `feat/anes2-web-record` off `origin/main`, after Phase 5 (and after Phase 6 in the same
worktree). Web/server worktree. Read D7, D8, D9, D12, D19, F19.

**Starts:** after Phase 5. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule, access:** none.

## What a person can do after it

On the web chart, a case shows its drips (each rate with its time, the total and whether it was
typed or taken), where the patient went and who took over, its paper pages, and, for a short case,
the short layout. The printed page and the patient export carry the same.

## Files

- The view model first (F19): `packages/shared/src/anesthesia/webRecord.ts` (`caseView`,
  `entryLines`, `totalLines`) gains drips, the handoff and the kind. Screen, print and export read
  it; none works anything out for itself.
- `apps/web/components/patient-chart/anesthesia/InfusionLines.tsx` (new) and
  `apps/web/components/patient-chart/anesthesia/PaperPages.tsx` (new), mounted in
  `apps/web/components/patient-chart/anesthesia/CaseRecordView.tsx`. Paper pages open in the
  viewer that exists (`apps/web/components/ui/MediaViewer.tsx`) and can be added from the web
  through the upload that exists.
- The page grid (`apps/web/components/patient-chart/anesthesia/AnesthesiaPageGrid.tsx`): a drip is
  a row with a bar from start to stop and the rate written at each change. A short case prints as
  a list, not as the grid.
- `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx`: drips with their
  totals, the handoff line, "Paper pages: 2, kept in the chart", the short layout.
- `apps/web/lib/anesthesia/export.ts` (`serializeAnesthesia`): the new entries and the kind;
  anonymous leaves out the receiver's name.
- The Missing list for a short case (`packages/shared/src/anesthesia/missing.ts` takes the kind;
  the rules come from `packages/shared/src/anesthesia/shortCase.ts`).

## Tests

The view model over a made-up case with two drips, a struck stop and a handoff
(`apps/web/components/patient-chart/anesthesia/testing/madeUpCase.ts` grows); the layout tests of
the printed page (`apps/web/lib/anesthesia/pageLayout.test.ts`) with a drip row; the export with
and without names; a short case's Missing list against the draft table in the contract.

## Looked at in a browser

A case charted in Phase 7's simulator, opened on the web: screen, print preview, light and dark;
a long case that needs the second stretch of the page; a short case; a paper page opened and one
added to a signed case. Redo the totals on the print preview by hand.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/after.mdx` (the web record and the printed page),
`apps/docs/content/docs/clinicians/exporting.mdx` (one line).

`CHANGELOG.md`, Added: `[staff] [web] The anesthesia record on the chart and its printed page show
drips, where the patient went, and paper pages (beta).`

## Done when

What the phone charted in Phase 7 reads the same on the web, on paper and in the export, and a
record without any of the new entries prints exactly as before (the Phase 0 snapshot is equal for
the seeded cases).
