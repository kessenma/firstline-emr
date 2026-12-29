# Phase 7: drips and After the case on the phone

Branch `feat/anes2-phone-drips` off `origin/main`, after Phase 5B is merged and deployed. Phone
lane, its own local stack with a sync service. Read D7, D8, D19, D24, the Flows, the edge cases
under "The record" and "Offline and sync", and Phase 5's contract ("What the phone changes").

**Starts:** after Phase 5B. It runs beside Phase 8: charting a drip has no web twin to hone
first, because the record is charted on the phone and only read on the web.
**Pushes alone:** no. **Phone build:** yes, JS only. This is the build that must be out before
anyone charts a drip (work order, Risks).
**Migration, sync rule, access:** none (the schema names landed in Phase 5).

## What a person can do after it

- Start a drip, change its rate, stop it and type its total, offline.
- With the mission's setting on, see a worked-out figure beside the total field and take it with
  one tap.
- On the After tab, say where the patient went and who took over.
- Read both on the handover summary and on the hand-over screen's "what is running".

## Files

- `apps/mobile/src/components/patient-chart/anesthesia/InfusionPanel.tsx` (new): start, new rate,
  stop. The number pad sits in the form's footer, as in the dose form.
- `apps/mobile/src/components/patient-chart/anesthesia/HandoffPanel.tsx` (new), opened from
  `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx`. Its "who took over" list
  shows the mission's people with their lead labels; a typed name is always possible.
- The running drips block in `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx` and
  on the Watcher tab.
- `apps/mobile/src/utils/anesthesia/after.ts` (`handoverSummary`),
  `apps/mobile/src/utils/anesthesia/running.ts` (`runningNow`),
  `apps/mobile/src/utils/anesthesia/controlledDrugs.ts`, the Summary's lines and the Missing lines
  for the After part: each gains drips and the handoff.
- The local anesthetic check's block
  (`apps/mobile/src/components/patient-chart/anesthesia/LimitCheck.tsx`) gains the one line of
  D19. `packages/shared/src/anesthesia/localAnestheticLimits.ts` is not touched; a test compares
  its file hash before and after the branch.
- The recovery round timer reads the mission's minutes instead of the constant
  (`RECOVERY_ROUND_INTERVAL_MIN` stays the default).
- Rows and uploads: `apps/mobile/src/utils/anesthesia/rows.ts`,
  `apps/mobile/src/services/powersync/anesthesiaUpload.ts`,
  `apps/mobile/src/services/powersync/uploadRoutes.ts`.

## Rules to hold

- No rate, dose or total is offered before a person typed a rate. The figure appears only at Stop,
  only with the setting on, only for an amount per hour or per minute.
- Units are kept as typed. A total in another unit is kept as typed.
- The entry says `typed` or `taken`; the Summary shows which.
- Nothing sounds; a running drip is a line of text with its time.

## Tests

Jest: the pure figure (rates and times in, a number out; a rate per kg gives none); every edge case
row of "The record" that names Phase 7; the upload order (a drip's steps after its case); a refused
upload kept on the phone as for doses. Property test: the figure equals the sum of rate times
duration for random step lists, and is never produced for an unknown unit.

## Looked at on a simulator

A small and a large iPhone, light and dark, airplane mode on and off: a drip with two rate changes
and a stop with the setting off, then on; a hand-over with a drip running; "Anesthesia end" with a
drip running; the After tab's handoff, struck and replaced; a signed case with an addendum that
changes the destination. Android on the emulator for the two forms and Back.

## Review

There is no web screen of this to put on the demo. The lead sends Kyle screenshots and a short
screen recording of the simulator run above; his notes are a small follow-up on this branch or
the next phone phase. The build goes to his phone with its group, the second, and before anyone charts a drip (Kyle,
Q73; the work order's D29). What the web shows of a drip
is Phase 8's review stop.

## Docs that travel with it

New `apps/docs/content/docs/clinicians/anesthesia/drips.mdx`;
`apps/docs/content/docs/clinicians/anesthesia/during.mdx`,
`apps/docs/content/docs/clinicians/anesthesia/after.mdx`,
`apps/docs/content/docs/clinicians/anesthesia/limit-check.mdx`.

`CHANGELOG.md`, Added:

- `[staff] [phone] Drips: start, change the rate, stop, and type the total (beta).`
- `[staff] [phone] After a case: where the patient went and who took over (beta).`

## Done when

A case with a drip and a handoff is charted in airplane mode, syncs, and reads the same on a second
simulator; every figure in the screenshots was redone by hand in the report.
