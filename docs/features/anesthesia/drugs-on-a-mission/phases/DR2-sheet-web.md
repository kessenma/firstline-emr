# Phase DR2: the sheet on the web

Branch `feat/drugs-sheet-web` off `origin/main`. Web/server lane. Read D1, D2, D7, D9, D11.

**Starts:** after the work order's Phases 5 (the tables) and 5B (the lead's right).
**Pushes alone:** no. **Phone build:** no. **Migration, sync rule:** none (both are in Phase 5).
**Access:** the sheet's routes follow one rule, written here and tested per caller.

## What a person can do after it

- The anesthesia lead (and admins) open **Drugs on this mission** from the Anesthesia settings
  page and from the Theatre list.
- Start the sheet from the organization's drug list, add a typed name, set on site, tick needed,
  write a short note for either and a note for the row. The number fields come in DR2A.
- Everyone on the mission reads it. Each value shows who wrote it and when.
- The lead chooses who keeps the sheet.

## Files

- `packages/shared/src/anesthesia/drugSheet.ts` (new, pure, with tests): the row's shape, its
  checks (lengths, the three on-site values), who may change a row given the mission's
  `sheet_keepers`, and the "who changed it last" line. The shape holds every column of the
  plan's Data model from the start, the number columns too, so DR2A changes no stored shape.
- `apps/web/lib/anesthesia/drugSheet.ts` (new): read, save a row, copy to a new mission. A save
  takes the parts of the row that changed (on site, needed, the rest), each with the time it
  was typed, and writes the row and one history line per part in one transaction. When someone
  else changed the same part meanwhile, the one typed last is kept and the other person is
  shown both (D11).
- `apps/web/app/api/anesthesia/drug-sheet/route.ts` (new): `GET` for the mission's members, its
  planners and leads, and admins; `PUT` for keepers. An outsider gets the same answer as for an
  unknown mission. Demo rule: allowed, in the visitor's space.
- `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx` grows from DR1's page: the table of
  the plan's Screens section, the filters, the row history, the keepers choice.
- Labels for the lead come from the work order's labels file.

## Tests

The rule per caller (lead, a lead of another mission, an anesthesia clinician with keepers set
each way, a surgeon on the mission, a planner, triage, an outsider, a demo visitor). Two saves on
one part of a row: the one typed last is kept, the other person is shown both, the history has
both. Two saves on different parts: both are kept. Copy keeps the needed part and sets on site
to not known.

## Demo seed

Six sheet rows on the Amman mission from the built-in list: names and strengths only, on site
yes, no and not known, two ticked needed, one short note in plain words. No number here; DR2A
adds counts of containers to two rows. Nothing that reads
as a dose. A new `SEED_VERSION`. The rows are mission-keyed: each visitor gets their own copy,
and the nightly reset puts the seed back.

## Review stop: what to look at on the demo

- Enter the demo as a clinician (the seeded doctor is marked anesthesia lead of Amman by the work
  order's Phase 6).
- Theatre list → **Anesthesia settings** → **Drugs on this mission**.
- Try: change one row, add a typed name, switch a filter, open a row's history, change who keeps
  the sheet.
- Then enter with admin rights and see the same page from the mission's row.
- Kyle is asked to look once, after DR2A, at both phases together. **DR2B** takes the notes for
  both. The phone phase waits for it.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`; one paragraph on the
lead's settings docs page (who keeps the sheet).

`CHANGELOG.md`, Added: `[staff] [web] Drugs on this mission: a sheet the anesthesia lead keeps
(on site, needed, notes) (beta).`

## Done when

A lead who is not an admin keeps a sheet in the browser, a member reads it and cannot change it,
and a lead of another mission gets nothing.
