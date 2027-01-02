# Drugs on a mission: what is on site, what is needed, what was asked for, what was used

Status: a plan, 28 Dec 2026. Second pass the same day, after Kyle answered Q72. What is built
is in [Tracking](#tracking), at the end. It is a second feature beside the anesthesia record's second round
([the work order](../round-2/README.md)), written on `anesthesia-gaps-plan` with `main` merged in
(5c795250). Paths are from the repository root. F and D numbers here are this file's own; "round
2 D13" means the work order's.

**Not clinical advice, and not a stock system.** Written by people who are not clinicians. It
stays **Beta** with the anesthesia record. Every list drafted here carries "Draft, not yet checked
by a clinician".

## Goal

Kyle, on Q62 and Q67 of the anesthesia board (28 Dec 2026):

> I... have been thinking about how we can possibly track which drugs are available, which are
> needed, and which were used. [...] these anesthesiologist control all the potions for these
> missions. I am even thinking about if a group of surgeons are going to be relying on
> on-the-ground anesthesia residents that it may be good to let them gather which available meds
> are in the clinic before arrival and build out some sort of secure communication portal [...]
> similar to how we have the external communication portal built for the pharmacists

> ... is all of the above an option? I want to go the distance here and make it a fully fledged
> feature that empowers medical staff the best we can and gives them ultimate flexibility.

So: one page per mission where the anesthesia lead and the team see, for each drug, whether it is
on site, whether they expect to need it, whether someone asked for it, and what the records say
was used. Local staff without an account can report what the clinic has before the team lands.

## Decisions from Kyle

The anesthesia board, 28 Dec 2026. Quotes are his.

| Q | Question | Decision | What it changes here |
| --- | --- | --- | --- |
| Q62 | Should the ward see what was given in theatre? | Yes; and his note asked for drugs available, needed and used on a mission, and a secure page for local staff | The reason this plan exists |
| Q67 | Drugs on a mission: what after "used"? | "is all of the above an option? I want to go the distance here and make it a fully fledged feature" | All of it, in six phases and one more for numbers |
| Q70 | Web only for now, or the phone too? | "build for web now, deploy to the demo/testing site, send me a link to view, hone it, and then once looking good ship to mobile" | D12 |
| Q72 | Drug amounts: a typed note, or a number the app can add up? | "Both: a number where the lead wants one, a note otherwise" | D2, D13, and the number parts of D8, D9 and D11. The plan had recommended a note only |
| Q73 | How to look at screens that exist only on the phone? | "Screenshots and a short recording after each phone phase; a build when a group is ready" | DR3's review |

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | What was given is in the records, per dose, with a drug-list key when the drug was picked from the list | `case_doses` in `apps/web/db/schema/anesthesia.ts` | "Used" is a sum over rows that exist. No new data |
| F2 | The organization's drug list holds names, strengths as typed, a usual unit and route, and marks. No amounts, no place | `drug_list` in the same file; built-in list `DRUG_LIST` in `packages/shared/src/anesthesia/catalog.ts` | The sheet starts from these names |
| F3 | Requests for unavailable medicines are per patient. Each holds a list of medicines as typed text (`medication`, `dosage`, `frequency`, `quantity`). The table has no mission column; the patient has one. An admin view lists every order | `Medication` and `med_orders` in `apps/web/db/schema/medOrders.ts`; `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx`; `apps/web/app/api/admin/GET/med-orders/route.ts` | "Asked for" is a read through the patient's mission, counted by the name as typed. Two spellings are two names |
| F4 | A case planned on the list has no template until it starts: only the record's own create sets `template_key`. A template names steps, drug buttons and reminders, never a dose | `apps/web/lib/anesthesia/service.ts`; `CaseTemplateRow` in `packages/shared/src/anesthesia/api.ts` | "Needed" cannot be worked out from planned cases today. It is a list of names a person confirms |
| F5 | The first plan chose not to track stock: the controlled-drug log is per case (drawn up, wasted, witness) | [the first plan](../README.md), D18 | Unchanged. This feature counts nothing down |
| F6 | The pharmacist's page is a page outside sign-in. It opens behind a check, then reads one prescription and writes fixed columns of that one order (a status, the dispenser's name and contact as typed, a note). The rule for when it may write sits in a file of its own, so it is tested without a request | `apps/web/app/rx-order/pharmacy/[uuid]/page.tsx`; `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts`; `apps/web/lib/rx/pharmacyWrite.ts`; `apps/web/lib/rx-access-gate.ts`; `apps/web/lib/rx-access-policy.ts` | The page for local staff is built from the same pieces, with its write rule apart in the same way (D8) |
| F7 | That check: a throttle that grows with each failure, a cap on failures over the link's life, a ceiling per network address across all links, the same answer for every kind of failure, and a short-lived proof kept in the browser | `RX_ACCESS_POLICY`, `evaluateAccessGate`, `attemptAccess`, `hasValidAccessCookie` in the two files above | Reused as it is, with counters of its own |
| F8 | Pages outside sign-in are named in one list. On a demo, routes outside the admin area run unless the demo's table lists them | `apps/web/proxy.ts`; `apps/web/lib/demo/policy.ts` | The new page gets a line in both |
| F9 | A mission's local staff are names with a role as typed, kept by planners and admins | `mission_local_staff` in `apps/web/db/schema/myCases.ts` | The person a link is made for can be picked from that list |
| F10 | Mission statistics (a plan, not built) counts drugs "by drug (list key, else the name)" for admins and planners | [mission-stats](../../mission-stats/README.md), "What to count" | One function for "used", shared (D3) |
| F11 | Phones hold the organization's drug list and the mission's case list. A member's phone gets a mission's rows through the membership bucket | `apps/powersync-server/config/sync-rules.yaml` (`case_list_mission`) | The sheet can reach phones the same way (D6) |
| F12 | A dose is charted in the dose's unit (mg, ml, as typed). A clinic counts what is on a shelf in containers (ampoules, vials, boxes). The drug list has no pack size, and the record never converts a unit | `case_doses` and `drug_list` as above; [the first plan](../README.md), D9 | "Used" and the sheet's numbers are in units of two kinds. The app never sets one against the other (D13) |

## Outcome we want

- An anesthesia lead opens **Drugs on this mission** and sees one row per drug: on site, needed,
  asked for, used.
- Where the lead wants a count, they type a number: "needed 40, on site 20 ampoules". Where they
  do not, they write a note or leave it empty. The page says "short by 20 ampoules" and how old
  both numbers are.
- Before the team lands, someone at the clinic opens a link, ticks what the clinic has, and
  sends it. The lead reads it and takes what they trust onto the sheet.
- On the mission, anyone on the team reads the sheet on their phone, with no connection too.
- After the mission, the lead and admins read what was used, for the next mission's packing.

## Non-goals

- Counting stock down, reorder points, expiry dates, batch numbers. A number on the sheet changes
  only when a person types a new one.
- Anything shown while charting. The record never reads the sheet: no mark on a drug button, no
  warning, nothing blocked. Kyle can ask for that later; it is not planned.
- A proposed quantity to bring or to give. Every number on the sheet was typed by a person.
- Adding numbers up, or setting "used" against what is on site (D13).
- Matching typed medicine names to a vocabulary. "Asked for" counts names as typed.
- Fulfilling or validating medication orders. That stays in the admin's view.
- Sending the link by e-mail or text message from the server.

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | **One sheet per mission, one row per drug and strength.** Each row: on site (`yes`, `no`, `not_known`), needed (a tick), a note. On site and needed can each carry an amount (D2). A row starts from the organization's drug list or from a typed name | F2; the lead thinks in drugs, not in orders | A sheet per room or per day |
| D2 | **An amount is a number, a typed note, or both. The keeper decides row by row, simply by filling a field or leaving it empty.** A row has two amounts: on site and needed. A row has one count unit (a draft list: ampoules, vials, bottles, bags, tablets, tubes, boxes, or a typed word), and both numbers are in it. A number cannot be saved without the unit. Every amount, number or note, is shown with who wrote it and when: "20 ampoules · Omar · 6 days ago" | Kyle, Q72: "a number where the lead wants one, a note otherwise". Filling a field is the smallest way to say "I want a number here": nothing to set up first, and one sheet can hold both kinds of row | A switch per mission (every row or none, which is not "where the lead wants one"). A mark per drug in the organization's list (that list is the organization's, a typed name has no entry in it, and a lead may not be allowed to change it). A unit per number (then the two numbers of a row could not be set against each other) |
| D3 | **"Used" is read from the records:** per drug and unit, the sum the mission's signed and running records hold and the number of cases. Struck doses are left out. Drip totals are listed apart, as typed. Nothing is converted or added across units. One function, in `apps/web/lib/missionStats/` if that plan has landed, else in `apps/web/lib/anesthesia/missionUse.ts` for that plan to take over | F1, F10 | A second count beside the statistics plan's |
| D4 | **"Asked for" is read from the requests for unavailable medicines** of this mission's patients: the name as typed, how many requests name it. A link opens the admin's medication orders, filtered to the mission (admins only) | F3 | Copying orders onto the sheet |
| D5 | **"Needed" is a tick a person gives.** The page offers names to tick from three places, never a quantity: the organization's drug list; the drug buttons of templates the lead says they expect to use here; drugs the organization's earlier missions used. A needed number is typed by a person or left empty | F4 | Working "needed" out from planned cases (they name no template until they start); a needed number the app fills in |
| D6 | **The sheet reaches phones.** Rows go to the mission's members, read-only at first; in a later phase the people who keep the sheet change it on the phone, offline too | On a mission the phone is what people hold | Web only |
| D7 | **Who keeps the sheet is the lead's choice:** the anesthesia lead and admins (default), or everyone on the mission who holds the Anesthesia specialty. Everyone on the mission reads it | Kyle: flexibility for the lead, not a full admin | Everyone edits |
| D8 | **The page for local staff is a report, not a door.** A lead or an admin makes a link for one named person. The page shows the mission's name, who asks, and the sheet's drug names, strengths and count units. It can send one thing: a report. Per listed drug: yes, no or not known; a number, only when the row has a count unit, and in that unit; a short note. A few added names, each with a note and no number. Who they are. It reads nothing else and writes nothing else | F6; least detail leaves the server. A number without the row's unit would mean nothing, and a unit typed from outside would put two units on one row | An account for local staff; a page that edits the sheet; notes only from outside (the lead would retype every count, and Kyle asked for the full feature) |
| D9 | **Nothing from a report counts until the lead takes it.** The report sits beside the sheet as "Reported by {name}, {date}, not checked". The lead takes all of it, takes single lines, or sets it aside. A taken line keeps "reported by". A reported number is shown beside the sheet's own, is in no filter and in no "short by" line until it is taken. Taking a line puts the reported value in place of the sheet's; it never adds to it | The app cannot know who really filled it in | Writing reports straight onto the sheet |
| D10 | **The link is opaque, short-lived and behind a code.** The link holds a random id. A six-digit code is shown once to the person who made it; they pass it on another way if they can. The check is the prescription pages' check (F7) with its own counters, so nothing here can lock a prescription. The link ends on its date (3, 7 or 14 days; 7 unless changed), when the lead ends it, when the lead has taken its report, or when the mission is completed | F6, F7 | A link that works by itself; a link that never ends |
| D11 | **Every change to the sheet is kept, and a clash never adds numbers.** A row has three parts that change apart: on site (the value, its number, its note), needed (the tick, its number, its note), and the rest (the count unit, the row's note). A save sends only the parts the person changed, each with the time they typed it. When two people changed the same part, the one typed last is kept; the other is in the history, and the row says so for a day ("On site was 20 · Omar · 14:02. Now 12 · Sara · 14:10"). Two numbers are never added together or averaged. A number is sent with the unit the person saw: when the row's unit has changed by the time it arrives, the number is not applied and the person is told | Offline edits meet; nothing may vanish silently. A number shows the time it was typed, so the one typed last is the newer fact, whichever phone found a connection first | Merging two numbers; keeping the later arrival (an old count from a phone that was offline all day would replace a newer one); one clash rule for the whole row (a change to "needed" would undo someone else's "on site") |
| D12 | **Web first, then the demo, then honing, then the phone,** as in the work order (round 2 D24) | Kyle, Q70 | |
| D13 | **What the app does with the numbers: one comparison, no sum.** [The full list is below](#what-the-app-does-with-a-number). On one row, when both numbers are given and needed is more than on site, the row says "short by 20 ampoules" with the age of both numbers. A filter, **Short**, lists those rows. Nothing else is worked out | Kyle chose numbers the app can use (Q72). The one figure that helps someone pack is the difference on one row, where both numbers are the same drug in the same unit. A stale number looks exact, so the ages stay beside it | Sorting by how much is short (it would rank 20 ampoules above 3 bottles: a comparison across units). A count of short rows in the header. Reading "On site: no" as zero. Taking "used" off "on site" (F12) |

## What the app does with a number

Kyle chose "Both: a number where the lead wants one, a note otherwise". The question's own example
was "needed 40, on site 20" and sorting by what is short. This is exactly what is built, and what
is not.

**Worked out by the app (one thing):**

- On one row, with a needed number and an on-site number: when needed is more, the row says
  "short by 20 ampoules · needed typed 1 day ago, on site typed 6 days ago". When on site is the
  same or more, the row says nothing more.

**Offered to the person (one thing):**

- A filter, **Short**: the rows that carry that line. The rows keep their order. The header shows
  no count.

**Never added:**

- Numbers of two rows. A row is one drug in one strength; a sum over rows would add different
  things.
- Numbers of two missions.
- A report's number to the sheet's number. Taking a report line replaces; it does not add.
- Two people's numbers for the same row (D11).

**Never compared:**

- Numbers of two rows, so there is no sorting by how much is short. Units differ between rows.
- A number with "used". Used is in the dose's unit (mg, ml); the sheet counts containers. The app
  converts nothing, so it never takes what was used off what is on site (F12).
- A number with "asked for" (a count of requests).
- A number with "On site: no" or "not known". Those are not read as zero. The filter "Needed, not
  on site" finds such rows.
- A reported number that the lead has not taken (D9).

**Always true:**

- A number shows who typed it and when. A "short by" line shows both ages. No colour, no icon and
  no word says a number is old: the age is the fact, and the reader judges it.
- A number needs the row's count unit. Changing the unit asks first and clears both numbers of
  the row; the history keeps them.
- Numbers are whole, from 1 to 999999 (a draft). An on-site number goes with "yes" only; typing a
  needed number ticks "needed". Anything else is for the note.
- Nothing about the sheet shows, warns or blocks while charting. The record never reads it.

## Data model

The two sheet tables ride in the work order's one migration (its Phase 5), so phones download
once. The report tables never reach phones and come with Phase DR5.

| Table | Columns | Notes |
| --- | --- | --- |
| `mission_drug_sheet_rows` (new, reaches phones) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, `drug_key` (null for a typed name), `name`, `strength` (as typed), `amount_unit` (16 characters; the row's one count unit). On site: `on_site`, `amount` numeric, `amount_note` (40 characters), `on_site_by_name`, `on_site_at`. Needed: `needed` boolean, `needed_amount` numeric, `needed_note` (40 characters), `needed_by_name`, `needed_at`. Then `note` (200 characters), `source` (`team`, `local_report`), `reported_by_name`, updated by (id, name), `updated_at`, `created_at` | Unique per mission key, drug key or name, strength and demo space. `amount` and `amount_unit` are in use now (Q72). Six columns are new in this pass: `needed_amount`, `needed_note`, and who and when for each of the two parts. They must be in Phase 5's migration, because a column added to this table later is a second download for every phone |
| `mission_drug_sheet_changes` (new, server only) | `id`, `demo_space`, `row_id`, `mission_id`, `part` (`on_site`, `needed`, `row`), `before` and `after` (jsonb), by (id, name), `typed_at`, `at`, `via` (`web`, `phone`, `report`), `kept` boolean | Append-only. `kept` is false for the side of a clash that was not kept |
| `mission_drug_reports` (new, server only, Phase DR5) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, the link's id and the code's hash and salt, `for_name`, `for_role`, made by (id, name, when), `expires_at`, `ended_at`, the check's counters, `lines` jsonb (as sent: per row the value, a number with the unit the sender was shown, a note), `sender_name`, `sender_role`, `sent_at`, `state` (`open`, `sent`, `taken`, `set_aside`, `ended`), reviewed by (id, name, when) | One row per link. A second send replaces `lines` while the link is open; the earlier one goes to the attempts table |
| `mission_drug_report_attempts` (new, server only, Phase DR5) | `id`, `report_id`, `at`, the address as a hash, what happened | For the throttle and for the lead's "opened 3 times" line |
| `mission_anesthesia_settings` (the work order's table) | one more column: `sheet_keepers` (`lead`, `anesthesia_staff`), default `lead` | D7 |

Side lists, each checked in the phase that adds the table: baseline and `POST_BASELINE_FILES`; a
primary key on every table; sync rules for the sheet rows only (`case_list_mission`,
`case_list_admin`, `demo_case_list`) with a test that the three server-only tables are in no
rule; the phone's schema names and `UPLOAD_ROUTES`; backup and restore; demo spaces (all four are
mission-keyed: each visitor gets their own copy, as My cases' mission tables do) and the reset;
the demo's table of rules; "Copy settings from" (the sheet's rows can be copied to a new mission:
the needed part and the count unit are kept, the on-site part goes back to not known with no
number and no note); mission deleted (all go); test-account removal; OpenEMR (nothing is sent).

## Flows

```
The lead, before the mission
  Drugs on this mission → Start from the drug list → tick Needed
  → on one row: unit "ampoules", needed 40      (a number, because the lead wants one here)
  → on another: needed note "a few, ask Omar"   (a note, no number)
  → Ask the clinic → name, 7 days → link and code shown once → the lead sends both

Local staff
  open the link → code → the list of names → yes / no / not known
  → a row with a unit shows "How many ampoules?" → 20 → a note → Send
  wrong code: wait, then try again; too many: the link is locked, ask for a new one

The lead, after the report
  "Reported by Fatima, 3 Jan, not checked" → Take all, or line by line → the sheet changes,
  each row says "reported by Fatima"
  → the row now reads: needed 40 · on site 20 ampoules · short by 20 ampoules

On the mission
  phone → Drugs → the sheet, read offline → a keeper types On site: 12 on one row
  → later, with a connection, it is sent
  → someone else typed 15 after that: 15 is kept, 12 is in the history, the row says so

After the mission
  Used: "Ketamine · 163 mg · 1 case" (the demo's one seeded dose)
  Asked for: "{name as typed} · 3 requests"
  never: "on site 20 ampoules minus used 163 mg"
```

## Screens

**Drugs on this mission (web).** One table: drug and strength; on site (the value, then the
number with its unit or the note, with its writer and age); needed (the same); the "short by"
line where it applies; asked for; used; a note. Filters: needed; needed, not on site; short;
asked for. A filter is the person's question, never the app's verdict: no colour, no count in the
header, no warning. **Ask the clinic** and the reports beside the table. **History** per row.

**Drugs (phone).** The same rows as a list; the same filters; edit for keepers.

**The page for local staff.** The organization's name, the mission, who asks, a sentence on what
this is for, the list. A number field only on rows that have a count unit, with the unit written
beside it. One language picker if the app has translations by then. Nothing else.

What these screens deliberately cannot do: count down; warn or block; suggest a quantity; add
numbers up; sort by a number; colour a number by its age or its size; change a drug in the
organization's list; show a patient, a case or a member of staff to someone outside.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| The link is opened after it ended | The same plain answer as for a wrong link: "This link does not work. Ask the person who sent it for a new one." | DR5 |
| The link is opened twice, or sent twice | Opening again is fine while it is open. A second send replaces the first; the lead sees "sent twice" and can read the earlier one | DR5 |
| The wrong person opens it | Without the code they see nothing. With the code they see drug names and the mission's name, nothing about patients or staff. What they send is "not checked" until the lead takes it | DR5 |
| The code is typed wrong many times | The waits grow; past the cap the link is locked and the lead sees "locked, make a new link" | DR5 |
| The lead who made the link is no longer lead | The link still works until it ends; the report goes to whoever keeps the sheet now | DR5 |
| A report carries a number for a row whose unit the lead changed after the link was made | The report shows the number with the unit the sender was shown. Taking that line asks the lead to type the number again in the row's unit | DR5 |
| Someone outside sends a number that is not a whole number from 1 to 999999, or a number for a row without a unit | Refused by the server with the plain answer; nothing is stored | DR5 |
| Two people change the same number offline | The one typed last is kept; the other is in the history; the row says so for a day. The two are never added (D11) | DR3 |
| Two people change different parts of one row offline (one "on site", one "needed") | Both are kept | DR3 |
| A keeper's change arrives after the lead took a report line for the same part | The same rule: the one typed last is kept, both are in the history | DR3 |
| A phone's clock is wrong and a change claims a time that has not come yet | The server uses the time the change arrived and the history says so | DR3 |
| A number typed offline arrives after the row's unit was changed | It is not applied. The phone shows "The unit is now boxes. You typed 20 ampoules. Type it again." The history keeps it | DR3 |
| A number with no unit on the row | The form asks for the unit first. Nothing is saved without it | DR2A |
| The unit of a row is changed while it has numbers | The form asks first, then clears both numbers. The history keeps them | DR2A |
| On site "no" or "not known", needed 40 | No "short by" line: only two typed numbers are compared. The filter "Needed, not on site" lists the row | DR2A |
| On site is changed from "yes" to "no" while it has a number | The form asks first, then clears the number | DR2A |
| An on-site number typed three months ago | Shown with "3 months ago", in the same type as any other. No colour, no mark | DR2A |
| A row is copied to a new mission | The needed part and the unit are kept with "copied from {mission}"; the on-site part is "not known" with no number | DR2 |
| A drug is switched off in the organization's list | Its sheet row stays, marked "not in the drug list any more" | DR2 |
| A typed name matches a list drug | It stays a typed name. The lead can point it at the list drug; nothing is merged without a person | DR2 |
| "Used" for a dose typed without the list (no key) | Counted under the name as typed | DR1 |
| The same drug in two units (mg and ml) | Two lines. Nothing is converted | DR1 |
| "Used" says 163 mg and the sheet says 20 ampoules on site | Both are shown, in their own columns. Nothing is taken off | DR2A |
| A mission with no anesthesia lead | Admins keep the sheet | DR2 |
| The Beta feature is switched off | The page and the phone screen are hidden; open links answer like ended ones; rows are kept | every |
| A demo visitor | The sheet and the reports are the visitor's own copy; the nightly reset puts the seed back. Whether the page for local staff takes input on the demo is decided at the lead's security read (default here: it does, into the visitor's copy, with the same caps) | DR2, DR5 |
| The organization uses no missions | One sheet for the organization's own list, kept by admins | DR2 |

## Phases

One phase per branch, one worker run each. Files and checks are in [phases/](phases/). Web phases
end with a review stop on the demo; Kyle's notes become a short honing phase before the phone
phase starts (round 2 D24).

| # | Phase | Lane | Starts | Pushes alone | Kyle looks at |
| --- | --- | --- | --- | --- | --- |
| DR1 | [Used and asked for, read-only, for admins](phases/DR1-used-and-asked-for.md) | web | Now. No table, no new right, no phone build | No | The demo |
| DR2 | [The sheet on the web](phases/DR2-sheet-web.md) | web | After the work order's Phases 5 and 5B | No | With DR2A |
| DR2A | [Numbers on the sheet](phases/DR2A-numbers.md) | web | After DR2 | No | The demo, for DR2 and DR2A together; then DR2B hones both |
| DR3 | [The sheet on the phone](phases/DR3-sheet-phone.md) | phone | After DR2B | No | Screenshots and a recording; a build with its group |
| DR4 | [Needed: names to tick, and a list to pack from](phases/DR4-needed.md) | web | After DR2B | No | The demo |
| DR5 | [The page for local staff](phases/DR5-local-staff-page.md) | web | After DR2B. Its own migration (server-only tables) | **Yes, and the lead reads it for security before `main`** | The demo; then DR5B hones it |
| DR6 | [Docs pass, and the link to medication orders](phases/DR6-docs-and-orders.md) | web | Last | No | |

**The smallest slice:** DR1. On the web, from the mission's row in the admin dashboard: what the
records say was used and what was asked for, per drug. No new table, no page outside sign-in, no
phone build, nothing a lead could not already be given by an admin reading the same charts.

**What joins the work order's one migration:** `mission_drug_sheet_rows` with its number columns,
`mission_drug_sheet_changes` and the `sheet_keepers` column. That is two more tables in each side
list and three more lines in the sync rules. It does not change when that phase can start.

**Where numbers are built:** DR2 stores and shows a row with every column. DR2A adds the number
fields, the unit, the "short by" line and the filter, about one worker run. DR3 carries them to
the phone with the clash rule. DR4 prints them. DR5 lets local staff send one.

**What we would cut or put last:** the page for local staff goes last (it is the only part that
takes input from outside sign-in). Names from earlier missions (part of DR4) and the filter in
the admin's medication orders (part of DR6) can be dropped without hurting the rest.

## Docs pages this touches

| Page | Change | Phase |
| --- | --- | --- |
| New: `apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx` | The page, the phone screen, what it does not do. A section "What the app does with a number", in the words of this plan. Beta | DR1, DR2, DR2A, DR3 |
| New: `apps/docs/content/docs/patients/for-local-staff.mdx` | For the person who gets a link: what it is, what is asked, what is kept | DR5 |
| `apps/docs/content/docs/admin/clinical.mdx` | Medication orders: the mission filter and the link | DR6 |
| `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` (made by the work order's Phase 6) | Who keeps the sheet | DR2 |
| `apps/docs/content/docs/leadership/data-and-privacy.mdx` | What the page for local staff shows to someone outside, and what it stores | DR5 |
| `apps/docs/content/docs/developers/offline-sync.mdx` | The sheet's rows in the buckets; the clash rule | DR3 |

## Coordinating with

| Other work | Where | What meets | Who goes first |
| --- | --- | --- | --- |
| The work order | [../round-2/README.md](../round-2/README.md) | Its Phase 5 migration carries the sheet's tables, with the number columns of this pass; its settings page links here; its labels file names the lead | The work order. Phase 5 is being built: its worker needs the column list above |
| Mission statistics | [../../mission-stats/README.md](../../mission-stats/README.md) | "Drugs by drug" there and "Used" here are one count (D3) | Whichever starts first writes the function; the other calls it |
| Programs | [../../programs/README.md](../../programs/README.md) | A program is a mission that does not end: a link then ends only by date or by the lead. The word for "mission" comes from one helper there (`missionWord`, on `main`) | Either |
| The pharmacist's page | `apps/web/lib/rx-access-gate.ts` | DR5 reuses its check and changes none of its files | Nothing to order |
| Kinds of care provider | [../../clinician-roles/README.md](../../clinician-roles/README.md) | A sender's role on a report is typed text, a label, never a right | Nothing to order |

## Risks

| Risk | What limits it |
| --- | --- |
| A number looks exact long after it stopped being true | Every number carries who typed it and when, also inside a "short by" line. The app never counts down, so a number is never the app's claim. The docs page says so in its first paragraph |
| "Short by" is read as the app's advice on what to bring | It is one subtraction on two numbers a person typed, shown in plain type with both ages. The app proposes no quantity and fills in no needed number |
| A page outside sign-in takes input | It writes one row of its own, plain text and whole numbers with caps, behind a code and a throttle; nothing counts until a lead takes it; its phase is pushed alone after a security read |
| "Not on site" is read as a rule | The record never reads the sheet. The docs say so in the first paragraph |
| Before outside testers or a store submission | Look again at the page for local staff and at what it shows to someone outside; and at whether "short by" reads as advice |

## Open questions

None. Q72 is answered (see [Decisions from Kyle](#decisions-from-kyle)).

## Decided by the plan, say if you disagree

- The record never reads the sheet (no mark, no warning, no block).
- A number is wanted row by row: fill the field, or leave it. No setting anywhere turns numbers
  on or off.
- A row has one count unit for both of its numbers. The unit list is a draft.
- Numbers are whole, from 1 to 999999.
- One comparison exists ("short by", on one row). No sum exists. Rows are never sorted by a
  number. The question's example mentioned sorting by what is short; this plan does not, because
  rows are in different units.
- "On site: no" is not read as zero.
- "Used" is never taken off "on site".
- When two people change the same number, the one typed last is kept, whichever arrived first.
- Local staff can send a number only for a row that already has a count unit, in that unit.
- The server sends no link. The person who made it passes it on.
- A report is never on the sheet until a person takes it.
- The lead picks who keeps the sheet; the default is the lead and admins.
- "Asked for" counts names as typed; nothing is matched.
- On the phone the sheet is read-only until DR3's second half; then keepers edit offline.
- Copying a sheet to a new mission keeps what is needed and sets every "on site" back to not
  known, with no number.

## Rules for agents working on this

- The work order's rules hold here: no proposed dose or quantity, no alarm, no colour that judges.
- The only arithmetic on the sheet is the one subtraction of D13. A phase that finds it wants
  another sum or comparison stops and tells the lead.
- A number is never shown without who typed it and when.
- DR5 changes no file of the prescription pages. It imports their check or copies nothing.
- The page for local staff shows no patient, no case and no staff name except the person asking.
- Text from outside is stored as sent, shown as plain text, never as markup, never as a link. A
  number from outside is checked on the server as a whole number in range, never trusted as sent.
- No weakness of live code goes into this folder: it goes to the lead in private.
- New edge cases go into the table above in the same branch.

## Tracking

As of 2 Jan 2027 every row below that says "Built on" a branch is on `main` and deployed, except
DR5.

| Phase | Status |
| --- | --- |
| Plan | Written 28 Dec 2026; second pass the same day for Q72 (numbers and notes) |
| DR1 Used and asked for | **On `main`** since 1 Jan 2027: the route, the page in a dialog from the mission's row, admins only. Drip totals are listed apart (D3). No mark on a mission opens the page yet |
| DR2 The sheet on the web | Built on `feat/drugs-sheet-web`, 2 Jan 2027: the route `drug-sheet`, a page of its own reached from the Theatre list, the Anesthesia settings page and the admin's Drugs dialog; one rule for who reads and who keeps (`sheetAccess`), tested per caller; six demo rows. Not built: the "asked for" and "used" columns inside the sheet's table (they stay part 1, for admins, under the sheet), the "asked for" filter, pointing a typed name at a list drug. The lead reads the route before `main` |
| DR2A Numbers on the sheet | Built on `feat/drugs-sheet-web`, 2 Jan 2027: the count unit (a draft list or a typed word), a whole number for on site and for needed, the number's check, a change of unit clears both numbers and the history keeps them, a number typed in a unit the row no longer has is not stored, `shortBy(row)` with the "short by" line and the filter Short (D13), two demo rows with counts. A guard (`drugSheetNumbers.guard.test.ts`) holds `shortBy` the one function that compares or subtracts a sheet number, and finds no sum anywhere |
| DR3 The sheet on the phone | Built on `feat/drugs-sheet-phone`, 2 Jan 2027, before DR2B (the lead gave it out while the thread is being closed): the screen `MissionDrugs` reached from the Theatre list and the Anesthesia settings screen; read from the synced rows with no connection; a keeper's change written on the phone and sent one request per changed row, part by part, with the typed time, what was seen and the unit; a refusal and a number in a changed unit kept beside the row in two tables that stay on the phone; the day's clash lines taken from the server's answers; "short by" and the filter from the shared functions, with a guard. No migration, no sync rule. Not built: adding a row and a row's history on the phone (both stay on the web). Looked at on one simulator with the web as the second client, not on two simulators |
| DR4 Needed | Built on `feat/drugs-needed`, 2 Jan 2027, web only: **Add names** (three lists to tick: the drug list in use, the drug buttons of the templates the person picks, names the records of completed missions hold with the number of those missions, no amounts) and **Print or save the list** (the needed rows as a page and as a CSV file through `packages/shared/src/csv/`). One new route, `drug-names`, a read that asks `sheetAccess` and answers only a caller who keeps the sheet (a member who only reads it is refused as the sheet's save refuses them); a ticked name is stored by the sheet's own save, one row at a time, with no number. The list to pack from is for every reader: it is made in the browser from the sheet that was read. Not built: names from planned cases (F4), drip-only drugs in the third list (it reads the doses, as "used" does) |
| DR5 The page for local staff | Built on `feat/drugs-local-report`, 2 Jan 2027, web and server only, and **kept on its branch**: the lead reads it for security and the owner says yes before it goes to `main`. A keeper of the sheet (the sheet's one rule, `sheetAccess`, and its move `keep`) makes a link with a six-digit code for one named person; the page outside sign-in (`/mission-drugs/<id>`) checks the code with the prescription pages' policy, imported, and its own counters; the answer holds the fields of the phase file's point 4 and no other; a send is checked whole; a taken line goes through the sheet's own save and a taken number takes the place of the sheet's. Two tables that stay on the server, with a generated migration (its number is given again on the day it goes to `main`). On a demo: the phase file's default. Not built: DR5B |
| DR6 Docs and orders | Built on `feat/drugs-docs`, 2 Jan 2027, web and docs only. **The mission filter**: `GET /api/admin/GET/med-orders?missionId=` lists only the orders whose patient is on that mission; the route's check is unchanged (`requireAdmin`, first) and the filter is one more condition joined with `and()`, so an id of a mission that does not exist and a text that is no id show no order. **The links**: from the Drugs page's Asked for to the admin's medication orders opened on the mission, and back. **The sheet's word for a medicine**: a column, On this mission's sheet, beside the medicines of each order, shown with a mission picked. For a sheet row of exactly the typed name (capitals included; only the spaces before and after are left out) it says On site, Not on site or Not known, with the strength as typed; never a number; no colour. It was first built as a line under the medicine's name; the look showed that such a line pushes the names of an order with several medicines out of step with their dosages (the table draws each field as a stack of its own), so it became a column that keeps one line per medicine. It is read through the sheet's own route, so through `sheetAccess`. All of it shows only while the anesthesia record is on. The docs pass: the pages of parts 1, 2, 2A and 4. Not built: a hint without a picked mission (an order names no mission of its own); the filter on the phone's medication orders. The demo's seed has no order whose medicine is on Amman's sheet, so on the demo the column is empty until a row of the same name is added |

Next task: none is given out (2 Jan 2027). DR2B is not started; DR5 is on its branch.
