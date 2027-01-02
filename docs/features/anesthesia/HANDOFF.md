# Anesthesia: handoff, 2 Jan 2027

The thread that built the anesthesia record closed on 2 Jan 2027. This page says what is on
`main`, what is parked, what is on a branch, and what nobody has seen yet. It is for whoever
picks the work up next.

**Not clinical advice.** Everything here was built from research by people who are not
clinicians. No anesthesiologist has reviewed any of it. The apps and the docs mark it
"In review" until one has.

The plans stay where they are: [the first plan](README.md), [round 2](round-2/README.md) and
[Drugs on a mission](drugs-on-a-mission/README.md). Where a plan file still says "Beta" or
"anesthesia lead", it means "In review" and "head of anesthesia" (Kyle, Q81 and Q82).

## On `main` and deployed

| What | Where to read about it |
| --- | --- |
| The record on web and phone: assessment, page, doses, drips, rounds, notes, recovery, handover, signing, the limit check, the emergency manual | [README.md](README.md), [round-2/README.md](round-2/README.md) |
| Asking for anesthesia, the two clearance marks, the Theatre list's facts | round 2, phases 3, 4, 9, 10 |
| A mission's Anesthesia settings page, web and phone; head of anesthesia and head of surgery | round 2, phases 6, 13, 14, 15 |
| A photo of a paper record; the short case on the phone | round 2, phase 10 |
| The mission of a case started from a chart | round 2 tracking, "The mission of a case started from a chart" |
| Drugs on a mission, parts 1 to 6: used and asked for; the sheet on web and phone with "short by"; names to tick; a list to print or save; the page for local staff; the mission filter in the admin's Medical Orders | [drugs-on-a-mission/README.md](drugs-on-a-mission/README.md) |
| The staff guide, with pictures of today's screens | `apps/docs/content/docs/clinicians/anesthesia/` |

Every row of the two plans' tracking tables that says "Built on" a branch is on `main`.

TestFlight: 1.0.155 (156) holds the record up to the short case. 1.0.156 (157), cut by the voice
notes work, also holds the four fixes of 2 Jan and the drugs sheet on the phone. Both are with
internal testers only.

## Parked on purpose

**The switch of the stored account word from "Doctor" to "Clinician"** is draft pull request 167
(`feat/cutover`). Its text says what it changes, what was rehearsed, what was not, and the order
for the day. In short:

- It forces every installed phone to update first, and everyone signs in again.
- It waits for the languages branches. After they land, its migration is generated again and
  its rehearsal is run again: who can see which chart must be equal before and after, account by
  account.
- Its database test groups and the sync rig are not converted and were not run.
- Nobody has read its 132 changed files line by line. That read belongs to the day.

Not built at all, and not forcing a phone update: the screens for a care provider's kind, on web
and phone, the prescriber's words on orders and prescriptions, and their docs (K2 to K5 of
[the clinician roles plan](../clinician-roles/README.md)).

## The page for local staff

**Drugs part 5** went to `main` last and alone, on 2 Jan 2027, after the owner's yes. A keeper of
the sheet makes a short-lived link with a code; someone at the clinic reports which drugs are on
site without an account. It is the one page of this work outside sign-in that takes input. Its
server side was read line by line before it went; its screen code was not. Part 5B (notes on a
report) is not built.

## Not started

- **Round 2, phase 12**, the voice experiment. It waits for Kyle's word.
- **The sync rules' rewrite** the sync service's next major version needs:
  [../sync-rules-rewrite/README.md](../sync-rules-rewrite/README.md). A write-up, nothing built.
- **A review by an anesthesiologist.** [research/04-questions-for-an-anesthetist.md](research/04-questions-for-an-anesthetist.md)
  is the list to bring.

## Known faults and loose ends

Found in looks on a simulator or an emulator and not fixed:

- A signed short case shows two "Drips" blocks, the line and the detail.
- A case signed with no end charted lists a drip that was never stopped only once it is signed.
- The seed's running case has no template, so "Anesthesia end" cannot be charted on it.
- The short case's list of cases shows the typed time, not the confirmed start.
- The phone's facts card says "Weight:" and "Started by" where the web says "Weight (from the
  chart)" and "Charted by".
- The date and time wheels follow the phone's own language, so they were English in an Arabic app.
- On the phone's Page tab at the largest text, a rate at the edge is cut until scrolled.
- The drugs sheet's history says a change made on the phone was made on the web.
- The line "who keeps this sheet" is not marked for translation.
- In Medical Orders, a medicine's name must equal the sheet's name with the same capitals.
- The Drugs guide has grown to about 2,300 words and should be split.

In other work's screens, told to the owner and left alone:

- On the phone's Theatre list at the largest text, the Publish bar covers the rows below it.
- One clinician's chart says "1 team member" with no lead where another's says 3.
- A Theatre list headed "Today" offers "Publish tomorrow's list".

The demo cannot show some of it: it has no drip, no completed mission (so the third list of
"Add names" is empty), and no order that names a drug on the sheet (so the new column in Medical
Orders is empty).

## Not seen by anyone

- TestFlight builds 155, 156 and 157 on a simulator or a real phone. The looks ran the same
  code in an older app shell.
- Anything on a real Android phone. One pass ran on an emulator, before the four fixes.
- German on most screens; Arabic on the newer ones. New texts show in English until the
  languages work drafts them: 106 were left as new on 2 Jan.
- Dark mode and a small phone for the drugs sheet on the phone.
- Two people changing one row of the sheet at the same moment on two phones.
- The newer web pages on the live demo, signed in. They were seen on a local stack.
- The browser's print dialog and a real download of the list to pack from.
- On the page for local staff: the wait after wrong codes, a locked link and "set aside" in a
  browser (tests hold them), and the page in Arabic or German.

## Rules that held the whole way, and still should

- The app never proposes a dose, a rate or a total, holds no preset dose, sounds no alarm, and
  colours or sorts nothing by a reading. On the drugs sheet the one figure it works out is
  "short by", and a guard test holds that.
- Entries are never deleted, only struck.
- A kind of care provider is a label and never a right.
- Nothing about who may do what goes to `main` without a line-by-line read, and such a change
  goes alone.
- Made-up patients only. No clinical number is made up for the public demo.
