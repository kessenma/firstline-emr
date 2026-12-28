# Phase 3: Theatre list facts, route and web row

Branch `feat/anes2-list-facts-web` off `origin/main`. Web/server worktree. Read D13, F9, F15, F21.

**Starts:** waits for My cases round 2: the web's new rows and boards, and `started_at` on the
case. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule:** none. **Access:** one read route that gives nothing the caller could not
already read case by case. Needs Kyle's answer to Q69.

## What a person can do after it

On the web Theatre list and My cases, a running or recovering case shows one more line, for
example "0:42 since start · Sara charting · 2 missing · ASA IV · airway: expected difficult ·
14:05 · 118/72 · 76 · SpO2 98 · 6 min ago". A person who cannot open that case's record sees the
row as before.

## Files

- `apps/web/lib/anesthesia/listFacts.ts` (new): for a mission key and a day range, the cases that
  are running or in recovery, each with its facts from `packages/shared/src/anesthesia/facts.ts`.
  For each case it asks the record's own read rule; a case the caller may not read is left out of
  the answer. The last round is left out when the mission's setting says so (the setting arrives in
  Phase 5; until then it is on).
- `apps/web/app/api/anesthesia/list-facts/route.ts` (new) with its demo policy rule (read allowed,
  in the visitor's space).
- `apps/web/components/anesthesia-list/CaseFactsLine.tsx` (new, our folder).
- The mount point in My cases' row: one optional slot. On the base this is
  `apps/web/components/my-cases/CaseRow.tsx`; round 2 rewrites it and adds boards. Read the row and
  the boards as they are on `main` that day, tell the My cases lead which slot, and add nothing else
  to their files.
- One sentence under the list's title when any row shows the line: the Beta note.

## Rules to hold

- The age is always next to the values. No colour, icon, order or badge depends on a value.
- Nothing refreshes faster than the list already does; no sound, no notice.
- With the Beta feature off the route answers an empty list and the row is as before.

## Tests

The route's rule for each kind of caller (admin, triage, a clinician on the case, a clinician who
cannot open the chart, signed out, a demo visitor in and out of their space). A test that the
answer for a case equals what `GET /api/anesthesia/cases/{caseId}` would let the same caller read.
A render test that a row without facts is unchanged, pixel for pixel in its markup.

## Looked at in a browser

The demo seed plus one running case made by hand: day, week and month views; as the planner, as a
clinician on the case, as a clinician off it; light and dark; a last round 40 minutes old.

## Docs that travel with it

`apps/docs/content/docs/clinicians/my-cases.mdx` (agreed with the My cases thread),
`apps/docs/content/docs/clinicians/anesthesia/during.mdx` (one paragraph).

`CHANGELOG.md`, Added: `[staff] [web] The Theatre list shows anesthesia facts on running cases (beta).`

## Done when

The line shows for a caller who may read the record and not for one who may not, and the Theatre
list's own tests pass unchanged.
