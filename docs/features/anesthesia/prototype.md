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

## The local anesthetic limit check

Kyle chose to build this into the prototype (plan board, Q18). It is off until someone opens
**Local anesthetic limits** (Settings, under the prototype's switch, or the button on **Cases on
this phone**) and chooses a table:

- **LoAD Calc (Geneva)**: levobupivacaine, lidocaine, ropivacaine.
  Source: https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/ (Table 3).
- **StatPearls table**: lidocaine, bupivacaine.
  Source: https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/
- **Our own table**: rows the team types.

The screen shows each table's numbers next to its source and says "Published limits differ. A
clinician picks the table." The two published tables do differ (lidocaine without epinephrine:
3 mg per kg in one, 4.5 in the other). The numbers live in one file,
`packages/shared/src/anesthesia/localAnestheticLimits.ts`, with the source and the date read
beside each table, and a test pins every one.

What it does, for a drug in the chosen table:

- The dose form asks **with or without epinephrine**, and lets the dose be typed in mg or as a
  **volume and a strength**, showing the working: "20 mL × 0.5% (5 mg/mL) = 100 mg". This is the
  only conversion the app makes. It still never converts mg and micrograms.
- It adds up the mg of that drug charted in the case and shows, on the dose form, the Now tab, the
  Watcher tab and the Summary: mg given, mg per kg, the limit for this weight (the lower of mg per
  kg × the chart's weight and the table's maximum), and the percent of the limit.
- A dose that would pass 100% asks once: "This takes lidocaine to 108% of the limit in your table.
  Save anyway?" **Save anyway** saves it. Nothing is ever refused.
- Two local anesthetics in one case: each one's percent, and "Together: N% (percentages added)".
  Basis: StatPearls, Local Anesthetic Toxicity, https://www.ncbi.nlm.nih.gov/books/NBK499964/ :
  "Systemic toxicity is additive when local anesthetics are combined."
- No weight on the chart: "No weight: only the table's maximum in mg is checked".
- A drug that is not in the table: no check and no message.

What it does not do, and says so on its info sheet: it uses the weight on the chart as recorded;
it does not adjust for age, pregnancy, or heart, liver or kidney disease; it counts only doses
charted in this case (no 24-hour totals); it counts only doses in mg. "A check, not advice. The
clinician decides."

Two things a practitioner should know about the published tables as used here:

- LoAD Calc itself works from a calculation weight (from ideal body weight, at most 70 kg) and
  lowers its limit by 20% or 30% for some conditions. This check applies LoAD Calc's mg per kg to
  the weight on the chart, so for a heavy patient it allows more than LoAD Calc would.
- StatPearls also gives bupivacaine a maximum of 400 mg in 24 hours. This check does not track it.

**Before any build leaves the team:** Apple's App Review Guideline 1.4.2 covers drug dosage
calculators (who may publish one, and with what approval). It applies to App Store and external
TestFlight builds. The plan's Phase 6 was holding this feature back for that reason; this
prototype check does not change what a store build may contain.

**Ask the practitioner:** which table would you use, or would you bring your own? Is counting
heavy (spinal) bupivacaine as bupivacaine right? Is "percentages added" how you think about two
local anesthetics?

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
- No conversion between milligrams and micrograms.
- No colour or wording that judges a dose. The one exception is the local anesthetic limit check
  above, which is off until a clinician chooses a table for it.
- No alarm or alert from a reading, and no sound. A value outside the usual range gets the same
  "Check this value" note the vitals form uses, and still saves.
- Nothing is deleted. A correction strikes the entry through and keeps it.

## What was checked automatically

Run on 19 Dec 2026, on the branch `anesthesia-prototype`.

- Type check (`pnpm --filter mobile check-types`): 0 errors, before and after.
- Tests (`pnpm --filter mobile test`): before, 755 of 759 passed in 85 suites; after, 924 of 928
  in 91 suites. The same 4 old suites fail before and after for reasons unrelated to this work
  (`App`, `AdminContext`, `adminApi`, `SharedComponents`).
- 169 of those tests are the prototype's: 141 on the logic that was then under `src/utils/anesthesia` (most of it now lives in
  `packages/shared/src/anesthesia`, with its tests)
  (99% of its lines) and 28 that render the screens, including that the chart shows nothing and
  runs no query with the switch off, that no field starts with a value, and that the banner,
  chips and the over-limit text are readable in light and dark.
- 41 of the 141 are on the limit check: every number of both published tables, the limit for a
  weight, with and without epinephrine, no weight, two drugs, the volume-and-strength working,
  and the question asked past 100%.
- The guard test on upload routes still passes: the seven new tables are local-only, so they need
  no route and are never uploaded.
- On the iOS simulator, against the public demo: one pretend case in each staffing mode, with 9,
  10 and 8 rounds. Light and dark, and once at a large accessibility text size.
- The limit check on the simulator: one local-only case where lidocaine passed the limit (the
  question came up, "Save anyway" saved it, the Now tab showed 103%), and one with lidocaine and
  bupivacaine ("Together: 84%").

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
- [ ] Which table of local anesthetic limits would the team use? Are the numbers shown the ones
      they expect from that source?
- [ ] Is the over-limit question worded so that it informs without nagging?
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
