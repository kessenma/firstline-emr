# Anesthesia record: the prototype (Phase 0)

A prototype inside the phone app, to put in front of anesthesia providers and surgeons before
anything real is built. The plan is [README.md](README.md).

**It is not for real patients.** Everything typed stays on the phone it was typed on. Nothing is
sent to the server, nothing reaches another phone, and nothing appears on the patient's chart.

## Turn it on

1. Open the app, go to the profile tab and open Settings (the gear).
2. Under **Prototypes**, turn on **Anesthesia record (prototype)**. It is off by default and is
   remembered per phone, not per account.
3. Open any patient chart. A bar under the name now offers **Start a case** and **Cases on this
   phone**.

With the switch off, the chart shows nothing of the prototype and none of its queries run.

## A 5-minute walk-through to give a practitioner

Use a demo patient. Say first: "This is a sketch. Tell me what is wrong with it."

1. **Start a case.** Type the operation, choose how the case is staffed, pick the surgeon (and the
   anesthesia provider or the watcher), a technique and a template. Say for each monitor whether
   it is in use; one that isn't takes a short reason. Nothing is chosen for you.
2. **Now.** Tap **NEXT: Anesthesia start**. The next pause of the checklist comes up as the next
   step; tick it. Tap **Round** and type pulse, pressure and SpO2 on the number pad. Do a second
   round: the last values show in grey beside each field, never inside it.
3. **Dose.** Tap **Dose**, pick a drug from the template's buttons, type the dose. The form shows
   the running total and, when the chart has a weight, the dose per kg. It says nothing about
   whether the dose is right.
4. **Earlier…** Chart one thing a few minutes late with **Earlier…**. On the record it reads
   "14:05, typed 14:31".
5. **Page.** Open the **Page** tab: the paper record's layout, time across in 5-minute columns.
6. **Summary.** Open **Summary**: the record top to bottom, the totals, and **Missing**. Strike
   one entry (it stays, struck through). Tap **Sign record**.
7. For a surgeon: start a second case as **Surgeon-led, with a watcher** and hand them the
   **Watcher** tab: one large Round button, the planned drugs, read-back, **Call for help**.

## Five questions to ask afterwards

Taken from [research/04](research/04-questions-for-an-anesthetist.md); the long sheet stays a
reference and is not something to send.

1. One large "next step" button, a round every 5 minutes on a number pad, and drug buttons set up
   by a template. What is wrong with that picture? (Q17)
2. How often do you really write down vitals: in a stable stretch, around induction, in an
   emergency? (Q5)
3. Which 10 to 15 drugs, and which vial strengths, cover most of your mission cases? (Q10)
4. Which reminders would help (antibiotic before incision, a round overdue, time since the spinal,
   tourniquet time), and which would you switch off? (Q19)
5. What would make you go back to paper? (Q21)

## What is pretend

- **Sign record** only marks the case signed on this phone and closes it to new entries.
- **Call for help** writes the time on the record. It calls nobody.
- The **staff directory** is the list of accounts already on the phone. There is no anesthesia
  role, provider type or theatre list yet (Phase 1).
- **Templates and the drug list** are constants in the code, each marked "Draft, not yet checked
  by a clinician", in the code and on screen. A template sets the order of steps and which drugs
  appear as buttons. It charts nothing and holds no dose.
- The record lives in local-only tables whose names start with `proto_`. Deleting the app removes
  it, and so does signing in to a different account or server (the phone then starts a fresh
  database). The real tables come in Phases 1 and 2.
- The checklist's items are WHO's, laid out as three timed steps. That makes it an adaptation: no
  WHO logo, and the info sheet carries WHO's credit line.

## What it does not do, on purpose

- No preset or suggested dose anywhere. The dose field always starts empty.
- No colour or wording that judges a dose, and no conversion between milligrams and micrograms.
- No alarm or alert from a reading, and no sound. A value outside the usual range gets the same
  "Check this value" note the vitals form uses, and still saves.
- Nothing is deleted. A correction strikes the entry through and keeps it.

## What was checked automatically

Run on 19 Dec 2026, on the branch `anesthesia-prototype`.

- Type check (`pnpm --filter mobile check-types`): 0 errors, before and after.
- Tests (`pnpm --filter mobile test`): before, 755 of 759 passed in 85 suites; after, 871 of 875
  in 90 suites. The same 4 old suites fail before and after for reasons unrelated to this work
  (`App`, `AdminContext`, `adminApi`, `SharedComponents`).
- 116 of those tests are the prototype's: 100 on the logic under `src/utils/anesthesia`
  (99% of its lines) and 16 that render the screens, including that the chart shows nothing and
  runs no query with the switch off, that no field starts with a value, and that the banner and
  chips are readable in light and dark.
- The guard test on upload routes still passes: the seven new tables are local-only, so they need
  no route and are never uploaded.
- On the iOS simulator, against the public demo: one pretend case in each staffing mode, with 10,
  9 and 8 rounds, signed. Light and dark, and once at the largest accessibility text size.

## Only a person can judge

- [ ] Is the order of steps in each template right for how the case really runs?
- [ ] Is the drug list the right list, with the right usual unit and route for each?
- [ ] Can the number pad and the NEXT button be used with gloves, or through a sterile bag?
- [ ] Is the round fast enough to do every 5 minutes without looking away from the patient?
- [ ] Does the page read like the paper record to someone who fills one in every day?
- [ ] Is the watcher's screen simple enough for a nurse who has never seen the app?
- [ ] Are the checklist's questions worded as the team says them, and is ticking them on a phone
      acceptable in theatre?
- [ ] Is the Missing list complete, and is anything on it noise?
- [ ] A 30-minute pretend case on a real phone in airplane mode (the simulator pass does not
      prove this).
- [ ] The phone's screen locks during a case. How much does that hurt? (See below.)

## Not built, and why

- **Keeping the screen awake.** No module already in the app can hold the screen on, and the
  prototype adds no native code. It needs an app release (Phase 2).
- **Tapping a cell of the page to add an entry at that time.** The plan's Screens section sketches
  it; this phase asked for the page as a view. Entries are added from the Now tab.
- **Handover between providers, the surgeon's live view, two devices.** Later phases.
- **The measurement for Phase 2** (sync size and Visits behaviour with 24 rounds per case): the
  prototype's rounds never sync, so it cannot measure that. Still open in the plan.

## Found along the way (not fixed)

- The shared `DialogTitle` and `DialogDescription` (`apps/mobile/src/components/ui/Dialog.tsx`)
  set `lineHeight` to a multiplier (1.25) where React Native wants points, so their text is
  squeezed into a line about one point high and overlaps. The prototype's two dialogs lay out
  their own text instead. `DeviceRegistration.tsx` is the only other user.
- Changing the phone's text size while a screen is open leaves the text already on screen clipped
  until the screen is opened again. Seen on the prototype's screens and on the demo banner; a
  screen opened after the change is fine.
- `generateUUID()` (`apps/mobile/src/utils/uuid.ts`) is built on `Math.random`. Fine for a
  prototype's local rows; worth a second look before synced case tables use it.
