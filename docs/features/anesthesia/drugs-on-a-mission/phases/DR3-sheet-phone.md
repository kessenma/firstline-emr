# Phase DR3: the sheet on the phone

Branch `feat/drugs-sheet-phone` off `origin/main`. Phone lane, its own local stack with a sync
service. Read D6, D11 and the offline rows of the plan's edge cases.

**Starts:** after DR2B (the web sheet has been looked at and honed).
**Pushes alone:** no. **Phone build:** yes, JS only. **Migration, sync rule:** none.

## What a person can do after it

- Anyone on the mission opens **Drugs** from the Theatre list on the phone and reads the sheet,
  with no connection too.
- A keeper changes a row on the phone, offline too. It is sent when there is a connection.

## Files

- `apps/mobile/src/screens/anesthesia/MissionDrugsScreen.tsx` (new) and
  `apps/mobile/src/components/anesthesia-drugs/` (new, our folder): the list, the filters, the
  row editor. The row's rules come from `packages/shared/src/anesthesia/drugSheet.ts`.
- The way in: one row on the phone's Theatre list screen, as a child the list already takes
  (named to the My cases lead first), and a link from the lead's settings screen.
- Upload: each changed row is one request to the sheet's route
  (`apps/mobile/src/services/powersync/uploadRoutes.ts`). A refused row stays on the phone with
  the server's reason, as doses do.
- When the server kept someone else's later change, the row shows who changed it last.

## Tests

Jest: the list from synced rows; the editor's checks; a row changed offline twice sends once with
the last value; a refusal is shown and kept; a member who is not a keeper has no edit control.

## Looked at on two simulators

One row changed on both phones in airplane mode, then both go online: the later arrival is on
both, and the other phone says who changed it. A second row changed on one phone only arrives
unchanged. A small phone with large text. Android on the emulator for the list and Back.

## Review

The lead sends Kyle screenshots and a short screen recording, then a build when he asks for one
(the work order's Q73 decides which comes first).

## Docs that travel with it

The phone part of `apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`;
`apps/docs/content/docs/developers/offline-sync.mdx`.

`CHANGELOG.md`, Added: `[staff] [phone] Drugs on this mission on the phone, offline too (beta).`

## Done when

The two-phone run above is in screenshots, and nothing in the anesthesia record's screens reads
the sheet (a test greps the record's folders for the sheet's table name).
