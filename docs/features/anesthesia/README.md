# Anesthesia record: plan

Status: on `main` and deployed since 20 Dec 2026, behind the **Beta features** switch (off until an
admin switches it on), and marked Beta in the apps and the docs until an anesthesiologist has
reviewed it.
An internal TestFlight build of it exists (1.0.135, build 136, 20 Dec 2026). Kyle answered the
questions on the board (see Decisions from Kyle).

**Not clinical advice.** This plan was written from public sources by people who are not
clinicians. Nothing here is used on a real patient before an anesthesia provider has tried the
prototype and read the clinical parts (Phase 0). The briefings it rests on:

| File | What it answers |
| --- | --- |
| [research/00-app-today.md](research/00-app-today.md) | What Firstline has and lacks today, with paths |
| [research/01-clinical.md](research/01-clinical.md) | What anesthesia providers do, what the record must hold, what changes on missions |
| [research/02-software-ux.md](research/02-software-ux.md) | How Epic, Oracle Health (Cerner) and tablet apps work for the person charting |
| [research/03-human-factors.md](research/03-human-factors.md) | Surgeon alone or with an anesthetist, one phone or two, voice, automatic vitals, drug safety, regulation |
| [research/04-questions-for-an-anesthetist.md](research/04-questions-for-an-anesthetist.md) | A long list of questions for a practitioner, kept as a reference; the prototype is what gets shown |

In this plan "01 §4" means section 4 of briefing 01. Each briefing carries its own source links.

## Goal

A team on a surgical mission can keep the anesthesia record of an operation in Firstline: the
assessment before, the minute-by-minute record during, and recovery after. It works when a
surgeon operates beside an anesthesia provider, and when a surgeon directs the anesthetic with
someone else watching the patient. It works on one phone with no internet.

## The field in twelve lines

- **Who:** an anesthesiologist (a doctor), a nurse anesthetist, an anesthetic officer, or, where
  there is none of these, the surgeon with a helper. In poor countries most anesthesia is given by
  non-doctors (01 §1).
- **Before:** they assess the patient: history, allergies, weight, when the patient last ate, how
  hard the airway will be (Mallampati class), how sick the patient is (ASA class I to VI), and the
  plan. Then consent (01 §2).
- **During:** they put the patient under (induction), keep them there (maintenance) and wake them
  (emergence). They stay in the room the whole time (01 §2, §4a).
- **What they write, during:** pulse and blood pressure at least every 5 minutes; oxygen level;
  every drug with dose, route and time; fluids in, blood and urine out; what was done to the
  airway; events with their times; anything that went wrong (01 §4).
- **Kinds:** general (asleep, by gas or by vein), spinal (numb from the waist down), nerve block
  (one limb), sedation, local only. On missions ketamine is common; it counts as general
  anesthesia and is given as repeated timed doses (01 §3).
- **After:** hand over to the recovery nurse, watch until the patient is awake and stable, write a
  short note on complications (01 §2).
- **The paper form** is one page: time runs left to right in 5-minute columns, drug rows on top,
  a graph of blood pressure and pulse in the middle, events below, totals at the right
  (02 §6). Epic and Cerner both copy this page.

## Why this is needed

Firstline follows a patient before and after an operation and stops at the theatre door
([research/00-app-today.md](research/00-app-today.md)):

| The record needs | Firstline today |
| --- | --- |
| An anesthesia provider on the team | No such role. 2 account types, 8 orthopedic specialties, 5 care-team roles (`apps/web/db/schema/patientCareTeam.ts`) |
| The assessment before | "Cleared" is a status set by triage. No ASA class, airway or fasting field |
| The operation itself | One `surgery_date` on the patient. No start, end, team or checklist |
| Vitals every 5 minutes | A vitals sheet built for one set per clinic visit (`VitalsFormSheet.tsx`). No end-tidal CO2 |
| Doses given | Nothing. Prescriptions and requests exist; a dose that was given has no home |
| A copy for the host hospital | Patient export exists (`apps/web/app/api/patient/[id]/export`); it has no anesthesia part |

The marketing site already shows an **Anesthesiologist** and a **Circulating Nurse** on the care
team (`apps/site/components/aboutPage/sections/patient-dashboard-features/ActionsFeature.tsx`). The
roadmap lists "specialties beyond orthopedics" as planned (`apps/docs/content/docs/about/roadmap.mdx`).

## Options looked at

### One phone or two

| Option | What it gives | Cost | Verdict |
| --- | --- | --- | --- |
| **A. One charting device per case. Other phones on the case can watch.** | One record, one clock, one author at a time. Works offline. The surgeon's phone, when online, shows the record and can add surgical steps (incision, tourniquet) with one tap | The surgeon's view is only live when both phones reach the server | **Proposed** |
| B. Two phones that both write everything | Each person charts what they see | Two records of one thing disagree: controlled-drug amounts differed in 15% of 11,603 cases between two systems (03 §6). Device clocks are off by 24 minutes on average in one survey (03 §6). Firstline phones only sync through the server (F11), so offline they can't see each other | Rejected |
| C. One device, no second view | Simplest | The surgeon learns nothing during the case; the anesthetist can't see the surgeon's steps | Too little |
| D. A direct link between two phones, no internet (Kyle's question, 19 Dec) | The second phone's view is live in a theatre with no network. iPhone to iPhone, Apple's Multipeer Connectivity uses Bluetooth and direct Wi-Fi with no router (F21) | A native module, so an app release; Apple devices only (an iPhone and an Android phone would need our own Bluetooth protocol); a pairing step | **An experiment in Phase 4**, on top of A: the charting phone stays the only writer and mirrors the case to the other |
| E. A small server on site (mini PC and travel router) | Every phone syncs as usual with no internet, for the whole mission, not only the theatre. PowerSync's own answer to this: "run a self-hosted PowerSync Service and source database on a local server" (F21) | Hardware per site; someone to look after it; the iPhone app doesn't support self-hosted servers yet (`apps/docs/content/docs/leadership/status-and-limits.mdx`); moving the data to the main server afterwards | A separate plan, later (Q17) |

Short answer: **the record must be complete from one device. A second phone adds a view and a few
taps, never a second copy.** Offline, that second phone can be fed over a direct link (D); the
design doesn't change, because the charting phone still writes everything. A tablet on the anesthesia machine is the natural charting device
where a team has one; the tablet apps in 02 §3 (Graphium, Anesthesia Touch) work that way.

### Who gives the anesthetic

| Way of working | Real? | What the standards say | In the plan |
| --- | --- | --- | --- |
| Anesthesia provider beside the surgeon | The norm in hospitals | Provider present the whole time (03 §1) | Mode 1 |
| Surgeon directs sedation, ketamine or a spinal; someone else watches | Yes, where there is no anesthetist: 1,216 ketamine procedures in Kenya, 283 regional anesthetics by one surgeon in India (03 §1). These are uncontrolled case series | Every sedation standard found wants a second trained person who only watches the patient. WHO, 2003: "Never induce anaesthesia when alone with the patient." | Mode 2, built around the watcher |
| Surgeon injects local anesthetic, patient awake | Common (hand surgery, fracture blocks) | Outside the anesthesia standards when it is local infiltration alone (01 §1) | Mode 3, a short record |
| Surgeon operates and is the only one watching | It happens | No standard found endorses it | The case may start; the record says so plainly (Kyle, Q4) |

Kyle, 19 Dec: the orthopedic surgeons on these missions work in refugee centers and conflict
zones and "weren't necessarily using anesthesia the same way it is used in modern hospitals". So
modes 2 and 3 are not side cases here. The prototype gives all three modes the same care.

## Outcome we want

- An anesthesia provider opens a patient, does the assessment, runs the case on a phone or tablet
  with no internet, hands over to recovery, and signs. The record syncs when the phone is online.
- A surgeon with no anesthesia provider names who is watching the patient; that person charts on
  a simpler screen.
- The record reads like the paper page an anesthetist knows, and the words on screen are ones an
  Epic or Cerner user recognises.
- The host hospital gets a printable copy.
- Nothing is charted that a person didn't tap.

## Non-goals

- **No alarms from vital signs.** That is patient monitoring, which is regulated as a medical
  device in the US and the EU (F13).
- **No dose advice.** The app never proposes a dose. It does check local anesthetic given
  against a limit table the organization picks (D22); Kyle chose to build that now (Q18).
- **No reading from monitors or Bluetooth devices in the first version** (Phase 5).
- **No billing times, concurrency checks or attestations for billing.** Epic and Cerner spend much
  of their design on these; missions don't bill.
- **No scheduling of theatres.** A list of today's cases, nothing more.
- **Not a replacement for the monitor's own alarm tone or for a person watching the patient.**
- No change to how triage, prescriptions or Telegram work.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Firstline records nothing between "Cleared" and "Post-Op" | 00 | A new record per operation (D1) |
| F2 | Minimum record: pulse and blood pressure at least every 5 minutes; drugs with dose, time, route; fluids; technique; positioning; events | 01 §4a (ASA, WHO-WFSA, UK) | The 5-minute round and the dose log are the core (D6) |
| F3 | A monitor that isn't used is to be written down with the reason. Capnography is often absent: one theatre in Malawi had it in 2017 | 01 §4a, §6 | "Not available" is one tap and changes what counts as missing (D7) |
| F4 | MSF, 2013: 41.0% general, 37.2% spinal, 7.3% local or regional. Ketamine counts as general anesthesia | 01 §3 | Starter templates: ketamine, spinal, general with a tube, block or local, sedation |
| F5 | The provider is often not a doctor, and may be supervised | 01 §1 | Provider type and supervisor are fields (D11) |
| F6 | Epic and Cerner share a shape: three stages; a timeline copied from the paper page; a case-type macro picked first; one big "next event" button that can be back-timed; reminders; a list of what is missing, then one sign action | 02 §1, §2, §8 | Copy the shape and the words (D1, D5, name table below) |
| F7 | Neither puts charting during surgery on a phone in the sources found (one Epic site: mobile is "not meant to replace any intraprocedure documentation"; sources conflict). Tablet apps need a network. No mature open-source record was found | 02 §1, §3, §4 | There is no phone layout to copy. Offline on a phone is the gap |
| F8 | Users complain of macros that chart things that didn't happen | 02 §8 | A template proposes; a person confirms (D5) |
| F9 | Sedation standards require a watcher other than the operator | 03 §1, §2 | Mode 2 asks who is watching (D4) |
| F10 | Two records of the same case drift apart; device clocks disagree | 03 §6 | One writer at a time (D2); every entry keeps its device and both times (D8) |
| F11 | Phones sync only through the server. Every staff phone gets every patient's rows | `apps/powersync-server/config/sync-rules.yaml`, `apps/docs/content/docs/clinicians/mobile-app/index.mdx` | Two phones in a theatre with no internet can't see each other. One device must be enough (D2) |
| F12 | Hand charts miss 23 to 31% of the time and flatten the extremes. In a study of nurses' theatre timestamps, errors were 1.3% when logged at once and 38% when logged over 20 minutes late | 03 §5, §2 | Tap at the moment; never pre-fill the last reading (D6) |
| F13 | Storing and showing a record, timers and plain sums sit outside device rules or low on the US enforcement list. Alarms from vitals are device software in the US and class IIa or higher in the EU. Dose advice risks the same. The FDA decision-support guidance was reissued on 29 Jan 2026 | 03 §8 | Records only at first (D9). Get advice before Phase 6 |
| F14 | Phones in theatre carry bacteria; one study found no extra infection with a phone in a sterile cover (0.7% vs 0.9%, small numbers). Surgeons', anesthetists' and nurses' bodies all ask for silenced, disciplined use | 03 §3 | The charting device stays with a non-sterile person; quiet during a case (D13) |
| F15 | Voice entry: 91 to 97% of words right with offline speech-to-text in 2025; read-back makes entries more exact but adds time pressure | 03 §4 | A later phase, tried as an experiment first. The hands-free dictation is the base |
| F16 | Reading a monitor by camera reached 97 to 99% in intensive-care studies (one a preprint). Standard Bluetooth profiles exist for oximeters and cuffs. The app has no Bluetooth today | 03 §5, 00 | A later phase, each tried as an experiment first |
| F17 | Missions lose patients after the team leaves: studies with 6 months of follow-up found 22.3% complications, those silent on follow-up 1.2% | 01 §6 | The record stays on the chart; a copy for the host hospital (D15) |
| F18 | Chart access goes by specialty; an anesthesia provider needs every surgical patient | `packages/shared/src/care-team/chart-access.ts` | An access rule for the new role (D11) |
| F19 | ASA's pages carry a notice restricting copying | 01, "Could not verify" | Use our own wording for lists; ask ASA before quoting theirs in the product |
| F20 | The paper form has a tourniquet mark. Mercy Ships' most common anesthesia event was a spinal wearing off in long surgery | 02 §6, 01 §6 | Elapsed timers for tourniquet and "since spinal" (D9) |

| F21 | Two phones can talk with no internet. iPhone to iPhone, Multipeer Connectivity "uses infrastructure Wi-Fi networks, peer-to-peer Wi-Fi, and Bluetooth personal area networks". PowerSync itself "syncs through the server, not peer-to-peer", and suggests a local server where that isn't acceptable | [Apple](https://developer.apple.com/documentation/multipeerconnectivity), [PowerSync](https://docs.powersync.com/resources/architecture-guides/offline-first-pos), read 19 Dec 2026 | A direct link can mirror a case to a second phone without touching sync (option D). React Native wrappers exist but are young; check them in the experiment |
| F22 | Apple's review rule 1.4.2: "Drug dosage calculators must come from the drug manufacturer, a hospital, university, health insurance company, pharmacy or other approved entity, or receive approval by the FDA or one of its international counterparts." | [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), read 19 Dec 2026 | A maximum-dose check can't ship in an App Store or external TestFlight build under Kyle's own name. Totals and mg per kg of a typed dose are sums, not a calculator of what to give; keep it that way (D9) |
| F23 | WHO lets the Surgical Safety Checklist be reproduced whole and unchanged. A modified one must drop the WHO logo and carry: "Based on the WHO Surgical Safety Checklist, © World Health Organization 2009. All rights reserved." Adapting it locally is encouraged | [WHO](https://www.who.int/teams/integrated-health-services/patient-safety/research/safe-surgery/tool-and-resources), read 19 Dec 2026 | Ours is an adaptation (three timed steps on a phone): no logo, that line on the info sheet (D17) |
| F24 | The Stanford Emergency Manual is under "a Creative Commons attribution-no commercial-no derivatives license"; contents may be altered only for local use or with explicit permission | [Stanford](https://emergencymanual.stanford.edu/use-disclaimer-copyright/), read 19 Dec 2026 | Offer the manual as its own unchanged PDF with attribution; don't rebuild it as app screens without asking them (D19) |
| F25 | Kyle: on these missions anesthesia isn't practised as in a modern hospital | Kyle, 19 Dec 2026 | Surgeon-led and local-only cases get equal weight (D3, D4) |
| F26 | The iPhone build is upright only; the iPad build turns sideways | `apps/mobile/ios/FajrEMR/Info.plist` (`UISupportedInterfaceOrientations`) | On a phone the paper page is its own view that scrolls sideways; on a tablet it is the sideways layout. Don't unlock rotation for the whole app for this |
| F27 | Published maximum doses for local anesthetics disagree. Lidocaine without epinephrine: 3 mg/kg (max 300 mg) in the LoAD Calc paper, 4.5 mg/kg (not over 300 mg) in one StatPearls table, 5 mg/kg in another StatPearls chapter. The LoAD Calc authors: most existing tools "may propose unsafe doses". "Local anesthetic toxicity is additive" | [LoAD Calc](https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/), [StatPearls table](https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/), [StatPearls, toxicity](https://www.ncbi.nlm.nih.gov/books/NBK499964/), read 19 Dec 2026 | The app can't hold one true table. The organization picks one, its source shows beside every number, and the check is off until then (D22) |

## Words on screen

Familiar terms, plainer where a phone needs it.

| Paper form | Epic | Cerner (Oracle Health) | Firstline, proposed |
| --- | --- | --- | --- |
| Pre-op box | Preprocedure navigator, Pre-Evaluation note, "Ready for Procedure" | Not read (its workbook wasn't fetched) | **Before**: Assessment, **Ready** |
| The grid | Intraprocedure Timeline, Anesthesia Toolkit | Medications, Vital Signs Graphing, Event Pane | **During**: Timeline |
| (none) | Macro | Macro (Execute / To Do) | **Template** |
| (none) | Quick Event, "File at time" | To Do list | **Next step**, **Earlier…** |
| Totals box | Totals | Cumulative amount | **Totals** |
| Recovery box | Postprocedure navigator, "Anesthesia Stop/Handoff" | Finalize, Stop Data | **After**: Handover, Recovery |
| (none) | Requirements | Deficiencies | **Missing** |
| Signature | "Sign Record" | Finalize, signatures | **Sign record** |

Epic and Cerner screen names come from hospital training sheets, not from the vendors' manuals,
which sit behind a login (02, top). Each hospital's build differs.

## Architecture decisions

| # | Decision | Reason | Rejected |
| --- | --- | --- | --- |
| D1 | One record per operation, a **case**, in three stages: Before, During, After, then Sign record | F1, F6 | A new note type: a note can't hold a timeline or sync entry by entry |
| D2 | One charting device per case at a time. The charting role passes by a **handover** entry. Other phones on the case read it, and may add surgical steps | F10, F11 | Two writers (option B above) |
| D3 | Starting a case asks how it is staffed: (1) anesthesia provider present, (2) surgeon-led with a watcher, (3) local only | Options table | One mode that hides who did what |
| D4 | Mode 2 asks "Who is watching the patient?" and wants a person other than the operating surgeon. That person charts on a simpler screen: the 5-minute round, "responds to voice?", doses the surgeon calls out | F9 | Letting the surgeon chart: sterile hands, and no standard supports it |
| D5 | A template sets up the case: the likely drugs as buttons, the order of steps, the reminders. It charts nothing by itself | F8 | Cerner's "Execute" lines, which write to the record when the macro runs |
| D6 | Vitals are entered as a round: one screen, a number pad, pulse, blood pressure, SpO2, then what the case's monitors add. The last reading shows as a grey hint, never as a filled value. A value outside the usual range warns and still saves, as vitals do today | F2, F12, `packages/shared/src/visits/vitals.ts` (`isOutsideRange`) | "Same as last" button: it produces the flat line hand charts are criticised for |
| D7 | The monitors in use are ticked at the start. A missing one is recorded with a reason, and the Missing list follows it | F3 | Fixed required fields: they would block every case without capnography |
| D8 | Every entry keeps when it happened, when it was typed, who typed it and on which device. A correction keeps the original, as visits and readings do (`entered_in_error`). After Sign record, changes are addenda | F10, 03 §8 | Editing in place |
| D9 | The first version records, adds up and counts time: totals per drug and fluid, mg per kg of a typed dose, time since the last round, since the spinal, since the tourniquet went up, and reminders for things not yet charted (antibiotic, a round overdue). No alarms from readings, no sound, and never a suggested dose. The one comparison with a limit is the local anesthetic check (D22) | F13, F20, F22 | Alarms on vital signs; any screen that proposes a dose |
| D10 | Readings during surgery get their own table, `case_readings`, with the same LOINC codes and units as `patient_observations` (decided by the lead, 19 Dec, replacing the first draft's "reuse `patient_observations`") | A 2-hour case is about 24 rounds. In `patient_observations` they would fill the Visits screens, ride in the `clinical_lists` bucket to every phone as visit data, and be sent to OpenEMR. A separate table keeps all three unchanged, and the shared codes keep a later FHIR mapping possible | Reusing `patient_observations` with a new category; one JSON blob per case |
| D11 | Anesthesia is a specialty, a care-team role and a provider type (anesthesiologist, nurse anesthetist, anesthetic officer, other doctor, surgeon) with an optional supervisor. The role opens the charts of patients on the theatre list. Whether it also becomes its own account type is open (Q7); the prototype doesn't need the answer | F5, F18 | Deciding the account type before the prototype has been tried |
| D12 | An organization setting turns the feature on. It is off by default, so each phase can merge. The prototype uses a switch on the phone instead (D20), until D21 replaces it | Phasing rules | A build flag |
| D13 | While a case is open on the charting device: the screen stays on, and in-app banners don't cover the screen | F14 | Sound from the phone: the monitor's tone must stay the loudest thing |
| D14 | The surgeon's procedure note reads the case's times and technique; the anesthesia record doesn't repeat the operation | 03 §6: no double entry | Two places to type the same times |
| D15 | A printable copy in the paper page's layout, from the web export. English first (Kyle, Q14) | F17 | A screenshot of the phone timeline |
| D16 | Two clearances, shown side by side: **Triage: cleared** and **Anesthesia: ready**. An admin setting says which a patient needs before surgery: triage only (today's behaviour, the default), anesthesia only, or both. The existing status "Pre-Op / Cleared" is set when the needed ones are in | Kyle, Q8: "multiple types of cleared", depending on the mission, with admin settings | One clearance that means different things on different missions |
| D17 | The WHO Surgical Safety Checklist is part of the case as three timed steps (before the anesthetic, before the cut, before the patient leaves), each with its items as ticks. An info button opens a sheet saying what it is and where it comes from | Kyle, Q10; F23 | Timestamps with no items |
| D18 | A controlled-drug log in the first version: per case and drug, how much was drawn up, how much was given (added up from the doses), how much was wasted, and who witnessed the waste. Which drugs count is a mark on the drug list | Kyle, Q13; 03 §7 | Tracking stock across the mission: that is a pharmacy system |
| D19 | The Stanford Emergency Manual is offered offline as its own unchanged PDF, with attribution, opened in the app's PDF viewer. Built 21 Dec 2026 without writing to Stanford first: its licence (CC BY-NC-ND 4.0, on its Publication Details page and on Stanford's download page) lets the manual be passed on unchanged, with credit, for non-commercial use, which is all the app does (Kyle, 21 Dec 2026). The file sits in its own folder, marked as not under the repository's Apache licence ([its README](../../../apps/mobile/src/assets/stanford-emergency-manual/README.md)); a test pins its SHA-256 | Kyle, Q12, Q21; F24 | Rebuilding its pages as app screens; a list of its events or a search over its text in the app (both would be derivatives, which the licence does not allow without asking) |
| D21 | A **Beta features** section in the admin dashboard (web and phone) lists features that are built but still being tried, each with an on/off switch for the organization. The anesthesia record is its first entry. The server tells clients what is on through the organization profile | Kyle, Q16: build it as fully as possible, with an admin section to switch beta features on | One hidden setting per feature; build flags |
| D22 | The local anesthetic limit check. An admin picks a limit table: one of the published ones the app carries, each shown with its source, or the organization's own. Until one is picked the check is off. With a table: every local anesthetic dose shows what has been given, mg per kg, the table's limit for this weight and the percent of it; a dose that would pass the limit asks "Save anyway?" and saves; two local anesthetics show their percents added. It uses the chart's weight as recorded and says what it doesn't adjust for. It never proposes a dose | Kyle, Q18: build it and deal with review if it comes up; he has hospital contacts. F22, F27; a trial found such a check cut overdoses from 79% to 12% of calculations (03 §7) | One built-in table presented as fact; blocking a dose |
| D20 | Before any server work: a prototype in the phone app behind a switch that is off by default, with its data kept on the phone only. It is what practitioners are shown | Kyle, Q1 and Q2: feedback on a build, not on a document | A separate mock-up tool; a 21-point sheet as the first contact |

## Data model

A sketch, not final names. No migration numbers here: generate them in the phase. The tables
as built, column by column, with the routes and the sync bucket, are in
[contract.md](contract.md).

| Table | Holds | Notes |
| --- | --- | --- |
| `anesthesia_assessments` | Before: ASA class and emergency mark, airway findings, fasting times, history as plus/minus items, plan, consent noted, ready or not, by whom | Allergies and weight are read from the chart, not copied. Weight shows the date it was measured |
| `surgical_cases` | Patient, visit, mission, hospital, operation, staffing mode, technique(s), template, monitors in use and reasons for missing ones, status (planned, running, recovery, signed), who is charting and on which device, signed by and when | One per operation. Linked to a `patient_encounters` row |
| `case_staff` | Case, person (a user, or a typed name for someone without an account), role (surgeon, anesthesia provider, supervisor, watcher, nurse), provider type, from, until | Handover closes one row and opens the next |
| `case_events` | Case, kind, happened at, entered at, detail, author, device, status, replaces | Kinds: anesthesia start, time-out, induction, airway placed, incision, tourniquet up and down, surgery end, airway out, handover, anesthesia end, complication, note, monitor waived |
| `case_doses` | Case, drug as typed and an optional code, strength, dose and unit, route, happened at, entered at, given by, called out by (mode 2), rate and stop time for a drip, status, replaces | No link to prescriptions |
| `case_fluids` | Case, kind (fluid in, blood product, blood loss, urine), volume, time, author, status | |
| `case_templates` | Name, technique, the steps in order, the drug buttons, the reminders, active or not | Per organization. Five starters, reviewed first (Q9) |
| `drug_list` | Drug, strengths stocked, usual unit and route, class (for colour), controlled or not | Per organization. A pick list, not a rulebook |
| `case_readings` | Case, code (LOINC), value, unit, parts for blood pressure, happened at, entered at, author, device, status, replaces | D10 |
| `org_feature_flags` | Feature key, on or off, who changed it, when | D21. Read by clients through the organization profile, not synced |
| `la_limit_tables` | Which table the organization uses (a published one by key, or its own rows: drug, with or without epinephrine, mg per kg, maximum mg), who picked it, when | D22 |
| `case_controlled_drugs` | Case, drug, amount drawn up, amount wasted, witness (a user or a typed name), when, author | The amount given is added up from `case_doses`, not typed twice (D18) |
| `case_checklist` | Case, which pause, the items ticked, who led it, when | D17 |
| A setting on the organization | Which clearances a patient needs before surgery | D16 |

Each new table has to be considered for every list below. Tick them off in the phase that adds
the table:

- [x] Drizzle schema and a generated migration listed in `_journal.json`
- [x] Baseline (`apps/web/db/baseline/schema.sql`)
- [x] Sync rules (`apps/powersync-server/config/sync-rules.yaml`): single-table SELECTs, no JOINs.
      Their own bucket, `anesthesia_record`
- [x] Phone schema (`apps/mobile/src/db/powerSyncSchema.ts`) and `UPLOAD_ROUTES`
      (`apps/mobile/src/services/powersync/uploadRoutes.ts`; its test fails if a synced table is missing).
      What to add is in [contract.md](contract.md), "What the phone changes"
- [x] Backup and restore (`apps/web/lib/backup/tables.ts`, `columnMaps.ts`): in server backups;
      not yet in the phone's own backup lists
- [x] Patient delete (goes with the patient), patient export (the data; the printed page is
      Phase 3), demo reset (wiped). Demo seed: the switch, on, and one signed sample case (Q23)
- [x] Account deletion: entries stay under the author's name
- [x] OpenEMR exchange: decide per table whether it is sent; by default it is not (see Coordinating with).
      None is sent

## Flows

### Mode 1: anesthesia provider beside the surgeon

```
Theatre list → open case → Before: assessment → Ready
  → pick template → tick monitors → Anesthesia start
  → loop: [5-minute round] [dose] [fluid] [Next step] …
       surgeon's phone, if online: watches; taps Incision / Tourniquet / Closure
  → Surgery end → Airway out → Handover to recovery → Anesthesia end
  → After: recovery readings, note on complications
  → Missing list empty or each gap explained → Sign record
```

### Mode 2: surgeon-led, with a watcher

```
Surgeon opens the case before scrubbing: assessment, plan, the drugs and doses he expects
  → "Who is watching the patient?" → names the watcher → hands over the device (or the
     watcher takes charting on their own phone)
Watcher's screen: big round button every 5 minutes (pulse, pressure, SpO2, responds to voice?)
  + the planned drugs as buttons → surgeon calls a dose → watcher taps it → screen shows it
     large → watcher reads it back → Confirm
After closing: surgeon reads the record, adds his note, signs. The watcher is named on it.
```

### Mode 3: local only

```
Open case → drug, strength, volume, site, time → running total in mg and mg per kg
  → optional readings → Sign record
```

### Handover between providers

```
Outgoing: Handover → the screen lists what is running (airway, lines, drips, last readings,
  open reminders) → picks the incoming person → incoming confirms on the same device or takes
  charting on their own → one event with both names and the time
```

### Late and missing entries

- An entry typed for an earlier time shows both times ("14:05, typed 14:31").
- After an emergency the record offers "Fill in what happened"; entries made then are marked late
  (01 §4a: gaps are completed once the situation permits).
- A round that was skipped stays a visible gap. Nothing fills it in.

## Screens

**Theatre list** (phone, tablet, web). Today's cases for the mission: patient, operation, status,
who is on it. Opens from patients with a surgery date today or by "Start a case" on a chart.

**Checklist.** The three pauses sit on the timeline as steps. Each opens its items; an info button
explains the checklist in two paragraphs and carries WHO's credit line (F23).

**Before.** One scroll: allergies and weight from the chart at the top, then ASA class, airway,
fasting, history as plus/minus chips, plan, consent, **Ready**. Reachable on web too, since
assessments often happen the day before at a desk.

**During, phone upright.** The "now" view:

```
┌────────────────────────────────────┐
│ M. Q. · 62 kg (weighed 2 days ago) │
│ Allergy: penicillin                │
│ Spinal · 0:42 since start          │
├────────────────────────────────────┤
│ trend strip: pressure ˅˄  pulse •  │
│ last 118/72 · 76 · SpO2 98         │
│ next round in 2:10                 │
├────────────────────────────────────┤
│ [ Round ]          [ Dose ]        │
│ [ Fluid / loss ]   [ Note ]        │
├────────────────────────────────────┤
│ NEXT: Incision          [Earlier…] │
└────────────────────────────────────┘
```

**During, the page** (a view that scrolls sideways on a phone, the sideways layout on a tablet; F26). The paper page: time across in 5-minute columns, drug
rows on top with totals at the right, the pressure-and-pulse graph in the middle, events below.
For now it is a view only; adding an entry by tapping a cell comes with Phase 2.

**Watcher's screen** (mode 2). The round button, the planned drugs, "Call for help" which logs a
time and nothing else, and the read-back step.

**Surgeon's view.** Read-only timeline plus the surgical steps as buttons. Says plainly when it
is not live ("last updated 14:02, this phone is offline").

**After.** Handover summary, recovery readings on a slower timer, pain and nausea, a short note,
then **Missing** and **Sign record**.

**Admin.** The on/off setting, templates, the drug list.

**Emergency manual** (phone). One button on the patient chart, as the first row of what scrolls
in the Info tab (above Demographics; in the chart's Dashboard layout, the first row of the
Patient Info sheet), and one in **Start here** in Settings. It is fixed nowhere: not at the top
of the record's own screens (Kyle, Q38) and not on the chart's Anesthesia record
bar, which sits between the chart's header and its tabs and stays in place while the chart
scrolls (Kyle, Q42: "Move it into the chart's Info tab, so it scrolls away with the page"). On
an open case the same button is the first row of what scrolls in the Now, Watcher, After and
Summary tabs, under the case's header and tabs, which stay, and it leaves the screen with the
tab's page; the Page tab has none (round 2, D15; Kyle, Q64: "if it is at the top of a case that
is fine, but I don't want it to be sticky"; seen on a large and a small iPhone, 28 Dec 2026). It
shows while the anesthesia record is on, to everyone who sees the bar. It opens Stanford's PDF
over the screen. Above the pages: whose manual it is, the edition, the
licence, and that it is not part of the record or its Beta review (D19).

What the screens deliberately can't do: warn about a dose, sound an alarm for a reading, chart
from a template without a tap, delete an entry, let two devices chart one case at once, or open
the emergency manual by themselves.

## Better than the hospital systems, for a mission

Things neither Epic nor Cerner needs to do, which a mission does:

- Runs on a phone, with no network (F7).
- "This monitor isn't here" is a normal answer (F3).
- The provider may be a nurse or an officer, with or without a supervisor (F5).
- Timers that matter in the field: since the spinal, since the last ketamine dose, tourniquet
  time (F20).
- The weight shows when it was measured; children on missions are often lighter than their age
  suggests (01 §2).
- The record stays with the patient after the team flies home, next to the Telegram follow-up,
  and the host hospital gets a page it can file (F17).
- A surgeon working without an anesthetist gets a record that says honestly who watched (F9).

## Edge cases

### People and roles

| Case | Handling | Phase |
| --- | --- | --- |
| The watcher has no account | Named by typed text on `case_staff`; charts on the surgeon's or another signed-in device. The record says whose sign-in was used, and while that person charts the case screen says whose name new entries carry, also after the app was restarted | 2 |
| The anesthesia provider changes mid-case | Handover entry; `case_staff` rows show who held it when | 4 |
| Two people try to chart one case | The second sees "Dr X is charting on another device" and may ask to take over; taking over offline is allowed and logged, and the server keeps both sets of entries with their devices if it happens | 4 |
| A nurse anesthetist signs in as "Doctor" | The provider type on the profile and the record says what they are (Q7) | 1 |
| An anesthesia provider is not on the patient's specialty | The anesthesia role or specialty opens charts on the theatre list (D11) | 1 |
| In a surgeon-led case the operating surgeon is named as the watcher | Allowed. Matched by account, or by name when typed; the record then says "No separate person watching" on the header and the summary | 0 |
| A monitor is not in use | The case can't start until each monitor has an answer; one that isn't in use takes a short reason, shown on the summary. Its fields are left out of the round | 0 |
| The organization asks for the anesthesia clearance, and a phone that has not been updated sets a patient to "Pre-Op / Cleared" | The server saves the phone's other changes and leaves the status as it was; the answer says which mark is missing, and the next sync puts the phone's list right. A client that asks (the web) is refused plainly and nothing is saved | 1 |
| Both clearances are asked for, so triage can't say "cleared" through the status before the assessment is in | Triage gives its own mark on the chart, with who and when; it can be taken back, and every change is kept. With any other setting the status says it, as before | 1 |
| The anesthesia feature is switched off while a clearance setting other than the default is saved | The setting is kept but not applied: the status works as it always did, and the profile carries no clearance field | 1 |
| A demo visitor tries to switch the anesthesia record off, or to change the clearance setting, the drug list or a template | Not offered: the switch is shown on and locked ("Always on in the demo."), and those three parts are shown without their controls. The server blocks the requests too, because one visitor would change the demo for everyone. Picking the limit table is allowed and goes back to "none picked" at the reset | 1 |
| The demo's visitor is a triage account with admin rights | It reads the sample case, prints it and picks the limit table. It cannot start a case or write an assessment: only Doctor accounts write the record, on a demo too. Kyle, 20 Dec 2026: the demo's sign-in page also offers **Enter as a doctor**, a seeded Doctor who is not an admin and can write the assessment (contract, "On a demo server") | 1 |
| A patient is taken straight to "Peri-Op / In Surgery" without being cleared first | Not asked about: only the step to "Pre-Op / Cleared" waits for the marks (open question for Kyle) | 1 |

### Time and sync

| Case | Handling | Phase |
| --- | --- | --- |
| The phone's clock is wrong | Each entry keeps device time; the server stores when it received it. On sync, a large gap between the two for a fresh entry is shown on the record | 2 |
| The phone dies mid-case | Entries are saved one by one as they are made. Another device takes over by handover; if the first never syncs, its entries are lost and the gap shows | 2 |
| The case is never signed | It stays "running" on the theatre list with its age; an admin can see unsigned cases | 3 |
| The surgeon's phone is offline | It shows the last state it has and says so | 4 |
| 5-minute readings flood the visit screens and every phone | A 2-hour case is about 24 rounds. Keep them out of the Visits card; measure sync size in Phase 0 | 0, 2 |
| A round typed by hand lands 5 to 6 minutes after the last | A stretch counts as "no round" on the Missing list only past 6 minutes (5 plus 1 of grace) | 0 |
| An entry is back-timed to before the case began | "Earlier…" on a step stops at the anesthesia start; no entry can be timed in the future | 0 |
| Local only: nobody is doing rounds | No round countdown, no "round overdue" and no round gaps on the Missing list in that mode; rounds can still be charted | 0 |
| An entry typed before the case was signed reaches the server after the signature | Accepted as a normal entry: a phone sends the signature before that case's entries. Only an entry typed after the signature needs the addendum mark | 1 |
| A correction reaches the server before the entry it corrects | Both are kept; the corrected entry is marked entered in error when it arrives | 1 |
| The same entry is sent twice | Stored once. The second send changes nothing, whatever it carries | 1 |
| Entries typed by one account are sent after another account signed in on that phone | They keep their author; the record also keeps which account sent them | 1 |
| The feature is switched off while a phone still holds entries it hasn't sent | The server refuses them plainly until the feature is on again; nothing already stored is removed. The phone asks once, not in a loop: it keeps each refused entry on the case, marked "Not on the server", says why on the Summary, and offers "Send again" once the feature is on | 1, 2 |
| A case names a visit or mission the server doesn't have | The case is stored without that link | 1 |

### The record

| Case | Handling | Phase |
| --- | --- | --- |
| A dose was charted by mistake | Struck through, kept, with who and when (D8) | 2 |
| A dose with no weight on the chart | Saves; mg per kg is blank; "no weight" joins the Missing list | 2 |
| Limit check, no weight on the chart | No per-kg check; the screen says "No weight: only the table's maximum in mg is checked" | 0 |
| A corrected assessment says "not ready" after an earlier one said "Ready" | The newest one that is not struck decides: "Anesthesia: ready" goes away, the earlier one stays on the chart struck through | 1 |
| A case longer than one sheet of paper holds columns for | The printed page is first drawn a little smaller; beyond that the columns continue on a second stretch below the first, each with the whole case's totals | 3 |
| A reading beyond the graph's scale of 20 to 200 | The mark is pinned to the edge of the graph with its number beside it, in the same colour as every other mark | 3 |
| An organization saves its own drug list or templates | Its own rows replace the built-in drafts; the screen says which is in use. A row that is switched off is no longer offered; records already charted keep its name | 2 |
| An organization's own drug list has no drug marked as an antibiotic, while a template in use has the antibiotic reminder | The reminder and its Missing line can't clear. The web admin's drug list card says so in one line; no drug is marked for the admin | 3 |
| An admin saves the limit-table choice without changing it, or picks "Our own table" with no complete row | Nothing is saved: Save is off and the screen says why. On the phone a tap on a choice saves nothing; Save asks once more, with the table's source in view | 2 |
| Limit check, a drug that is not in the chosen table | No check. A local anesthetic that another published table lists (bupivacaine under LoAD Calc) gets one sentence on the dose form, the read-back and the check's block: "The limit table in use has no row for bupivacaine. This dose is not checked." Any other drug gets no message | 0 |
| Limit check, two local anesthetics in one case | Each one's percent of its limit, and "Together: N% (percentages added)"; the question before saving is also asked when only the total passes 100% | 0 |
| Limit check, some doses with epinephrine and some without | Each dose counts against the limit for its own kind and the shares are added; both limits are shown | 0 |
| Limit check, a table drug charted in ml or another unit with no strength | Not counted; the check says how many doses were left out. Entering a volume and a strength gives mg | 0 |
| Limit check, the team's own table gives only mg per kg and the chart has no weight | No limit can be worked out; the check says so and asks nothing | 0 |
| Limit check, heavy (spinal) bupivacaine | Counted as bupivacaine (to confirm with a practitioner) | 0 |
| A dose would pass the limit | One question, "Save anyway?"; it saves on confirm. Nothing is refused, and a struck dose stops counting | 0 |
| Units | Doses keep the unit typed. No conversion between mg and micrograms by the app | 2 |
| Drug not on the list | Free text allowed | 2 |
| An emergency: no time to chart | "Fill in what happened" afterwards, entries marked late | 2 |
| The patient has two operations | Two cases, each with its own record | 1 |
| The case is cancelled after induction | Ends with a cancelled event and a reason; still signed | 3 |
| A reading is far outside the graph's scale (20 to 200) | Its mark is pinned to the edge of the graph and the number is written beside it | 0 |
| The same drug is charted in two units | Two totals, one per unit. Nothing is converted or added across units | 0 |
| A struck entry | Stays on the record with who struck it and when; no longer counts in totals, timers, the page or the Missing list. A signed case can't be struck | 0 |
| A step doesn't apply (no tourniquet) | "Skip" moves Next step on; the summary lists what was skipped. A skipped step can still be charted from "Other step…" | 0 |
| The tourniquet goes up a second time | "Other step…" offers Tourniquet up again once it is down; the timer runs only while it is up | 0 |
| The Beta feature is switched off while a case screen is open | Once the phone has asked the server (on start or on coming to the front, at most every 5 minutes), the screen shows one sentence and a way back. The case is there again when the feature is switched on | 2 |
| An entry reaches a record that was signed meanwhile on another device | The server refuses it. The phone keeps it, marked "Not saved on the server", shows the server's sentence, and offers "Send as a late entry" | 3 |
| The server says it does not know the case or patient of an entry | Tried again a few times while that case or patient is still being sent in the same batch; after that kept on the phone like any other refusal, with "Send again" | 2 |

### Phone in theatre

| Case | Handling | Phase |
| --- | --- | --- |
| Screen locks every 30 seconds | Keep-awake while a case is open on the charting device (a native change, so an app release) | 2 |
| A call or message arrives | In-app banners are held back during a case; the phone's own Do Not Disturb is the user's to set, and the screen says so once | 2 |
| Gloves, a sterile bag over the phone | Large targets, no swipes needed for the core actions, nothing that needs a long press | 2 |
| Very large text size | Forms wrap and scroll; the number pad stays on screen and "Next field" brings the next field into view. The page's grid grows only a little so its rows and columns keep lining up | 0 |
| Battery | The case screen shows battery level; below a threshold it suggests plugging in | 2 |
| Android's Back button or gesture while a form is open, or with a note typed on the After tab | It closes the form, never the case under it, and asks first once something was entered ("Keep editing" or "Close without saving"). With nothing unsaved, Back does what it always does. On "Read it back" it only steps back to the dose form, where the dose is still typed, and asks nothing | 2 |
| A small phone: the number pad's lower keys half out of sight above Save | The pad of the dose form (also when a struck dose is replaced) and of the fluid form is part of the form's footer, like the round's: whole, in the same place at every scroll position, above the button that saves. Only the fields above it scroll. A key press scrolls the number being typed into sight; so does a Save that is refused, with the reason right above the number. While the system keyboard is up for a text field, the pad gives its room to that field | 2 |
| A note half typed on the After tab, then a round is charted or another tab is looked at | The typed note and its "Any complication?" answer are still there afterwards. They go when the note is saved or the case is left (Android's Back asks first) | 2 |

## Phases

One phase per branch. Each ends with something a person can see.

### Phase 0: a prototype to show people

Phone only. No server, schema or sync change. Data stays on the phone.

- [x] A switch in the app's settings, off by default, that shows the prototype
- [x] Start a case on a patient in each of the three modes: who is on it, who is watching,
      template, monitors
- [x] During, upright: rounds on a number pad, doses, fluids and losses, notes, Next step and
      Earlier…, timers, reminders, the checklist's three pauses
- [x] During, the page: the paper layout (F26). A view only: tapping a cell does not add an entry yet
- [x] The watcher's screen with read-back
- [x] A summary with the Missing list and a pretend Sign record
- [x] Totals and mg per kg. No preset or suggested doses
- [x] A local anesthetic limit check, off until a clinician chooses the table of limits (Kyle's
      decision on Q18): two published tables shown with their sources, or the team's own; mg, mg
      per kg, the limit for this weight and the percent of it; asks before a dose that passes the
      limit and still saves. See [prototype.md](prototype.md)
- [x] Screen stays on during a case, if it can be done without a new native module; else note it.
      Noted: it can't. No module in the app can hold the screen on, so it waits for Phase 2
- [ ] Show it to the anesthesiology resident Kyle knows, with at most five questions (the long
      sheet in `research/04` stays as a reference, not something to send)
- [ ] Measure for Phase 2: sync size and Visits behaviour with 24 rounds per case, in a scratch database

**Done when:** a 30-minute pretend case can be charted in each mode in the simulator and on a
phone in airplane mode, and a practitioner has tried it and their comments are in this folder.

How to turn it on, a walk-through to give a practitioner, and what was checked:
[prototype.md](prototype.md).

### Phase 1: roles, the case, Before

- [ ] Specialty, care-team role, provider type; the access rule (D11)
- [ ] The **Beta features** admin section and `org_feature_flags` (D21)
- [ ] `surgical_cases`, `case_staff`, `anesthesia_assessments`
- [x] The organization setting that turns the feature on, and the one for clearances (D16)
- [ ] Theatre list and the Before screen on web and phone, offline on the phone
  - [x] Web: the assessment form on the chart, with corrections that keep the original
- [ ] User docs for it, in `apps/docs`, in this phase

**Done when:** with the setting on, an anesthesia provider can open a patient outside their
specialty from the theatre list, complete an assessment offline, and it shows on the web chart
after sync.

### Phase 2: During, on one device

- [ ] `case_events`, `case_doses`, `case_fluids`, templates, the drug list, the new reading codes
- [x] The "now" view, the grid, rounds, doses, fluids, Next step, Earlier…, reminders, timers
- [x] The three staffing modes, including the watcher's screen and read-back
- [ ] Keep-awake and quiet mode (needs an app release)
- [x] Corrections that keep the original
- [x] The checklist's three pauses with the info sheet (D17)

**Done when:** a 2-hour case can be charted on one phone in airplane mode in each of the three
modes, and after sync the web shows the same timeline.

### Phase 3: After, sign, print

- [x] Handover to recovery, recovery readings, the short note (phone: the After tab)
- [x] Missing list and Sign record; addenda after signing (phone)
- [x] The printable page from the web export (Print on a case in the web chart; the record is
      not yet part of the patient export's printed pages)
- [x] Procedure note reads the case's times and technique (D14). Carried by
      [round 2](round-2/README.md): **Fill from the case** in a Procedure note, on the web (its
      Phase 1) and on the phone (its Phase 2)
- [x] The controlled-drug log; an unrecorded waste joins the Missing list (D18) (phone)
- [x] The emergency manual as an offline PDF (D19) (phone: "Emergency manual" as the first row
      of the chart's Info tab, Q42; Stanford's file unchanged, with its credit above the pages)
- [x] The emergency manual in an anesthesia onboarding (Q38) (phone: **Start here** at the top
      of Settings, for Doctor accounts while the record is on: the record's first steps and the
      Emergency manual, opened with the same viewer; phase E1 of
      `docs/features/specialties-and-demo-entry/`)
- [ ] Start here by field instead of for every Doctor account, once accounts carry the
      Anesthesia specialty (the same plan, T5). The chart's button is not narrowed (its D18)

**Done when:** a signed case prints as one page a paper-chart user can read without a legend.

### Phase 4: the second device

- [ ] Surgeon's live view and step buttons
- [x] Handover of charting between devices and between providers (phone)
- [x] "Someone else is charting" and take-over (phone)
- [ ] The clock check on sync
- [ ] Experiment: a direct link between two iPhones with no network (option D): pair by a code on
      the charting phone, mirror the case, send step taps back. Written result before building

**Done when:** with both phones online, a step tapped on the surgeon's phone shows on the charting
device's timeline, and with the surgeon's phone offline the case still completes.

### Phase 5: less typing (each an experiment first)

Kyle wants all three tried (Q11). In this order, cheapest first:

- [ ] Voice entry with read-back, built on the hands-free dictation. Carried by round 2's
      [Phase 12](round-2/phases/12-voice-experiment.md), an experiment; not built
- [ ] Reading the monitor with the camera, each value confirmed by a tap
- [ ] A Bluetooth oximeter or cuff (needs a device to test with: Q20)

**Done when:** each has a written result from the experiment, and only what a practitioner found
faster than tapping is built.

### Phase 6: more calculation, once there is a route through the rules

The local anesthetic check is already in (D22). What is left here needs more than Kyle's
decision: Apple's rule for dosage calculators (F22) and the device rules (F13) apply to a build
that goes to the App Store or to external testers.

- [ ] Find the route: an approved entity to publish under (a hospital or university partner), or
      regulatory advice on clearance. Kyle has hospital contacts for this
- [ ] A per-patient emergency sheet with doses by weight
- [ ] Reminders driven by readings, if the advice allows any

**Done when:** it is written down who the publishing entity is or what clearance is needed, and
which of these the app may offer under it.

## Decisions from Kyle

From the survey board, 19 Dec 2026.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Who can you ask? | He knows an anesthesiology resident who could go over parts. He is prototyping: put the work on a branch, maybe a TestFlight build, and get feedback on that, not on a 21-point sheet |
| Q2 | What comes first? | A tappable version to show practitioners. Read with Q1: built in the app itself (D20) |
| Q3 | One phone or two? | One charting device, a second that watches and taps steps. It must still work with one phone. He asked whether two phones could link over Bluetooth or a personal network offline: yes, see options D and E |
| Q4 | Surgeon-led with nobody else to watch? | Let the case start; the record says so. These missions don't practise anesthesia as a modern hospital does (F25) |
| Q5 | Phone or tablet? | Phone first; the tablet layout is a welcome extra |
| Q6 | Sums, limits, alarms? | Record, totals, timers and reminders for now. He is fine with going into medical-device territory later and can ask physicians, without wearing out their goodwill |
| Q8 | Who sets "Cleared"? | More than one kind of clearance, depending on the mission, with admin settings (D16) |
| Q9 | Templates | Five starters, checked by a practitioner, editable by admins |
| Q10 | WHO checklist in the case? | Yes, with an info button that opens a sheet explaining it (D17) |
| Q11 | Which less-typing idea first? | Try all three |
| Q12 | Emergency checklists? | Bundle them offline if the licence allows (D19, F24) |
| Q13 | Controlled-drug log? | Yes, in the first version (D18) |
| Q14 | Language of the printed copy | English first |
| Q15 | Commit these docs? | Commit and push the branch `anesthesia-plan`, no merge |
| Q7 | Accounts for anesthesia staff? | A Doctor account with an Anesthesia specialty and a provider type; a helper without an account is named in text |
| Q16 | How much should the prototype cover? | "Build this as full fledge as possible", with a section in the admin dashboard to switch beta features on (D21). He expects new database tables to be the harder part |
| Q17 | Two phones with no internet? | A direct phone link as an experiment for the theatre; the on-site server as a separate, later plan |
| Q18 | Dose maths? | Build the maximum-dose check in openly; he has hospital contacts if review asks (D22) |
| Q19 | TestFlight? | Ask right before; internal testers first |
| Q20 | Which Bluetooth device to test with? | Decide when that experiment starts |
| Q21 | Write to Stanford? | First: yes, the lead drafts the email for Kyle to send. On 21 Dec 2026, after reading the licence: "it doesn't look like we need permission to include it if we are not adjusting it", so the manual is included unchanged with credit, without waiting for an answer from Stanford (D19) |
| Q22 | TestFlight for internal testers? | Wait until the server side is in, then one build with everything |
| Q23 | The record on the public demo? | Switch it on for the demo now |
| Q37 | Ship the emergency manual, given its non-commercial licence? | Ship it in the free builds, with the note in `NOTICE` and the folder's README as written |
| Q38 | Where does the Emergency manual button sit? | On patient charts for anesthesia staff, not fixed at the top of the record's screens, and in an anesthesia onboarding. Built: the chart's Anesthesia record bar, for whoever sees that bar, and **Start here** in the phone's Settings for Doctor accounts while the record is on (22 Dec 2026). Showing Start here by field waits for the specialties work; the chart's button stays for everyone who sees the bar (that plan's D18) |
| Q42 | The chart's Anesthesia record bar does not scroll: is it the right place for the Emergency manual button? | "Move it into the chart's Info tab, so it scrolls away with the page." Built 22 Dec 2026: the first row of the Info tab's scrolling content, same button, viewer and credit; the bar is as it was before the manual; Start here keeps its entry |
| Q39 | A courtesy note to Stanford? | Yes; the lead drafts it, Kyle sends it when the app is published on the stores |
| 20 Dec | Docs | Write user docs for the record and mark it Beta everywhere until an anesthesiologist has looked it over. The orthopedic workflow was looked over by a practicing orthopedic surgeon and is not beta |

## Open questions

None open. New ones go on the survey page, board **Anesthesia workflow**:
https://questions.testing.firstline.care/b/anesthesia, and in this table with a default.

| # | Question | Default |
| --- | --- | --- |

## Rules for agents working on this

- pnpm 8, Node 22. Conventional Commits.
- Drizzle migrations are generated (`pnpm --filter web db:generate`), never hand-written, and
  must appear in `_journal.json`. Run `db:check-pending`.
- Sync rules: single-table SELECTs, no JOINs, no ORDER BY or LIMIT.
- The phone runs Hermes: no `AbortSignal.timeout()`, no `Buffer.from` on typed arrays.
- Checks that exist: `check-types` and `test` in `apps/web` and `apps/mobile`, `test` in
  `packages/shared`, and `node apps/docs/scripts/code-refs.mjs` after moving files.
- User docs describe only what is built; write them in the phase that ships it.
- **Nothing in the app may propose a dose or raise an alarm from a reading.** The only comparison
  with a limit is the local anesthetic check as D22 describes it. If a task seems to need more,
  stop and add a question.
- Clinical wording on screen is reviewed by a practitioner before release. Don't copy ASA's lists.
- A new edge case goes into the tables above in the same branch that handles it.
- Rebase on `main` before each phase.

## Coordinating with

- **OpenEMR compatibility** (`docs/features/openemr-compatibility/`): visits and readings are sent
  to OpenEMR as FHIR. Readings taken during surgery must not go out by default (24 rounds a case),
  and the new tables are Firstline-only at first. The HL7 guide for anesthesia records is still a
  draft (02 §7).
- **Specialties per instance** (roadmap): if that lands first, Anesthesiology becomes a setting,
  not an addition to the fixed list in `packages/shared/src/constants/doctor-specialties.ts`.
- **Account deletion** (`docs/features/account-deletion-plan.md`): case entries stay under the
  author's name.
- **Demo mode**: new tables need seed rows and a place in the reset.

## Tracking

| Phase | Status |
| --- | --- |
| Research | Done, 19 Dec 2026 |
| 0 A prototype to show people | Built and charted in the simulator in all three modes, with the local anesthetic limit check, 19 Dec 2026, branch `anesthesia-prototype`. Not yet tried on a phone or shown to a practitioner |
| 1 Roles, the case, Before | Server side built and checked locally, 19 Dec 2026, branch `anesthesia-server`: tables, the sync bucket, routes with their rules, and the Beta features section on the web ([contract.md](contract.md)). Web, 20 Dec 2026, branch `anesthesia-web`: the two clearances with their organization setting (D16) and the assessment form on the chart. The record is marked "Beta" on the web until an anesthesiologist has reviewed it, and a demo server has it on for every visitor with the switch locked and one signed sample case ([contract.md](contract.md), "Beta mark, and the record on a demo server"). Not built: the anesthesia role and provider type on accounts (D11), the theatre list, the assessment screen on the phone |
| 2 During, one device | Phone: built and charted in the simulator against a local server in all three modes, 20 Dec 2026, branch `anesthesia-phone`: the record on the synced tables behind the Beta feature, refusals kept on the phone, who is charting with take-over and handover, the limit table from the server, and the phone admin's Beta features section ([prototype.md](prototype.md)). Not built: keep-awake and quiet mode. Not yet tried on a phone or by a practitioner |
| 3 After, sign, print | Web, built and checked locally, 20 Dec 2026, branch `anesthesia-web`: the record on the chart with the page in the paper layout, Print for one case, and the admin lists (limit table, drugs, templates). Not built on the web: the record inside the patient export's printed pages. Phone: After tab, note, Sign record and late notes built and checked on the simulator, 20 Dec 2026 |
| 4 Second device | Not started |
| 5 Less typing | Not started |
| 6 More calculation | The local anesthetic check is built (D22); the rest waits for a route through the rules |

Branches: `anesthesia` was merged into `main` on 20 Dec 2026. `anesthesia-next` collects checked follow-ups.

**Checked on a device:** the iPhone simulator (all three modes, against a local server), and a real
Android phone on 20 Dec 2026 (three signed cases, offline entries, the app killed mid-case). The
number pad's place in the footer of the dose and fluid forms was seen on a small iPhone in the
simulator only, not on Android and not on a large iPhone. The phone fixes of 20 Dec 2026 and the
demo's doctor entry were seen on the iPhone simulator against a local server and a local demo. The
Android start-up crash fix and the record's forms were seen on an Android emulator. The emergency
manual (D19) was seen on the iPhone simulator on 21 Dec 2026, on a large and a small iPhone, light
and dark, and with the server stopped and sync cut after a cold start. It was not seen on Android.
**Start here** was seen on the iPhone simulator on 22 Dec 2026, on a large and a small iPhone; on
the large one also dark, with the server stopped and sync cut after a cold start, and with the
record switched off (no row). Not on Android. The **Emergency manual** button in the chart's Info
tab (Q42) was seen on the iPhone simulator on 22 Dec 2026, on a large and a small iPhone, light and
dark, as a clinician and as the demo's admin: the bar without it, the button scrolling away with
the page, the manual opened from it, and the same from the Patient Info sheet of the chart's
Dashboard layout (large iPhone only). Not on Android, and not with the record switched off (tests).

**Next task:** a practitioner tries it with the five questions in [prototype.md](prototype.md) and
the list below. Until then the feature stays Beta.

### For the anesthesiologist who reviews it

Things the build decided by default and a clinician should confirm or change:

- Which drugs the built-in list marks as controlled: ketamine, morphine and fentanyl today.
  Midazolam and diazepam are not marked. The web's built-in drug list marks none.
- Rounds in recovery are due every 15 minutes.
- After "Anesthesia end" the phone stays on the Now tab and adds the After tab.
- When a person without an account charts on someone's sign-in, the signature is the account's name.
- A patient can go from Not Cleared straight to "Peri-Op / In Surgery" without the two marks; only
  the step to "Pre-Op / Cleared" waits for them.
- Who may give the triage mark: triage, coordinator and evacuation accounts and admins.
- The wording of the assessment (class, airway, fasting, history) is our own.
- The templates, their step order and their drug buttons are drafts.
- The LoAD Calc table has no bupivacaine row, as its source prints, so a bupivacaine dose gets no
  check under that table. The phone says so on the dose form, the read-back and the check's block.
  It says it only for drugs a published table lists; other local anesthetics are not known to it.
- The docs screenshots show a made-up record with made-up doses.

Two questions Kyle raised on 21 Dec 2026 (board Q35) that the plan for marking a patient
"Anesthesia wanted" leaves open
([specialties-and-demo-entry](../specialties-and-demo-entry/README.md)); nothing is built for
either:

- Anesthesia is wanted for a patient and no anesthesia provider is available. What should the
  surgeon and triage see or do beyond the request staying "Not answered yet"? Does surgeon-led
  with a watcher count as an answer?
- Anesthesia is wanted and the drugs asked for are not available. Is the existing "Request for
  Unavailable Medications" the right place for that, or does the request need a state of its own?

### Known and not fixed

- The emergency manual on Android was seen on an emulator (API 37) on 22 Dec 2026, not on a real
  phone: the copy out of the app's resources into the cache (5 MB, once, the same bytes as the
  committed file), the credit, Contents, scrolling, zoom, Back, and opening with no connection.
- **On Android the links inside the manual do nothing.** Its contents page and tabs are links
  that keep their target in an action, and the PDF library used on Android follows only links
  with a direct destination. A reader scrolls, or uses **Contents** to go back to page 1. On the
  iPhone the links work. Fixing it needs another PDF viewer on Android.
- The check of the cache copy compares its size only; a damaged copy of the right size would not
  be replaced.
- The **Emergency manual** button was first built at the top of every screen of the record and
  seen there. It was then taken off those screens (Q38) and left on the chart's bar. Both were
  looked at again on the iPhone simulator on 22 Dec: the record's screens show the Beta line
  alone. The button then moved from the chart's bar, which does not scroll, into the chart's
  Info tab (Q42).
- From an open case the manual is two or three steps away: back to the chart, the Info tab if
  another tab is open, then the button. On a chart that is scrolled down, scroll back up first.
- In the chart's Dashboard layout the button is inside the Patient Info sheet, one tap further
  than in the Tabs layout. The dashboard's own page has no button.
- A demo visitor who comes in with **Enter the demo** is the admin, who can read the record but
  not chart it. Charting needs **Enter as a doctor**. In the phone app **Try the demo** goes
  straight in as the admin; the doctor entry is on the demo's sign-in screen (after **Log out**
  on Profile, or **Sign in with an account instead** and then **Back to the demo**).
- Android: the number pad above Save, Back in every form of the record and the phone fixes of
  20 Dec 2026 were looked at on an Android emulator (API 37), not on a real phone. An emulator
  does not show the edge-swipe Back gesture, other keyboards, a display cutout or real touch.
- Android, outside the record: when Android re-creates the app's screen (the app was ended in the
  background, "Don't keep activities", a language or bold-text change) the app no longer closes,
  but it comes back on Home: the open screen and any typed, unsaved text are gone. Nothing saved is
  lost. A font-size or display-size change keeps the open form. Seen on an emulator only.
