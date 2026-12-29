# Phase DR2A: numbers on the sheet

Branch `feat/drugs-sheet-numbers` off `origin/main`. Web/server lane. Read D2, D11, D13 and the
section "What the app does with a number" of [the plan](../README.md).

**Starts:** after DR2 is merged. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule:** none. The columns are in the work order's Phase 5.
**Access:** none new. The sheet's rule from DR2 holds.

Kyle, Q72: "Both: a number where the lead wants one, a note otherwise".

## What a person can do after it

- On any row, pick the row's count unit (a draft list: ampoules, vials, bottles, bags, tablets,
  tubes, boxes, or a typed word) and type a number for on site, for needed, or for both. Or write
  a note instead. Or both. Or neither.
- Read, beside every number, who typed it and when.
- On a row with both numbers where needed is more: read "short by 20 ampoules" with the age of
  both numbers.
- Switch on the filter **Short**.

## What it must not do

The whole list is in the plan. In short: no sum of any kind; no comparison between rows, so no
sorting by a number; "On site: no" is not zero; "used" is never taken off "on site"; no colour or
mark for an old number; no number the app filled in.

## Files

- `packages/shared/src/anesthesia/drugSheet.ts` (from DR2) grows, with tests:
  - the unit list, marked as a draft;
  - the number's check: whole, from 1 to 999999, only with a unit; an on-site number only with
    "yes"; a needed number ticks "needed";
  - `shortBy(row)`: the difference when both numbers are given and needed is more, else nothing.
    It is the only function in the feature that does arithmetic on the sheet's numbers, and a
    guard test says so: it reads the feature's folders and fails when another file subtracts,
    adds or sorts by `amount` or `needed_amount`;
  - the three parts of a row (on site, needed, the rest) and which columns belong to which.
- `apps/web/lib/anesthesia/drugSheet.ts` (from DR2): a save takes the parts that changed, each
  with the time it was typed, and writes one history line per part. Changing the unit clears
  both numbers in the same save.
- `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx`: the unit, the two number fields,
  the who-and-when line under each, the "short by" line, the filter.

## Tests

- The number's check, value by value (0, a decimal, a negative, a million, text).
- `shortBy`: both numbers and needed more; equal; on site more; one number missing; on site "no"
  with a needed number (nothing).
- A unit change clears both numbers and the history has them.
- The guard test above.
- A render test: a row's age is in the same markup for a number typed today and one typed a year
  ago (no class, no colour depends on it).

## Demo seed

Two of DR2's six rows get a count unit and numbers: one with needed more than on site, one with
both equal. A third keeps a note and no number, so the page shows both kinds side by side. The
numbers are counts of containers, never a dose. A new `SEED_VERSION`. Each visitor has their own
copy; the nightly reset puts the seed back, with ages counted from the reset.

## Review stop: what to look at on the demo

One stop for DR2 and DR2A together.

- Enter the demo as a clinician → Theatre list → **Anesthesia settings** → **Drugs on this
  mission**.
- Look at: a row with numbers and its "short by" line; a row with a note only; the ages.
- Try: type a number on a row with no unit; change a unit on a row with numbers; switch on
  **Short**; open a row's history.
- **DR2B** takes the notes for both phases. The phone phase waits for it.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`: the section "What the app
does with a number", in the plan's words.

`CHANGELOG.md`, Added: `[staff] [web] Drugs on this mission: a number or a note for what is on
site and what is needed, and which rows are short (beta).`

## Done when

A lead types numbers on one row and a note on another in the browser, the "short by" line and
the filter agree with a count done by hand, and the guard test finds arithmetic in one function
only.
