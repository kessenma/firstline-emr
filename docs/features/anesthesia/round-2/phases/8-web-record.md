# Phase 8: the web record: drips, After, short cases, paper pages, print, export

Branch `feat/anes2-web-record` off `origin/main`, after Phase 5B. Web/server lane. Read D7, D8,
D9, D12, D19, D24, D25, F19.

**Starts:** after Phase 5B. It does not wait for Phase 7: its rows are made through the routes
by a test script and by the seed. **Pushes alone:** no. **Phone build:** no.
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
- The handoff line names the receiver with a lead label when they hold one.

## Demo seed (moved here from Phase 11)

In `apps/web/lib/demo/anesthesiaSample.ts`, with a new `SEED_VERSION`:

- one handoff on the sample case (where the patient went, who took over);
- one signed short case, a line placed, with no dose;
- **a drip only if a rate can be cited.** The sample's rule is that every seeded dose comes from
  a source the research folder cites, and a rate is a dose. The phase looks for one in the source
  the sample already uses (MSF, Essential drugs), adds the quoted line to
  [../../research/01-clinical.md](../../research/01-clinical.md), and seeds that one drip. If it
  finds none, no drip is seeded and Kyle sees drips on screenshots from a local stack instead of
  on the demo. No rate is made up for a public server.
- All three belong to a patient: each visitor's copy has its own, and the reset writes the same
  rows again.

## Tests

The view model over a made-up case with two drips, a struck stop and a handoff
(`apps/web/components/patient-chart/anesthesia/testing/madeUpCase.ts` grows); the layout tests of
the printed page (`apps/web/lib/anesthesia/pageLayout.test.ts`) with a drip row; the export with
and without names; a short case's Missing list against the draft table in the contract.

## Looked at in a browser

A case made by the test script on a local stack: screen, print preview, light and dark; a long
case that needs the second stretch of the page; a short case; a paper page opened and one added
to a signed case. Redo the totals on the print preview by hand.

## Review stop: what to look at on the demo

- Enter the demo as a clinician, in a private window.
- The sample case's patient → **Anesthesia** → the signed case: the line "where the patient went
  and who took over"; **Print**.
- The same patient or the one the note names → the short case: the short layout and its print.
- The drip, if one could be seeded: its row on the page and its total. If not, the lead sends
  the screenshots.
- Paper pages cannot be tried on the demo (uploads are switched off there): screenshots.
- **8B** takes Kyle's notes. They also steer how the phone words the same things.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/after.mdx` (the web record and the printed page),
`apps/docs/content/docs/clinicians/exporting.mdx` (one line).

`CHANGELOG.md`, Added: `[staff] [web] The anesthesia record on the chart and its printed page show
drips, where the patient went, and paper pages (beta).`

## Done when

The script's case reads the same on the web, on paper and in the export, and a record without any
of the new entries prints exactly as before (the Phase 0 snapshot is equal for the cases the seed
had before this round).
