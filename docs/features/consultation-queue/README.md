# Consultation queue: work that waits, for ongoing services

Status: plan only, nothing built. Written 28 Dec 2026 on `docs/programs-round2` from `main` at
20590529. Paths are from the repository root.

## Goal

Kyle (programs board, PRG4):

> I do... think a queue of this sort would be good especially for triage. [...] I am excited to
> show the client how medgemma can work here to help ease their queue. But.. I want to make it so
> that the med Gemma processed patients still have to get approved by someone in triage first.
> just an augmented/help is what I am thinking, but then every org may not be interested at all in
> such a routing llm and I want to let them plan their own queue and queue logic too.

So: for an ongoing service (telehealth, prescriptions; a "program",
[programs plan](../programs/README.md)), a queue of consultation requests that triage reviews and
routes, clinicians take and finish, and admins tune with simple rules. MedGemma may suggest; a
triage person always decides.

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The patient dashboard lists **patients**, newest first, with a status, a priority and a specialty; picking the specialty notifies its clinicians | `apps/web/components/patient-dashboard/`, `apps/docs/content/docs/clinicians/triage.mdx`, `apps/web/app/api/user/send-specialty-notification/route.ts` | Good for one episode per patient; a telehealth patient asks many times (refills, results, new problems). The queue holds **requests**, many per patient |
| F2 | Patient statuses are surgical: Pre-Op / Not Cleared … Post-Op / Discharged | `packages/shared/src/patient/enums.ts` (`PATIENT_STATUS_VALUES`) | A request needs its own states; the patient's status stays as it is |
| F3 | New Telegram patients fill an intake form; triage gets a **New Patient Registration** notice | `apps/web/app/api/telegram-intake-form/[token]/`, `apps/web/utils/notifications/triageNotification.ts` | The first request of a new patient comes from here |
| F4 | Priorities: Not Selected, Routine, Moderate, Urgent, Emergency | `PATIENT_PRIORITY_VALUES` in `packages/shared/src/patient/enums.ts` | Reused for requests, so triage sees the same words |
| F5 | Visits have a virtual class (`VR`) and can link a video call; prescriptions are `rx_orders` with a patient link | `apps/web/db/schema/encounters.ts`, `apps/web/db/schema/patients.ts` | Finishing a request writes a visit and may link a prescription; no new clinical record |
| F6 | "Ask who can take this" on My cases is a pull model: the first clinician to answer takes the place | `apps/web/lib/my-cases/calls.ts` | The same idea fits "take from the queue" |
| F7 | MedGemma's triage request suggests up to three specialties from the organisation's list, in batches, and a person uses or ignores them | [`docs/features/medgemma/triage-specialty.md`](../medgemma/triage-specialty.md) | The queue's triage step shows it; not repeated here |
| F8 | Time off and working hours are planned | [`docs/features/availability/`](../availability/README.md) | Routing can skip people who are away |
| F9 | Programs are mission rows with `kind = 'program'` | [`docs/features/programs/`](../programs/README.md) | Each queue belongs to a program (a mission id) |

## How such services run queues (short, cited)

- **NHS England's modern general practice**: every contact, phone or online, goes through **one
  workflow**: structured information first, then "assess and prioritise need safely and fairly"
  and allocate "to the right healthcare professional or service, in the appropriate time frame",
  "moving away from a 'first come first served approach'"; record the allocation decision
  ([NHS England, modern general practice model](https://www.england.nhs.uk/gp/national-general-practice-improvement-programme/modern-general-practice-model/);
  [How to improve care navigation](https://www.england.nhs.uk/long-read/how-to-improve-care-navigation-in-general-practice-2/)).
- **MSF telemedicine**: a coordinator reads each case and allocates it to a specialist, and
  re-allocates if there's no answer; target 24 hours, 2023 median first answer 9 hours
  ([MSF, seven years](https://pmc.ncbi.nlm.nih.gov/articles/PMC6292825/);
  [MSF annual report 2023](https://www.aerzte-ohne-grenzen.de/sites/default/files/2024-05/MSF_AnnualReport2023_EN_FINAL.pdf)).
- **Asynchronous telehealth**: one shared queue routed by who may treat, then urgency, with red
  flags first; per-clinician queues leave one idle while another backs up
  ([Lithos Health](https://www.lithoshealth.com/journal/clinician-capacity-planning-async-telehealth);
  [Fuse Health](https://www.fusehealth.com/blogs/asynchronous-telehealth-state-rules-and-workflow)).
- **Time targets by urgency**: emergency triage scales give each category a time to be seen (the
  Manchester Triage System: immediate, 10, 60, 120, 240 minutes)
  ([BMJ Open, appendix](https://bmjopen.bmj.com/content/bmjopen/9/8/e026599/DC1/embed/inline-supplementary-material-1.pdf?download=true)).
  A remote service works in hours, not minutes, but the idea of a target per priority carries over.
- **Gaza today**: UNRWA's remote medical officers handle about 43 consultations each a day,
  coordinated over WhatsApp
  ([UNRWA 2025](https://www.un.org/unispal/sites/default/files/2026/07/signed-hd_annual_report_2025_final_version-compressed.pdf)).

So: one queue per service, a person triages every request, order by need (not arrival), route to
the right people, a target time per priority, and record each decision.

## Outcome we want

- A new request (a new patient from Telegram, or staff adding one for a known patient) lands in
  **To triage**.
- A triage person sets priority and specialty (seeing MedGemma's suggestion if the organisation
  uses it) and routes it; it moves to that specialty's **Waiting** list.
- A clinician of that specialty takes it, consults (message, call, video), records the outcome
  (advice, prescription, referral, visit booked) and finishes it.
- Everyone sees how long each request has waited against its target; overdue ones stand out.
- An admin sets the queue's rules per program, from a few choices, without code.

## Non-goals

- Appointment booking and calendars for patients.
- Pharmacy dispensing, stock, delivery, billing.
- Rules written as code or scripts by organisations.
- MedGemma routing anything by itself.
- Replacing the patient dashboard for mission work.

## Architecture decisions

**D1. A request is its own row; a patient can have many.** `consult_requests`: patient, program,
source, reason, priority, specialty, state, who holds it, due time, outcome. The patient's own
status (F2) is untouched. *Rejected:* using the patient dashboard rows (one per patient, F1);
using visits (a visit is the record of care, made when the request is done, F5).

**D2. Every request passes a triage person** (Kyle). Nothing reaches a specialty list until a
person with triage rights has set its priority and specialty and pressed **Route**. MedGemma's
suggestion (F7) shows in that step and is used only when the person picks it.

**D3. States are few and fixed.**

| State | Meaning | Who moves it on |
| --- | --- | --- |
| `to_triage` | New, not yet looked at by a person | Triage |
| `waiting` | Routed: priority and specialty set, in that specialty's list | A clinician takes it, or triage assigns it |
| `taken` | A named clinician holds it | That clinician (done, or give back); triage (reassign) |
| `done` | Finished with an outcome | — (reopen by triage or the clinician within 7 days) |
| `closed` | Ended without care: duplicate, patient unreachable, sent elsewhere | Triage, with a reason |

A clinician can **send back to triage** (wrong specialty); triage can **ask the patient** for more
information without changing state (a note on the request and a message in the chat).

**D4. Queue rules are settings, not code.** Per program, an admin picks:

| Rule | Choices | Default |
| --- | --- | --- |
| Order in a list | Priority, then waiting time · Due time · Waiting time only | Priority, then waiting time |
| Routing | By specialty · One shared list for all clinicians | By specialty |
| Taking | Clinicians take from their list · Triage assigns · Both | Both |
| Same clinician again | Prefer the clinician who last saw the patient (shown first, still in the list) · Off | Prefer |
| Targets | A time per priority, or off | Urgent 4 h, Moderate 24 h, Routine 72 h (CQ4) |
| Emergency | Shown as "not for this service: tell the patient where to go", with the organisation's text | On |
| Who may triage | Triage accounts and admins · plus named people | Triage accounts and admins |

Kyle's "let them plan their own queue": these choices cover the shapes in the research (shared vs
routed, push vs pull, targets). New choices are added as settings when a client needs them.

**D5. One list screen, three views.** **To triage**, **Waiting** (by specialty) and **Mine**, on
web and phone, each row with initials, reason, priority, specialty, waiting time and due mark.
Opening a request opens a side panel with the chart summary, the chat, and the actions. The
patient dashboard stays for mission work; a program's dashboard gains a "requests" count per
patient that opens the queue.

**D6. Notices reuse what exists.** New request → triage (the existing new-patient notice for new
patients; a request notice for known ones). Routed → that specialty's clinicians, as picking a
specialty does today (F1). Overdue → the program's triage people, once. Given back → triage.

**D7. MedGemma is optional and only suggests** (Kyle; F7). When the organisation has it on, the
batch run (README R4 of the MedGemma plan) fills a suggested specialty on `to_triage` requests;
the triage person sees "Suggested (Beta): Hand · [Use]". Priority is not suggested in the first
version (a separate request file if wanted). Organisations without MedGemma see nothing of it, or
the greyed line, per their MedGemma settings.

**D8. Statistics are team numbers.** Requests in, done, closed; median time to first answer and to
done; share within target; by specialty and priority; per cycle
([mission-stats](../mission-stats/README.md) D5, D9: no per-person ranking).

## Data model

Phase 1, additive (new tables only):

| Table | Column | Note |
| --- | --- | --- |
| `consult_requests` | `id` uuid | Primary key |
| | `patient_id` | → `patients`, cascade |
| | `mission_id`, `scope_key` | The program; `scope_key` as other mission-keyed tables |
| | `source` | `telegram_intake` \| `staff` \| `patient_message` \| `portal` |
| | `reason` | text, required (the chief complaint or the patient's words, as given) |
| | `kind` | `new_problem` \| `follow_up` \| `prescription` \| `results` \| `other` |
| | `priority` | the patient priority words (F4), default Not Selected |
| | `specialty_id` | → specialties, nullable until triaged |
| | `state` | D3 |
| | `holder_id` | → `users`, set null; who has it (`taken`) |
| | `triaged_by_id`, `triaged_at`, `taken_at`, `done_at`, `closed_at` | |
| | `due_at` | from the target rule at routing; null when targets are off |
| | `outcome` | `advice` \| `prescription` \| `referral` \| `visit_booked` \| `other`; with `done` |
| | `close_reason` | with `closed` |
| | `encounter_id` | → `patient_encounters`, set null; the visit written when done |
| | `rx_order_id` | → `rx_orders`, set null |
| | `created_at`, `updated_at`, `demo_space` | |
| `consult_request_events` | `id`, `request_id`, `kind`, `from_state`, `to_state`, `by_id`, `at`, `note` | Every move, for safety and the record of allocation decisions (NHS guidance) |
| `consult_queue_settings` | `id`, `mission_id`, `scope_key`, the D4 rules as columns, `updated_by_id`, `updated_at` | One row per program, defaults as D4 |

Side lists for all three: baseline, backups, sync rules (triage and admins get the program's
requests; clinicians get `waiting` requests of their specialties and those they hold; the chart
rules decide the chart itself) and the phone's local schema, delete paths (with the patient),
demo seed (a program with ten requests in all states) and per-visitor copies, check-migrations.
MedGemma's suggestions stay in its own record (`docs/features/medgemma/` D8), keyed by request.

## Flows

```
New patient via Telegram intake (program has the queue on)
  → patient created as today → request (source telegram_intake, state to_triage)
  → triage notice

Staff, a known patient → "New request" → reason, kind → to_triage

Triage → Queue → To triage (ordered by the rule; overdue first)
  → open → chart summary, chat, [MedGemma suggestion]
  → priority, specialty → Route → waiting (due time set)    | Ask patient | Close (reason)

Clinician → Queue → Waiting (their specialties) → Take → taken
  → message / call / video → outcome (+ prescription) → Done → a VR visit is written
  → or Give back (to waiting) / Send back to triage

Admin → Program → Queue settings → D4 choices
```

## How it relates to today's screens

- **Patient dashboard and triage** (`apps/docs/content/docs/clinicians/triage.mdx`): unchanged for
  missions. In a program with the queue on, routing a request sets the patient's specialty if it
  has none, so the dashboard and the chart stay consistent; the specialty notice is the same one.
- **Telegram intake**: the form and the new-patient notice stay; the queue adds the request row.
- **Chat, video calls, prescriptions**: reached from the request's panel; nothing new.
- **My cases** (surgical lists) is not involved; a request can lead to a case through the usual
  clearing flow.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Two triage people open the same request | The second sees "Huda is triaging this" and can still act; the last route wins, both recorded | 1 |
| Two clinicians press Take together | One gets it; the other sees "taken by Dr X" (as calls do) | 2 |
| Patient writes again while a request is open | Message joins the chat; no second request unless triage makes one | 1 |
| Emergency priority | Shown with the organisation's "where to go" text; triage tells the patient; request closed as sent elsewhere | 1 |
| No clinician of the specialty (or all away) | Routing warns "No one available in Hand now"; triage can route anyway or pick another | 2 |
| Holder goes on time off | Their taken requests show "holder away"; triage can reassign | 3 |
| Overdue | Red due mark; one notice to triage | 3 |
| MedGemma suggestion differs from triage's choice | Triage's choice stands; the record keeps both | 4 |
| Patient deleted | Requests and events go with them | 1 |
| Program without the queue on | Nothing changes | 1 |
| Demo visitors | Their own copies only | 1 |

## Phases

### Phase 1: requests and triage (web)

- [ ] Tables, side lists; settings with defaults
- [ ] Requests from Telegram intake and from staff; To triage view; route, ask, close
- [ ] Docs: a clinicians' page for the queue

**Done when:** on a seeded program, a Telegram intake makes a request, triage routes it, and it
shows in the specialty's Waiting list with a due time.

### Phase 2: clinicians take and finish (web, then phone)

- [ ] Waiting and Mine views; take, give back, send back; outcomes; the VR visit and prescription
  link; notices

**Done when:** a clinician takes a request on the phone, finishes it with a prescription, and the
chart shows the visit.

### Phase 3: targets, overdue, availability, statistics

- [ ] Due marks and overdue notice; skip away clinicians in "who's available"; team statistics

### Phase 4: MedGemma in the triage step

- [ ] With [triage-specialty.md](../medgemma/triage-specialty.md): batch suggestions on
  `to_triage` requests; Use / ignore; outcomes in MedGemma's record

### Phase 5: more sources

- [ ] Patient messages turned into requests by triage; portal requests (refills)
  (`docs/features/patient-portal/`)

## Coordinating with

- **Programs** ([plan](../programs/README.md)): a queue belongs to a program; Phase 0 there adds
  the organisation time zone the due times use.
- **MedGemma** ([plan](../medgemma/README.md)): Phase 4.
- **Availability** ([plan](../availability/README.md)): who is away.
- **Mission statistics** ([plan](../mission-stats/README.md)): team numbers per cycle.
- **Patient portal** (`docs/features/patient-portal/`): a later source.

## Decisions from Kyle (28 Dec 2026)

| # | Question | Decision |
| --- | --- | --- |
| CQ1 | Where does the queue live? | Its own Queue screen per program; the patient dashboard stays for missions |
| CQ2 | Must every request pass a triage person? | Yes, every one, MedGemma or not. Kyle: "I thought that the app right now gave triage the only ability to assign priority and status and specialty." Checked on main: only triage, coordinators and admins may set a patient's **specialty** (`packages/shared/src/care-team/specialty-change.ts`, enforced in the routes too), but clinicians may also change **status** and **priority**, except back to "Pre-Op / Not Cleared" or "Not Selected" (`packages/shared/src/patient-dashboard/utils.ts`). In the queue, triage alone moves a request out of "To triage" (sets specialty and priority); clinicians then work it |
| CQ3 | How do clinicians get work? | Both: take from their list, and triage can assign |
| CQ4 | Default targets? | Urgent 4 h, Moderate 24 h, Routine 72 h; changeable |
| CQ5 | Which requests come in first? | Telegram intake and staff-entered first; messages and portal later |

## Open questions

None open.

## Rules for agents working on this

- Nothing moves a request out of `to_triage` except a person with triage rights (D2); add a test.
- No per-person ranking in queue statistics.
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 1 requests and triage | Not started |
| 2 take and finish | Not started |
| 3 targets, availability, statistics | Not started |
| 4 MedGemma | Not started |
| 5 more sources | Not started |

Next task: answers to CQ1–CQ5; demo the triage flow to the client; then Phase 1 on its own branch.
