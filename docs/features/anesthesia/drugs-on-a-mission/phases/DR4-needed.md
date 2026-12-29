# Phase DR4: needed: names to tick, and a list to pack from

Branch `feat/drugs-needed` off `origin/main`. Web/server lane. Read D5 and F4.

**Starts:** after DR2B. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule, access:** none.

## What a person can do after it

- On the sheet, **Add names** offers three lists to tick from: the organization's drug list; the
  drug buttons of the templates the lead picks ("we expect these kinds of case here"); drugs the
  organization's earlier missions used (names and the number of missions, no amounts).
- **Print or save the list**: the needed rows with their numbers or notes, each with who typed
  it and when, and the "short by" line where a row has one. As a page and as a CSV file (a
  number and its unit in columns of their own), for whoever packs. The page adds nothing up.

## What it does not do

It ticks nothing by itself, proposes no quantity and fills in no number. Planned cases are not read: a planned case
names no template until it starts. If My cases later lets a planned case carry one, this phase's
second list can read it; that is a note for then, not built now.

## Files

- `apps/web/lib/anesthesia/drugNames.ts` (new): the three lists of names, each with where it came
  from. The third reads the "used" function of DR1 over missions that are completed.
- The picker and the print view in `apps/web/components/anesthesia-drugs/`.
- The CSV goes through the helpers under `packages/shared/src/csv/`, so a typed name can never be
  read as a formula by a spreadsheet.

## Tests

Each list against a seeded organization; a drug switched off is left out of the first list; the
CSV escapes a name that starts with "="; the print view has no patient and no case.

## Review stop: what to look at on the demo

- As a clinician, Drugs on this mission → **Add names** → tick two from each list → Save.
- **Print or save the list** → the page and the file.
- Notes are small here: they go into DR5B or DR6, whichever is next.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx` ("Needed").

`CHANGELOG.md`, Added: `[staff] [web] Drugs on this mission: pick needed drugs from lists, and
print the list (beta).`

## Done when

A lead builds a needed list from the three sources in the browser and prints it. Every number on
it was typed by a person; the one figure the app works out is "short by", and the page says how
old its two numbers are.
