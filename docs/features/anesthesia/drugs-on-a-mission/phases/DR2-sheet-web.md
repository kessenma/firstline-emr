# Phase DR2: the sheet on the web

Branch `feat/drugs-sheet-web` off `origin/main`. Web/server lane. Read D1, D2, D7, D9, D11.

**Starts:** after the work order's Phases 5 (the tables) and 5B (the lead's right).
**Pushes alone:** no. **Phone build:** no. **Migration, sync rule:** none (both are in Phase 5).
**Access:** the sheet's routes follow one rule, written here and tested per caller.

## What a person can do after it

- The anesthesia lead (and admins) open **Drugs on this mission** from the Anesthesia settings
  page and from the Theatre list.
- Start the sheet from the organization's drug list, add a typed name, set on site, tick needed,
  write an amount note and a note.
- Everyone on the mission reads it. Each value shows who wrote it and when.
- The lead chooses who keeps the sheet.

## Files

- `packages/shared/src/anesthesia/drugSheet.ts` (new, pure, with tests): the row's shape, its
  checks (lengths, the three on-site values), who may change a row given the mission's
  `sheet_keepers`, and the "who changed it last" line.
- `apps/web/lib/anesthesia/drugSheet.ts` (new): read, save a row (writes the row and one history
  line in one transaction; refuses a save based on a row that changed since it was read), copy
  to a new mission.
- `apps/web/app/api/anesthesia/drug-sheet/route.ts` (new): `GET` for the mission's members, its
  planners and leads, and admins; `PUT` for keepers. An outsider gets the same answer as for an
  unknown mission. Demo rule: allowed, in the visitor's space.
- `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx` grows from DR1's page: the table of
  the plan's Screens section, the filters, the row history, the keepers choice.
- Labels for the lead come from the work order's labels file.

## Tests

The rule per caller (lead, a lead of another mission, an anesthesia clinician with keepers set
each way, a surgeon on the mission, a planner, triage, an outsider, a demo visitor). Two saves on
one row: the second is told who changed it. History has both. Copy sets on site to not known.

## Demo seed

Six sheet rows on the Amman mission from the built-in list: names and strengths only, on site
yes, no and not known, two ticked needed, one amount note in plain words. No number that reads
as a dose. A new `SEED_VERSION`. The rows are mission-keyed: each visitor gets their own copy,
and the nightly reset puts the seed back.

## Review stop: what to look at on the demo

- Enter the demo as a clinician (the seeded doctor is marked anesthesia lead of Amman by the work
  order's Phase 6).
- Theatre list → **Anesthesia settings** → **Drugs on this mission**.
- Try: change one row, add a typed name, switch a filter, open a row's history, change who keeps
  the sheet.
- Then enter with admin rights and see the same page from the mission's row.
- **DR2B** takes the notes. The phone phase waits for it.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`; one paragraph on the
lead's settings docs page (who keeps the sheet).

`CHANGELOG.md`, Added: `[staff] [web] Drugs on this mission: a sheet the anesthesia lead keeps
(on site, needed, notes) (beta).`

## Done when

A lead who is not an admin keeps a sheet in the browser, a member reads it and cannot change it,
and a lead of another mission gets nothing.
