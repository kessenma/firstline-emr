# Phase DR3: the sheet on the phone

Branch `feat/drugs-sheet-phone` off `origin/main`. Phone lane, its own local stack with a sync
service. Read D6, D11, D13 and the offline rows of the plan's edge cases.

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
- A change is sent part by part (on site, needed, the rest), each with the time it was typed
  and, for a number, the unit the person saw.
- When someone else's change to the same part was typed later, theirs is kept, and the row
  shows both values with who and when for a day. Two numbers are never added together.
- A number whose row got another unit meanwhile is not applied. The phone says so and keeps
  what was typed on screen, to type again.
- The "short by" line and the **Short** filter come from the shared function of DR2A; the
  phone works nothing out by itself.

## Tests

Jest: the list from synced rows; the editor's checks; a row changed offline twice sends once with
the last value; a refusal is shown and kept; a member who is not a keeper has no edit control; the clash line
for a number; the message for a unit that changed.

## Looked at on two simulators

The same number changed on both phones in airplane mode; the phone that typed last goes online
first, then the other: the number typed last is on both, the other is in the history, and no
phone shows a sum. Then "on site" on one phone and "needed" on the other, same row: both
arrive. A second row changed on one phone only arrives unchanged. A small phone with large text. Android on the emulator for the list and Back.

## Review

The lead sends Kyle screenshots and a short screen recording. The build goes to his phone with
its group, the third (Kyle, Q73; the work order's D29).

## Docs that travel with it

The phone part of `apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`;
`apps/docs/content/docs/developers/offline-sync.mdx`.

`CHANGELOG.md`, Added: `[staff] [phone] Drugs on this mission on the phone, offline too (beta).`

## Done when

The two-phone run above is in screenshots, and nothing in the anesthesia record's screens reads
the sheet (a test greps the record's folders for the sheet's table name).
