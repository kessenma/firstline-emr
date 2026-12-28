# Phase 9: the request and the short case on the web: chart, queue, list

Branch `feat/anes2-web-request` off `origin/main`, after Phase 5. Web/server worktree. Read D9,
D14, the edge cases under "The list, the short case and the request".

**Starts:** after Phase 5; waits for My cases round 2: its queue files on the Theatre list.
**Pushes alone:** no. **Phone build:** no. **Migration, sync rule, access:** none.

## What a person can do after it

- On a chart's Anesthesia section: **Ask for anesthesia**, with a reason and now or later; see the
  open request, who took it, and take it back.
- On the Theatre list, in **Needs anesthesia**: a second group "Asked for, no case yet", with
  **I'll take it**.
- See short cases on the list as running or done rows with their kind, and never with "Needs a
  surgeon".

## Files

- `apps/web/components/patient-chart/anesthesia/RequestCard.tsx` (new), mounted in
  `apps/web/components/patient-chart/anesthesia/AnesthesiaSectionView.tsx`.
- `apps/web/components/anesthesia-list/RequestsQueue.tsx` (new, our folder), mounted through one
  slot in My cases' queue on the Theatre list (on the base the queues are inside
  `apps/web/components/my-cases/TheatreListView.tsx`; round 2 moves them into a file of their own,
  DayQueues.tsx on its web branch on 28 Dec 2026).
  Read it as it is on `main` that day and name the slot to the My cases lead.
- A short case's row: the kind as a small label in the row's existing place for the operation; the
  list's own code decides nothing new about it beyond `gapsOf` (changed in Phase 5).
- The reasons list and its "Draft, not yet checked by a clinician" line come from
  `packages/shared/src/anesthesia/requests.ts`.

## Rules to hold

- One open request per patient. A second ask opens the first.
- "Now" tells people once. Nothing repeats, and quiet hours apply as for every case list notice.
- The queue shows initials and record number, the reason, now or later with the day, who asked and
  when. No free text beyond the 80 characters of "other".
- With the mission's anesthesia given by local staff: no notice, and the group's wording says so.

## Tests

The card and the queue per caller and per state (open, taken, given back, closed by a case,
withdrawn); two takers; nobody to tell; the feature off (nothing shows). The Theatre list's own
tests pass unchanged.

## Looked at in a browser

As a surgeon asking, as the lead taking, as triage reading; on a mission with visiting providers
and on one with local staff; a request that a short case closes (made on the phone in Phase 10, or
through the route by a script until then).

## Docs that travel with it

New `apps/docs/content/docs/clinicians/anesthesia/asking-for-anesthesia.mdx`;
`apps/docs/content/docs/clinicians/my-cases.mdx` (the second group and short cases on the list,
agreed with the My cases thread).

`CHANGELOG.md`, Added: `[staff] [web] Ask for anesthesia from a chart, now or later; requests show
in Needs anesthesia (beta).`

## Done when

A request made on a chart shows in the queue, is taken by a second account that then opens the
chart, and closes when a short case is made for the patient.
