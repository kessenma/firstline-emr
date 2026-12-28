# Phase 3: Theatre list facts, route and web row

Branch `feat/anes2-list-facts-web` off `origin/main`. Web/server lane. Read D13, D20, F9, F15,
F21, F26, F32.

**Starts:** after Phase 0 (it needs the facts module) and Phase 14 (the labels file). My cases'
second round is on `main`; nothing else is waited for.
**Pushes alone:** no. **Phone build:** no.
**Migration, sync rule:** none. **Access:** one read route that gives nothing the caller could not
already read case by case (Kyle confirmed this in Q69).

## What a person can do after it

On the web Theatre list and My cases, a running or recovering case shows one more line, for
example "0:42 since anesthesia start · Sara (Anesthesia lead) charting · 2 missing · ASA IV ·
airway: expected difficult · 14:05 · 118/72 · 76 · SpO2 98 · 6 min ago". A person who cannot open
that case's record sees the row as before.

## Files

- `apps/web/lib/anesthesia/listFacts.ts` (new): for a mission key and a day range, the cases that
  are running or in recovery, each with its facts from `packages/shared/src/anesthesia/facts.ts`.
  For each case it asks the record's own read rule; a case the caller may not read is left out of
  the answer. The last round is left out when the mission's setting says so (the setting arrives
  in Phase 5; until then it is on).
- The clock: the record's "Anesthesia start" step when it is charted. When it is not, the line
  says "started 0:42 ago" from the case's `startedAt`, which every list row already carries.
- `apps/web/app/api/anesthesia/list-facts/route.ts` (new) with its demo policy rule (read allowed,
  in the visitor's space).
- `apps/web/components/anesthesia-list/CaseFactsLine.tsx` (new, our folder). The charting
  person's lead label comes from the labels file.
- **The mount point.** The web row (`apps/web/components/my-cases/CaseRow.tsx`) has one slot
  today, `actions`, which is the row's menu. The boards' slots (`BoardSlots` in
  `apps/web/components/my-cases/WeekBoard.tsx`) are for a room, a day and the waiting list, not
  for a case. So this phase adds one optional prop to the row for a line under it, and passes it
  where the Theatre list and My cases build their rows
  (`apps/web/components/my-cases/TheatreListView.tsx`,
  `apps/web/components/my-cases/MyCasesView.tsx`). Name the prop and the two call sites to the My
  cases lead before the first commit, and add nothing else to that folder.
- One sentence under the list's title when any row shows the line: the Beta note.

## Rules to hold

- The age is always next to the values. No colour, icon, order or badge depends on a value.
- Nothing refreshes faster than the list already does; no sound, no notice.
- With the Beta feature off the route answers an empty list and the row is as before.

## Demo seed (moved here from Phase 11)

One running case on today's Amman list with a provider charting and rounds, in
`apps/web/lib/demo/anesthesiaSample.ts`, with a new `SEED_VERSION`. No dose is seeded on it.

- Its times are set from the moment the seed runs. The reset is nightly, so by afternoon the
  line reads many hours since the start and an old last round. That is true to what was
  charted, and it shows the age doing its job; the review note says so.
- The case belongs to a patient: each visitor's copy has its own, and a visitor who enters as a
  clinician can add a reading on the phone and see the line change.
- The specialties plan's Start here step "Open the case that is running and add a reading" gets
  its case from this seed.

## Tests

The route's rule for each kind of caller (admin, triage, a clinician on the case, a clinician who
cannot open the chart, signed out, a demo visitor in and out of their space). A test that the
answer for a case equals what `GET /api/anesthesia/cases/{caseId}` would let the same caller read.
A render test that a row without facts is unchanged in its markup.

## Looked at in a browser

The demo seed: day, week and month views; as the planner, as a clinician on the case, as a
clinician off it; light and dark; a last round many hours old.

## Review stop: what to look at on the demo

- Enter the demo as a clinician, in a private window → **Theatre list** → today.
- Look at: the line under the running case; the age beside the last round; the same row in the
  week view; **My cases**.
- Enter as triage without admin rights and look at the same row: the line is there (triage reads
  the record). The worker says in the note which seeded account does not see it.
- **3B** takes Kyle's notes. Phase 4 (the phone's twin) waits for it.

## Docs that travel with it

`apps/docs/content/docs/clinicians/my-cases.mdx` (agreed with the My cases thread),
`apps/docs/content/docs/clinicians/anesthesia/during.mdx` (one paragraph).

`CHANGELOG.md`, Added: `[staff] [web] The Theatre list shows anesthesia facts on running cases (beta).`

## Done when

The line shows for a caller who may read the record and not for one who may not, the Theatre
list's own tests pass unchanged, and the lead has the review note.
