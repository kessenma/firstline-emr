# Drugs on a mission: what is on site, what is needed, what was asked for, what was used

Status: a plan, 28 Dec 2026. Nothing here is built. It is a second feature beside the anesthesia
record's second round ([the work order](../round-2/README.md)), written on `anesthesia-gaps-plan`
after `main` was merged in (117e1539). Paths are from the repository root. F and D numbers here
are this file's own; "round 2 D13" means the work order's.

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

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | What was given is in the records, per dose, with a drug-list key when the drug was picked from the list | `case_doses` in `apps/web/db/schema/anesthesia.ts` | "Used" is a sum over rows that exist. No new data |
| F2 | The organization's drug list holds names, strengths as typed, a usual unit and route, and marks. No amounts, no place | `drug_list` in the same file; built-in list `DRUG_LIST` in `packages/shared/src/anesthesia/catalog.ts` | The sheet starts from these names |
| F3 | Requests for unavailable medicines are per patient. Each holds a list of medicines as typed text (`medication`, `dosage`, `frequency`, `quantity`). The table has no mission column; the patient has one. An admin view lists every order | `Medication` and `med_orders` in `apps/web/db/schema/medOrders.ts`; `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx`; `apps/web/app/api/admin/GET/med-orders/route.ts` | "Asked for" is a read through the patient's mission, counted by the name as typed. Two spellings are two names |
| F4 | A case planned on the list has no template until it starts: only the record's own create sets `template_key`. A template names steps, drug buttons and reminders, never a dose | `apps/web/lib/anesthesia/service.ts`; `CaseTemplateRow` in `packages/shared/src/anesthesia/api.ts` | "Needed" cannot be worked out from planned cases today. It is a list of names a person confirms |
| F5 | The first plan chose not to track stock: the controlled-drug log is per case (drawn up, wasted, witness) | [the first plan](../README.md), D18 | Unchanged. This feature counts nothing down |
| F6 | The pharmacist's page is a page outside sign-in. It opens behind a check, then reads one prescription and writes fixed columns of that one order (a status, the dispenser's name and contact as typed, a note) | `apps/web/app/rx-order/pharmacy/[uuid]/page.tsx`; `apps/web/app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts`; `apps/web/lib/rx-access-gate.ts`; `apps/web/lib/rx-access-policy.ts` | The page for local staff is built from the same pieces (D8) |
| F7 | That check: a throttle that grows with each failure, a cap on failures over the link's life, a ceiling per network address across all links, the same answer for every kind of failure, and a short-lived proof kept in the browser | `RX_ACCESS_POLICY`, `evaluateAccessGate`, `attemptAccess`, `hasValidAccessCookie` in the two files above | Reused as it is, with counters of its own |
| F8 | Pages outside sign-in are named in one list. On a demo, routes outside the admin area run unless the demo's table lists them | `apps/web/proxy.ts`; `apps/web/lib/demo/policy.ts` | The new page gets a line in both |
| F9 | A mission's local staff are names with a role as typed, kept by planners and admins | `mission_local_staff` in `apps/web/db/schema/myCases.ts` | The person a link is made for can be picked from that list |
| F10 | Mission statistics (a plan, not built) counts drugs "by drug (list key, else the name)" for admins and planners | [mission-stats](../../mission-stats/README.md), "What to count" | One function for "used", shared (D3) |
| F11 | Phones hold the organization's drug list and the mission's case list. A member's phone gets a mission's rows through the membership bucket | `apps/powersync-server/config/sync-rules.yaml` (`case_list_mission`) | The sheet can reach phones the same way (D6) |

## Outcome we want

- An anesthesia lead opens **Drugs on this mission** and sees one row per drug: on site, needed,
  asked for, used.
- Before the team lands, someone at the clinic opens a link, ticks what the clinic has, and
  sends it. The lead reads it and takes what they trust onto the sheet.
- On the mission, anyone on the team reads the sheet on their phone, with no connection too.
- After the mission, the lead and admins read what was used, for the next mission's packing.

## Non-goals

- Counting stock down, reorder points, expiry dates, batch numbers.
- Anything shown while charting. The record never reads the sheet: no mark on a drug button, no
  warning, nothing blocked. Kyle can ask for that later; it is not planned.
- A proposed quantity to bring or to give. "Needed" is a name and an optional typed note.
- Matching typed medicine names to a vocabulary. "Asked for" counts names as typed.
- Fulfilling or validating medication orders. That stays in the admin's view.
- Sending the link by e-mail or text message from the server.

## Architecture decisions

| # | Decision | Reason | Not chosen |
| --- | --- | --- | --- |
| D1 | **One sheet per mission, one row per drug and strength.** Each row: on site (`yes`, `no`, `not_known`), needed (a tick), an amount note, a note. A row starts from the organization's drug list or from a typed name | F2; the lead thinks in drugs, not in orders | A sheet per room or per day |
| D2 | **An amount is a typed note, always shown with who wrote it and when** ("about 20 ampoules · Omar · 6 days ago"). The app never adds, subtracts or compares it. A number column and a unit column are added in the same migration and stay unused until Kyle picks (Q72) | A count nobody updates reads as truth. Its age beside it is the honest form. Columns added now cost nothing while there is no live data | A count the app keeps |
| D3 | **"Used" is read from the records:** per drug and unit, the sum the mission's signed and running records hold and the number of cases. Struck doses are left out. Drip totals are listed apart, as typed. Nothing is converted or added across units. One function, in `apps/web/lib/missionStats/` if that plan has landed, else in `apps/web/lib/anesthesia/missionUse.ts` for that plan to take over | F1, F10 | A second count beside the statistics plan's |
| D4 | **"Asked for" is read from the requests for unavailable medicines** of this mission's patients: the name as typed, how many requests name it. A link opens the admin's medication orders, filtered to the mission (admins only) | F3 | Copying orders onto the sheet |
| D5 | **"Needed" is a tick a person gives.** The page offers names to tick from three places, never a quantity: the organization's drug list; the drug buttons of templates the lead says they expect to use here; drugs the organization's earlier missions used | F4 | Working "needed" out from planned cases (they name no template until they start) |
| D6 | **The sheet reaches phones.** Rows go to the mission's members, read-only at first; in a later phase the people who keep the sheet change it on the phone, offline too | On a mission the phone is what people hold | Web only |
| D7 | **Who keeps the sheet is the lead's choice:** the anesthesia lead and admins (default), or everyone on the mission who holds the Anesthesia specialty. Everyone on the mission reads it | Kyle: flexibility for the lead, not a full admin | Everyone edits |
| D8 | **The page for local staff is a report, not a door.** A lead or an admin makes a link for one named person. The page shows the mission's name, who asks, and the sheet's drug names and strengths. It can send one thing: a report (per drug: yes, no, not known, an amount note; a few added names; who they are). It reads nothing else and writes nothing else | F6; least detail leaves the server | An account for local staff; a page that edits the sheet |
| D9 | **Nothing from a report counts until the lead takes it.** The report sits beside the sheet as "Reported by {name}, {date}, not checked". The lead takes all of it, takes single lines, or sets it aside. A taken line keeps "reported by" | The app cannot know who really filled it in | Writing reports straight onto the sheet |
| D10 | **The link is opaque, short-lived and behind a code.** The link holds a random id. A six-digit code is shown once to the person who made it; they pass it on another way if they can. The check is the prescription pages' check (F7) with its own counters, so nothing here can lock a prescription. The link ends on its date (3, 7 or 14 days; 7 unless changed), when the lead ends it, when the lead has taken its report, or when the mission is completed | F6, F7 | A link that works by itself; a link that never ends |
| D11 | **Every change to the sheet is kept:** who, when, what it was before. Two people changing one row: the later one is kept and the earlier is in the history, with a line on the row for a day ("Omar changed this after you") | Offline edits meet; nothing may vanish silently | Merging fields |
| D12 | **Web first, then the demo, then honing, then the phone,** as in the work order (round 2 D24) | Kyle, Q70 | |

## Data model

The two sheet tables ride in the work order's one migration (its Phase 5), so phones download
once. The report tables never reach phones and come with Phase DR5.

| Table | Columns | Notes |
| --- | --- | --- |
| `mission_drug_sheet_rows` (new, reaches phones) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, `drug_key` (null for a typed name), `name`, `strength` (as typed), `on_site`, `needed` boolean, `amount_note` (40 characters), `amount` numeric and `amount_unit` (both unused until Q72), `note` (200 characters), `source` (`team`, `local_report`), `reported_by_name`, updated by (id, name), `updated_at`, `created_at` | Unique per mission key, drug key or name, strength and demo space |
| `mission_drug_sheet_changes` (new, server only) | `id`, `demo_space`, `row_id`, `mission_id`, `before` and `after` (jsonb), by (id, name), `at`, `via` (`web`, `phone`, `report`) | Append-only |
| `mission_drug_reports` (new, server only, Phase DR5) | `id`, `demo_space`, `mission_id` (cascade), `scope_key`, the link's id and the code's hash and salt, `for_name`, `for_role`, made by (id, name, when), `expires_at`, `ended_at`, the check's counters, `lines` jsonb (as sent), `sender_name`, `sender_role`, `sent_at`, `state` (`open`, `sent`, `taken`, `set_aside`, `ended`), reviewed by (id, name, when) | One row per link. A second send replaces `lines` while the link is open; the earlier one goes to the attempts table |
| `mission_drug_report_attempts` (new, server only, Phase DR5) | `id`, `report_id`, `at`, the address as a hash, what happened | For the throttle and for the lead's "opened 3 times" line |
| `mission_anesthesia_settings` (the work order's table) | one more column: `sheet_keepers` (`lead`, `anesthesia_staff`), default `lead` | D7 |

Side lists, each checked in the phase that adds the table: baseline and `POST_BASELINE_FILES`; a
primary key on every table; sync rules for the sheet rows only (`case_list_mission`,
`case_list_admin`, `demo_case_list`) with a test that the three server-only tables are in no
rule; the phone's schema names and `UPLOAD_ROUTES`; backup and restore; demo spaces (all four are
mission-keyed: each visitor gets their own copy, as My cases' mission tables do) and the reset;
the demo's table of rules; "Copy settings from" (the sheet's rows can be copied to a new mission
with on site set back to not known); mission deleted (all go); test-account removal; OpenEMR
(nothing is sent).

## Flows

```
The lead, before the mission
  Drugs on this mission → Start from the drug list → tick Needed → note "bring 40"
  → Ask the clinic → name, 7 days → link and code shown once → the lead sends both

Local staff
  open the link → code → the list of names → yes / no / not known, a note → Send
  wrong code: wait, then try again; too many: the link is locked, ask for a new one

The lead, after the report
  "Reported by Fatima, 3 Jan, not checked" → Take all, or line by line → the sheet changes,
  each row says "reported by Fatima"

On the mission
  phone → Drugs → the sheet, read offline → a keeper sets On site: no on one row
  → later, with a connection, it is sent; a clash keeps the later one and shows the other

After the mission
  Used: "Ketamine · 163 mg · 1 case" (the demo's one seeded dose)
  Asked for: "{name as typed} · 3 requests"
```

## Screens

**Drugs on this mission (web).** One table: drug and strength; on site; needed; the amount note
with its writer and age; asked for; used; a note. Filters: needed, not on site, asked for. A
filter is the person's question, never the app's verdict: no colour, no count in the header, no
warning. **Ask the clinic** and the reports beside the table. **History** per row.

**Drugs (phone).** The same rows as a list; the same filters; edit for keepers.

**The page for local staff.** The organization's name, the mission, who asks, a sentence on what
this is for, the list. One language picker if the app has translations by then. Nothing else.

What these screens deliberately cannot do: count down; warn or block; suggest a quantity; change a
drug in the organization's list; show a patient, a case or a member of staff to someone outside.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| The link is opened after it ended | The same plain answer as for a wrong link: "This link does not work. Ask the person who sent it for a new one." | DR5 |
| The link is opened twice, or sent twice | Opening again is fine while it is open. A second send replaces the first; the lead sees "sent twice" and can read the earlier one | DR5 |
| The wrong person opens it | Without the code they see nothing. With the code they see drug names and the mission's name, nothing about patients or staff. What they send is "not checked" until the lead takes it | DR5 |
| The code is typed wrong many times | The waits grow; past the cap the link is locked and the lead sees "locked, make a new link" | DR5 |
| The lead who made the link is no longer lead | The link still works until it ends; the report goes to whoever keeps the sheet now | DR5 |
| The sheet is edited offline on two phones | Each row is sent by itself. For one row, the later arrival is kept; the earlier is in the history and both people see who changed it last (D11). Different rows never clash | DR3 |
| A keeper's change arrives after the lead took a report line for the same row | The same rule: later arrival kept, both in the history | DR3 |
| A drug is switched off in the organization's list | Its sheet row stays, marked "not in the drug list any more" | DR2 |
| A typed name matches a list drug | It stays a typed name. The lead can point it at the list drug; nothing is merged without a person | DR2 |
| "Used" for a dose typed without the list (no key) | Counted under the name as typed | DR1 |
| The same drug in two units (mg and ml) | Two lines. Nothing is converted | DR1 |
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
| DR2 | [The sheet on the web](phases/DR2-sheet-web.md) | web | After the work order's Phases 5 and 5B | No | The demo; then DR2B hones it |
| DR3 | [The sheet on the phone](phases/DR3-sheet-phone.md) | phone | After DR2B | No | Screenshots, then a build |
| DR4 | [Needed: names to tick, and a list to pack from](phases/DR4-needed.md) | web | After DR2B | No | The demo |
| DR5 | [The page for local staff](phases/DR5-local-staff-page.md) | web | After DR2B. Its own migration (server-only tables) | **Yes, and the lead reads it for security before `main`** | The demo; then DR5B hones it |
| DR6 | [Docs pass, and the link to medication orders](phases/DR6-docs-and-orders.md) | web | Last | No | |

**The smallest slice:** DR1. On the web, from the mission's row in the admin dashboard: what the
records say was used and what was asked for, per drug. No new table, no page outside sign-in, no
phone build, nothing a lead could not already be given by an admin reading the same charts.

**What joins the work order's one migration:** `mission_drug_sheet_rows`,
`mission_drug_sheet_changes` and the `sheet_keepers` column. That is two more tables in each side
list and three more lines in the sync rules. It does not change when that phase can start.

**What we would cut or put last:** the page for local staff goes last (it is the only part that
takes input from outside sign-in). Names from earlier missions (part of DR4) and the filter in
the admin's medication orders (part of DR6) can be dropped without hurting the rest. Numbers the
app adds up (Q72) are not built unless Kyle asks.

## Docs pages this touches

| Page | Change | Phase |
| --- | --- | --- |
| New: `apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx` | The page, the phone screen, what it does not do. Beta | DR1, DR2, DR3 |
| New: `apps/docs/content/docs/patients/for-local-staff.mdx` | For the person who gets a link: what it is, what is asked, what is kept | DR5 |
| `apps/docs/content/docs/admin/clinical.mdx` | Medication orders: the mission filter and the link | DR6 |
| `apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` (made by the work order's Phase 6) | Who keeps the sheet | DR2 |
| `apps/docs/content/docs/leadership/data-and-privacy.mdx` | What the page for local staff shows to someone outside, and what it stores | DR5 |
| `apps/docs/content/docs/developers/offline-sync.mdx` | The sheet's rows in the buckets | DR3 |

## Coordinating with

| Other work | Where | What meets | Who goes first |
| --- | --- | --- | --- |
| The work order | [../round-2/README.md](../round-2/README.md) | Its Phase 5 migration carries the sheet's tables; its settings page links here; its labels file names the lead | The work order |
| Mission statistics | [../../mission-stats/README.md](../../mission-stats/README.md) | "Drugs by drug" there and "Used" here are one count (D3) | Whichever starts first writes the function; the other calls it |
| Programs | [../../programs/README.md](../../programs/README.md) | A program is a mission that does not end: a link then ends only by date or by the lead. The word for "mission" will come from one helper there | Either |
| The pharmacist's page | `apps/web/lib/rx-access-gate.ts` | DR5 reuses its check and changes none of its files | Nothing to order |
| Kinds of care provider | [../../clinician-roles/README.md](../../clinician-roles/README.md) | A sender's role on a report is typed text, a label, never a right | Nothing to order |

## Risks

| Risk | What limits it |
| --- | --- |
| A sheet nobody updates is read as true | Every value carries who and when. No count is kept by the app |
| A page outside sign-in takes input | It writes one row of its own, plain text with caps, behind a code and a throttle; nothing counts until a lead takes it; its phase is pushed alone after a security read |
| "Not on site" is read as a rule | The record never reads the sheet. The docs say so in the first paragraph |
| Before outside testers or a store submission | Look again at the page for local staff and at what it shows to someone outside |

## Open questions

On the anesthesia board with the work order's. Q72 does not block: both shapes are in the
migration.

| # | Question | Recommended | What the other costs |
| --- | --- | --- | --- |
| Q72 | Amounts on the sheet: a typed note, or numbers the app can add up? | A typed note with who wrote it and when | Numbers: about one more run, and a stale number looks exact |

## Decided by the plan, say if you disagree

- The record never reads the sheet (no mark, no warning, no block).
- The server sends no link. The person who made it passes it on.
- A report is never on the sheet until a person takes it.
- The lead picks who keeps the sheet; the default is the lead and admins.
- "Asked for" counts names as typed; nothing is matched.
- On the phone the sheet is read-only until DR3's second half; then keepers edit offline.
- Copying a sheet to a new mission sets every "on site" back to not known.

## Rules for agents working on this

- The work order's rules hold here: no proposed dose or quantity, no alarm, no colour that judges.
- DR5 changes no file of the prescription pages. It imports their check or copies nothing.
- The page for local staff shows no patient, no case and no staff name except the person asking.
- Text from outside is stored as sent, shown as plain text, never as markup, never as a link.
- No weakness of live code goes into this folder: it goes to the lead in private.
- New edge cases go into the table above in the same branch.

## Tracking

| Phase | Status |
| --- | --- |
| Plan | Written 28 Dec 2026 |
| DR1 Used and asked for | Not started. Can start now |
| DR2 The sheet on the web | Not started. After the work order's Phases 5 and 5B |
| DR3 The sheet on the phone | Not started. After DR2B |
| DR4 Needed | Not started. After DR2B |
| DR5 The page for local staff | Not started. After DR2B; security read first |
| DR6 Docs and orders | Not started. Last |

Next task: the lead dispatches DR1 beside the work order's first wave.
