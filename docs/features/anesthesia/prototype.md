# Anesthesia record: trying it

The anesthesia record in the phone app, on the server's synced tables, as a **Beta feature** an
admin switches on for the organization. The plan is [README.md](README.md); what the server
takes and refuses is in [contract.md](contract.md).

Every screen of the record carries one slim line: "Beta. Not yet reviewed by an
anesthesiologist." **Use made-up patients** until an anesthesiologist has looked it over: the
templates, the drug list, the controlled-drug marks and the recovery timer are still drafts, and
say so on screen.

## Switch it on

An admin does this once, for everyone in the organization.

1. On the phone: Admin Dashboard, **Beta Features**, switch **Anesthesia record** on. (The web
   admin dashboard has the same section.) The section shows who switched it last and when.
2. Under the switch, **Local anesthetic limits**: choose the table the limit check uses, or leave
   it off. Other staff see which table is in use and its source; only an admin changes it.
3. Open any patient chart. A bar under the name now offers **Start a case** and this patient's
   **Cases**.

With the feature off the chart shows nothing of the record and none of its queries run. Switching
it off hides it; nothing recorded is removed. The admin's own phone follows at once, without a
restart. Another phone asks the server when the app is started or brought back to the front, at
most once a minute; until then what it charts is kept and marked (see "What is real now").

Starting a case and charting need a Doctor account; the server refuses others.

## A 5-minute walk-through to give a practitioner

Say first: "This is a beta. Tell me what is wrong with it."

1. **Start a case.** Type the operation, choose how the case is staffed, pick the surgeon (and the
   anesthesia provider or the watcher), a technique and a template. Say for each monitor whether
   it is in use; one that isn't takes a short reason. Nothing is chosen for you.
2. **Now.** Tap **NEXT: Anesthesia start**, then **Round**: pulse, pressure and SpO2 on the number
   pad. Do a second round: the last values show in grey beside each field, never inside it.
3. **Dose.** Pick a drug from the template's buttons and type the dose. The form shows the running
   total. It says nothing about whether the dose is right.
4. **Summary.** The record top to bottom, the totals, **Controlled drugs** and **Missing**. Strike
   one entry with **Strike and chart the right one**: the wrong one stays, struck through, and the
   new one says it corrects it.
5. **Controlled drugs.** For a drug marked controlled, tap **Log drawn up or wasted**: type what
   was drawn up, later what was wasted and who saw it. "Given" is added up from the doses and is
   never typed twice. Drawn up more than given with no waste recorded shows under Missing.
6. **Hand over.** **Hand over** (top right) lists what is running: timers, the last round, open
   reminders, totals. Pick who takes over, or type the name of someone without an account.
7. **After.** Tap **NEXT: Anesthesia end**. The **After** tab appears: the handover summary to
   read out, rounds on a slower timer, and a short note with "Any complication?" Yes or No.
8. **Sign record**, at the foot of the Summary. After that nothing can be struck, and
   **Add a late note** is the only way to add.
9. For a surgeon: start a case as **Surgeon-led, with a watcher** and hand over the **Watcher**
   tab: one large Round button, the planned drugs with read-back, **Call for help**.

Things worth showing on a second pass:

- **No network.** Switch the phone to airplane mode and keep charting. Entries show "Waiting to
  sync" on the Summary and go up by themselves when the network is back.
- **Two people.** Open the same case on a second phone with another Doctor account. It is
  read-only there and says who is charting, with **Take over charting**. The record keeps who
  took over from whom, and when.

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

## What is real now

- The record is on the server: cases, the people on them, steps, doses, fluids, rounds, the
  checklist, the controlled-drug log. It syncs to other phones and survives a lost phone once
  sent.
- **Sign record** signs on the server. A signed record takes late entries only.
- **Who is charting.** One person on one device. The server records every take-over and handover.
- **The limit table** is the organization's choice, the same on every phone.
- **Nothing is lost when the server says no.** If the feature is switched off while a phone is
  charting, or an entry reaches a record that was signed meanwhile, the phone keeps the entry,
  marks it "Not on the server", says why in plain words on the Summary, and offers **Send again**
  (or **Send as a late entry** on a signed record).

## What is still pretend, or a draft

- **Templates and the drug list** are the built-in ones until the organization has its own, each
  marked "Draft, not yet checked by a clinician". A template sets the order of steps and which
  drugs appear as buttons. It charts nothing and holds no dose.
- **Controlled-drug marks** on the built-in list: ketamine, morphine and fentanyl. "Which drugs
  count differs by country. Your organization sets the marks."
- **The recovery round timer** is 15 minutes, a draft. It is a line of text; nothing sounds.
- **Call for help** writes the time on the record. It calls nobody.
- **The Before assessment** is not on the phone yet.
- The checklist's items are WHO's, laid out as three timed steps. That makes it an adaptation: no
  WHO logo, and the info sheet carries WHO's credit line.

## What it does not do, on purpose

- No preset or suggested dose anywhere. The dose field always starts empty.
- No conversion between milligrams and micrograms, in doses or in the controlled-drug log.
- No colour or wording that judges a dose. The one exception is the local anesthetic limit check
  (below), which is off until an admin chooses a table for it.
- No alarm or alert from a reading, and no sound. A value outside the usual range gets the same
  "Check this value" note the vitals form uses, and still saves.
- Nothing is deleted. A correction strikes the entry through and keeps it. The phone never sends
  a delete for these tables.

## The local anesthetic limit check

Off until an admin chooses a table (plan D22):

- **LoAD Calc (Geneva)**: levobupivacaine, lidocaine, ropivacaine.
  Source: https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/ (Table 3).
- **StatPearls table**: lidocaine, bupivacaine.
  Source: https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/
- **Our own table**: rows an admin types.

The numbers live in one file, `packages/shared/src/anesthesia/localAnestheticLimits.ts`, with the
source and the date read beside each table, and a test pins every one. The server stores which
table was chosen, never the published numbers.

For a drug in the chosen table, the dose form asks **with or without epinephrine**, lets the dose
be typed in mg or as a volume and a strength, and shows mg given, the limit for this weight and
the percent of the limit. A dose that would pass 100% asks once, and **Save anyway** saves it.
Nothing is ever refused. No weight on the chart: only the table's maximum in mg is checked. "A
check, not advice. The clinician decides."

Two things a practitioner should know about the published tables as used here:

- LoAD Calc itself works from a calculation weight (from ideal body weight, at most 70 kg) and
  lowers its limit by 20% or 30% for some conditions. This check applies LoAD Calc's mg per kg to
  the weight on the chart, so for a heavy patient it allows more than LoAD Calc would.
- StatPearls also gives bupivacaine a maximum of 400 mg in 24 hours. This check does not track it.

**Before any build leaves the team:** Apple's App Review Guideline 1.4.2 covers drug dosage
calculators (who may publish one, and with what approval). It applies to App Store and external
TestFlight builds.

## What was checked automatically

Run on 20 Dec 2026, on the branch `anesthesia-phone`.

- Type check (`pnpm --filter mobile check-types`): 0 errors, before and after.
- Tests (`pnpm --filter mobile test`): before, 801 of 805 passed in 89 suites; after, 899 of 903
  in 96 suites. The same 4 old suites fail before and after for reasons unrelated to this work
  (`App`, `AdminContext`, `adminApi`, `SharedComponents`).
- Among the new tests: the phone declares the server's twelve tables and an upload entry for each;
  no query of the record runs with the feature off; every entry carries patient, author, device
  and both times; a refusal is kept and never retried in a loop; nothing in the record's code
  deletes a synced row.
- On the iOS simulator, against a local server with made-up patients: one case in each staffing
  mode, with 10, 8 and 8 rounds, each signed. Read back from the server's database: 3 signed
  cases, 26 rounds, 10 doses (2 struck, each with its replacement), 37 events, 3 controlled-drug
  lines, 1 late note.
- With the server stopped, 3 entries were charted, showed "Waiting to sync", and arrived within
  10 seconds of the server coming back.
- With the feature switched off on the server, a new entry was refused once, stayed on the case
  marked "Not on the server" through an app restart, and went up with **Send again** after the
  feature was switched on.
- A second account took charting over through the server: the phone turned read-only within
  seconds, said who was charting, and took charting back with **Take over charting**.

## Only a person can judge

- [ ] Is the order of steps in each template right for how the case really runs?
- [ ] Is the drug list the right list, with the right usual unit and route for each?
- [ ] Which drugs should be marked controlled where you work?
- [ ] Is a round every 15 minutes right for recovery, or should it differ by technique?
- [ ] Can the number pad and the NEXT button be used with gloves, or through a sterile bag?
- [ ] Is the round fast enough to do every 5 minutes without looking away from the patient?
- [ ] Does the page read like the paper record to someone who fills one in every day?
- [ ] Is the watcher's screen simple enough for a nurse who has never seen the app?
- [ ] Is the handover screen what you would read out to the person taking over?
- [ ] Is the Missing list complete, and is anything on it noise?
- [ ] Which table of local anesthetic limits would the team use?
- [ ] A 30-minute case on a real phone in airplane mode, and a take-over between two real
      phones (the simulator pass used one phone and a script for the second person).
- [ ] The phone's screen locks during a case. How much does that hurt?

## Not built, and why

- **Keeping the screen awake.** No module already in the app can hold the screen on. It needs an
  app release.
- **The Before assessment on the phone, drips with rates, the second phone's live view, voice,
  camera, Bluetooth.** Later packages.
- **Tapping a cell of the page to add an entry at that time.** Entries are added from the Now tab.
- **The measurement of sync size** with 24 rounds per case across many phones: the simulator pass
  used one phone. Still open in the plan.
