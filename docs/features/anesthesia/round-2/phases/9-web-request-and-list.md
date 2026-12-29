# Phase 9: the request and the short case on the web: chart, queue, list

Branch `feat/anes2-web-request` off `origin/main`, after Phase 5B. Web/server lane. Read D9, D14,
D20, D26, "Is the request the lazy way out?" in the work order, and the edge cases under "The
list, the short case and the request".

**Starts:** after Phase 5B. My cases' queues are on `main` in a file of their own.
**Pushes alone:** no. **Phone build:** no. **Migration, sync rule, access:** none (who may take a
request went out in Phase 5B).

## What a person can do after it

- On a chart's Anesthesia section: **Ask for anesthesia**, with a reason and now or later. The
  asker then sees how many people were told, who took it and when, and can withdraw it.
- On the Theatre list, in **Needs anesthesia**: a second group "Asked for, no case yet". Each
  line: initials and record number, the reason, now or later with the day, who asked, how long
  ago, and **I'll take it** for those who may.
- The person who took it can **Give it back**. The anesthesia lead and admins can **Give it to**
  a named person on the mission.
- A "now" request nobody took after ten minutes shows "not taken" with its age, and the lead has
  been told a second time (Phase 5B sends that).
- See short cases on the list as running or done rows with their kind, and never with "Needs a
  surgeon".

## Files

- `apps/web/components/patient-chart/anesthesia/RequestCard.tsx` (new), mounted in
  `apps/web/components/patient-chart/anesthesia/AnesthesiaSectionView.tsx`.
- `apps/web/components/anesthesia-list/RequestsQueue.tsx` (new, our folder).
- **The mount point.** The gaps are drawn by `DayQueues` in
  `apps/web/components/my-cases/DayQueues.tsx`; its `slots` are the waiting list's. This phase
  adds one optional prop to it for a block under the anesthesia line, and passes it from
  `apps/web/components/my-cases/TheatreListView.tsx`. Name the prop and the call site to the My
  cases lead before the first commit, and add nothing else to that folder.
- A short case's row: the kind as a small label in the row's existing place for the operation.
- The reasons list and its "Draft, not yet checked by a clinician" line come from
  `packages/shared/src/anesthesia/requests.ts`. A lead who is named carries the label from the
  labels file ("Taken by Omar · Anesthesia lead").

## Rules to hold

- One open request per patient. A second ask opens the first.
- "Now" tells people once, and once more to the lead if nobody takes it. Nothing repeats after
  that, and quiet hours apply as for every case list notice.
- The queue shows no free text beyond the 80 characters of "other".
- With the mission's anesthesia given by local staff: no notice, and the group's wording says so.
- Until a request is taken, the queue line is all anyone sees who could not already open the
  chart. Kyle, Q71: "No: take it first, then read".

## The tag this replaces: tasks

Kyle chose the request over the "Anesthesia wanted" tag (Q68). This phase rewords what still
describes the tag, in the same merge:

- [x] `docs/features/specialties-and-demo-entry/README.md`, the section `"Anesthesia wanted" on a
      patient`: a first line saying it is replaced by the request, with a link to the work order.
      **Keep that heading's text exactly:** a test of the Start here steps
      (`apps/web/components/start-here/startHere.test.ts`) cuts the plan at it.
- [x] The same file, the rows A1 and A2 in its phase table and its waves table: "Not built.
      Carried by the anesthesia record's second round, Phases 9 and 10."
- [x] The same file, the Start here table, the demo row's step 'Find a patient marked "Anesthesia
      wanted" and write the assessment.' and the same words in
      `apps/web/components/start-here/startHere.ts`: both become a step that points at "Asked
      for, no case yet". They change together; the test compares them. The phone's copy of the
      steps too, if it has one by then.
- [x] `apps/docs/content/docs/about/roadmap.mdx`: the planned row 'Mark a patient as "Anesthesia
      wanted"…' becomes the request. (That page is otherwise Phase 11's; this one row is named
      here so the roadmap is true the day the request ships.)
- [ ] A note to the My cases lead: its README's Coordinating line about the tag can point here.
      (Written in the worker's report of 29 Dec 2026 for the anesthesia lead to pass on; not
      ticked until it is passed on.)
- [ ] A note to the specialties plan's lead before the first commit.
      (The same: in the report of 29 Dec 2026, after the commits, because the worker has no
      line to that lead. The rewording keeps the section's heading exactly.)

## Demo seed (moved here from Phase 11)

One open request, "later", with a reason from the draft list, on a seeded patient of the Amman
mission who has no case. A new `SEED_VERSION`. It belongs to a patient: each visitor's copy has
its own, a visitor can take it, and the reset puts it back.

## Tests

The card and the queue per caller and per state (open, told again, taken, given back, given to,
closed by a case, withdrawn); two takers; nobody to tell; the feature off (nothing shows). The
Theatre list's own tests and the Start here test pass.

## Looked at in a browser

As a surgeon asking, as the lead taking and giving, as triage reading; on a mission with visiting
providers and on one with local staff; a request that a short case closes (through the route by a
script until Phase 10).

## Review stop: what to look at on the demo

- Enter the demo as a clinician, in a private window → **Theatre list** → **Needs anesthesia** →
  "Asked for, no case yet" → the seeded request → **I'll take it** → the chart opens.
- On another seeded patient's chart → **Anesthesia** → **Ask for anesthesia** → a reason, "now".
  Read what the card says about who was told.
- **Give it back**, then (as the lead) **Give it to**.
- **9B** takes Kyle's notes. Phase 10 (the phone) waits for it.

## Docs that travel with it

New `apps/docs/content/docs/clinicians/anesthesia/asking-for-anesthesia.mdx`;
`apps/docs/content/docs/clinicians/my-cases.mdx` (the second group and short cases on the list,
agreed with the My cases thread).

`CHANGELOG.md`, Added: `[staff] [web] Ask for anesthesia from a chart, now or later; requests show
in Needs anesthesia (beta).`

## Done when

A request made on a chart shows in the queue, is taken by a second account that then opens the
chart, closes when a short case is made for the patient, and the six tasks above are ticked.

## Added on the night of 28 Dec 2026

The slim rows of the case lists already carry `kind` and `short_kind` (the work order's D33, with
Phase 5). Marking a short case on the list needs no new column and no sync change here.

## Built on 29 Dec 2026: what differs from the text above

- The step and the sentences name the queue by its own title, "Asked for, no case yet". The
  Theatre list draws the line "Needs anesthesia" only when a case lacks anesthesia, so the
  queue is a block of its own at the end of the gaps card, under that line when it is there.
- The mount point is one optional prop of `DayQueues`, `underAnesthesia`, passed from
  `TheatreListView.tsx`, in a commit of its own.
- The buttons come from the route: every answer about a request lists the moves its caller may
  make, worked out by the same pure rules the PATCH uses. A database test holds that the list
  and the PATCH never disagree.
- Short cases: their rows read the kind (held by a test). The docs pages say nothing of short
  cases yet, because nothing on the web or the phone makes one before Phase 10.
- On a server today only the mission's anesthesia lead or an admin, as clinicians, can take a
  request: no account can be given the Anesthesia specialty yet. The pages say so.
