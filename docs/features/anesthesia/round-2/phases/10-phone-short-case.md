# Phase 10: short case, request and paper photo on the phone

Branch `feat/anes2-phone-short` off `origin/main`, after Phase 7 is merged and after 9B. Phone
lane with its own local stack. Read D9, D12, D14, D15, D26 and the contract.

**Starts:** after Phase 7 (it uses the drip panel) and after 9B (the request has been looked at
on the web and honed). **Pushes alone:** no. **Phone build:** yes, JS only.
**Migration, sync rule, access:** none.

## What a person can do after it

- Start a short case from a chart: pick the kind, type where, and chart on one screen.
- Ask for anesthesia from a chart, and take a request from the Theatre list (with a connection).
- Take a photo of a paper record and attach it to a case, offline too.

## Files

- `apps/mobile/src/screens/anesthesia/ShortCaseScreen.tsx` (new): the frame of the record's
  screens (`AnesthesiaScreen`, the Beta line), the Emergency manual row first, then kind and place,
  doses (the dose form that exists), drips (Phase 7's panel), an optional round, a note, the short
  Missing list, **Finish** and **Sign record**. No template picker, no monitors question, no
  checklist. Reached from **Short case** beside **Start a case** in
  `apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx` and listed in
  `apps/mobile/src/screens/anesthesia/AnesthesiaCasesScreen.tsx` with its kind.
- The limit check on the short case's doses, with one sentence that it counts this case only.
- `apps/mobile/src/components/patient-chart/anesthesia/AnesthesiaRequestSheet.tsx` (new): reason,
  now or later, and afterwards who was told and who took it. Without a connection the button
  says so and sends nothing.
- The request group on the phone's Theatre list: our component under
  `apps/mobile/src/components/anesthesia-list/`, mounted from
  `apps/mobile/src/screens/my-cases/TheatreListScreen.tsx` (one line, named to the My cases lead).
  Its words and its order follow the web as honed in 9B.
- `apps/mobile/src/components/patient-chart/anesthesia/PaperPagePanel.tsx` (new): **Add a photo of
  the paper record** on the Summary of any case. It uses the camera flow, the offline queue
  (`useQueuedPatientPhotos`) and the viewer (`apps/mobile/src/components/ui/FullScreenMediaViewer.tsx`)
  that exist.
- The kinds list and its draft line come from `packages/shared/src/anesthesia/shortCase.ts`.

## Rules to hold

- A short case charts nothing by itself: no step is entered at creation beyond the start time the
  person confirms.
- A case's kind cannot be changed. The patient's status is not touched.
- A paper page is a picture. Nothing is read out of it.

## Tests

Jest: the screen's view model for each kind; the short Missing list; a block that passes the limit
asks "Save anyway?" as on a full case; the request sheet offline; a queued photo that names its
case. The existing screens' tests pass unchanged.

## Looked at on a simulator

A small and a large iPhone, light and dark: a nerve block charted in airplane mode and synced;
the manual row at the top and gone when scrolled; a short case shown on the Theatre list of a
second simulator; a request made, taken on the second simulator, closed by the short case; a photo
taken offline that appears on the web record after sync. Android on the emulator for the screen
and Back.

## Review

The short case's screen has no web twin. Screenshots and a short recording of the run above go
to Kyle. The build goes to his phone with its group, the third (Kyle, Q73; the work order's D29).

## Docs that travel with it

New `apps/docs/content/docs/clinicians/anesthesia/short-cases.mdx`;
`apps/docs/content/docs/clinicians/anesthesia/limit-check.mdx`,
`apps/docs/content/docs/clinicians/mobile-app/index.mdx`.

`CHANGELOG.md`, Added:

- `[staff] [phone] A short anesthesia record for work outside an operation (beta).`
- `[staff] [phone] Ask for anesthesia from a chart; take a request from the Theatre list (beta).`
- `[staff] [phone] A photo of a paper anesthesia record can be attached to a case (beta).`

## Done when

The simulator pass above is shown in screenshots, and a full case started after this phase behaves
exactly as before it.

## Added on the night of 28 Dec 2026

The phone's list rows already hold `kind` and `short_kind` (the work order's D33, with Phase 5):
a phone that has only a case's list row can mark it as a short case.
