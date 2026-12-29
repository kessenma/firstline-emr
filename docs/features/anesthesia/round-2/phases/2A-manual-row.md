# Phase 2A: the Emergency manual row on the open case (phone only)

Branch `feat/anes2-manual-row` off `origin/main`. Phone lane. Read D15 and F17 of
[the work order](../README.md).

**Starts:** being built since 28 Dec 2026. It needs nothing from Phase 0 and has no web twin (the web has no copy of the
manual), so it does not wait for a review stop.
**Pushes alone:** no. **Phone build:** yes, JS only. **Migration, sync rule, access:** none.

Kyle, Q64: "if it is at the top of a case that is fine, but I don't want it to be sticky. it
should be re enforced into memory if you're looking at cases over and over that it is there."

## What a person can do after it

Open the Emergency manual from the top of an open case. Scroll, and the row moves away with the
page.

## Files

- `EmergencyManualEntry` as the first child of the scrolling content in
  `apps/mobile/src/components/patient-chart/anesthesia/NowView.tsx`,
  `apps/mobile/src/components/patient-chart/anesthesia/WatcherView.tsx`,
  `apps/mobile/src/components/patient-chart/anesthesia/AfterView.tsx` and
  `apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx`. Not in
  `apps/mobile/src/components/patient-chart/anesthesia/PageView.tsx`.
- Take two screenshots per tab (top, scrolled) before writing a sentence about where the row
  sits: what scrolls is decided by the parent
  (`apps/mobile/src/screens/anesthesia/AnesthesiaCaseScreen.tsx`), and the Watcher and Summary
  tabs were not read for this plan.
- The header comment of
  `apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx` and the Screens
  paragraph of [the first plan](../../README.md) get one sentence each. The button in the
  chart's Info tab and in Start here stays.

## Tests

Jest: the row is the first child of each view's scroll content and absent with the Beta feature
off. The manual's own tests
(`apps/mobile/src/components/patient-chart/anesthesia/__tests__/emergencyManual.test.tsx`) pass
unchanged.

## Looked at on a simulator

A large and a small iPhone, light and dark: each of the four tabs at the top and scrolled; the
manual opened from the row and closed back onto the same tab; very large text. Android on the
emulator.

## Review

The lead sends Kyle the eight screenshots (four tabs, top and scrolled). No build is uploaded
for this alone.

## Docs that travel with it

`apps/docs/content/docs/clinicians/anesthesia/during.mdx` (keep its `#emergency-manual` anchor).

`CHANGELOG.md`, Added: `[staff] [phone] The Emergency manual opens from the top of an open
anesthesia case.`

## Done when

The screenshots show the row first on each tab and gone when scrolled.
