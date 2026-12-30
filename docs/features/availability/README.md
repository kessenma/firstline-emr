# Availability: time off, sick days and who is here

Status: plan, round 2, nothing built. Round 1 was written 28 Dec 2026 on
`docs/my-cases-followups`; this version folds in Kyle's answers to AV1–AV5 and is written on
`docs/availability-round2` from `main` at 17308fb2. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q32):

> I am now wondering about "sick days" and "time off" ... from a planner process... it would be
> good to be able to see visually which of the team is not available and then probably on the user
> settings screen for users to let them enter in their time off or something?

And on the board (AV2, AV3, AV4, AV5):

> I'm ok with planners and admins being able to add it too. I guess an anesthesia or surgeon lead
> could add it too. I know that "user" type is being added around lately, but it is hard to figure
> out how it works in everything.

> if this doomsday scenario happens, I think some sort of push notifications should go out. I am
> not sure what the ping ponging logic should be- whether the person requesting off alerts others
> when they submit the request or if the planner sees the request and then triggers who to alert...

> I do want to get to the hour level of granularity here... if we're going to impress clinical
> staff I want to have it match what they are used to from this very mature market and don't want
> to be lazy.

> If people are coming in on two week shifts showing that visually in the planner UI would be a
> nice touch.

So: people enter when they are away, to the quarter hour or for whole days; planners see it on
the calendar, the people rail and in Suggest a plan, with each person's arrival and departure on
the mission; a clash with a published case pushes the planners at once; only the person and
admins know why someone is away.

## Decisions from Kyle

| # | Question | Kyle's answer | What it changes here |
| --- | --- | --- | --- |
| AV1 | Who sees the reason? | Only the person and admins; everyone else sees "Away" | D2, unchanged |
| AV2 | Who may enter it for someone else? | The person, their mission's planners and admins, the person is told; "an anesthesia or surgeon lead could add it too" | D3 and [Who can do what](#who-can-do-what): the anesthesia lead too; a surgical lead marker doesn't exist yet (AV7) |
| AV3 | Published cases on an away time? | Warn and tell the planners, never move cases; push notifications should go out | D4 and [the clash flow](#when-time-off-meets-a-published-case): a push to the planners on save, cover through the existing calls for help (AV6) |
| AV4 | Whole days or less? | **Hours**, like the tools clinical staff know | D1 and D5 rewritten: whole days or a start and end time, to the quarter hour (AV9), checked against each case's "about" time |
| AV5 | "Here from … to …" on a mission? | Yes; show two-week rotations visually in the planner | D6: mission stays, drawn on the people rail, Month and Week |
| AV6 | Who alerts whom on a clash? | The save pushes the planners; the planner finds cover with calls for help; the person sees who was told | The clash flow as written |
| AV7 | A surgical lead marker? | Yes, per mission. "I think there would be other use cases for the surgeon lead too, but.. it can be optional maybe? ... seems to pair with the anesthesia lead" | Optional per mission like the anesthesia lead (none set = planners cover surgeons); added beside the anesthesia lead in the mission's Cases settings, copied by "Copy settings from" |
| AV8 | How far does a lead reach? | Members of their mission in their field only | D3 as written |
| AV9 | How fine are the times? | Quarter hours | D5 as written |

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Nothing records that a person is away or when they arrive. A planner learns it by message | — (no table; `git grep -i "time off\|sick"` finds only plans) | New tables |
| F2 | The planner's views show people: faces on cases, room teams, a people rail with case counts, Month · Week · Day | `apps/web/components/my-cases/` (`MonthGrid.tsx`, `WeekBoard.tsx`, `DayBoard.tsx`, `Faces.tsx`, `usePeopleRail.ts`); phone `apps/mobile/src/components/my-cases/` | Away and here-from marks go on these |
| F3 | Cases have no clock time. Each room's cases follow each other from the mission's day start (default 08:00) by planned minutes; the Day view shows "about" times | `apps/web/components/my-cases/dayTimes.ts`, `packages/shared/src/my-cases/dayList.ts`, `mission_case_settings.day_start` / `day_end` (`apps/web/db/schema/myCases.ts`) | Hour-level time off meets a case through its "about" window; once a case starts, its `started_at` / `ended_at` (`surgical_cases`) |
| F4 | Days are dates in the mission's time zone; each viewer picks how times show (mission, device or home zone; 12/24 hour) | `packages/shared/src/my-cases/days.ts`, `mission_case_settings.time_zone`, `apps/web/components/my-cases/useTimePrefs.ts` | Whole days are read in each mission's zone; times are instants shown in the viewer's choice |
| F5 | Suggest a plan picks people through room teams or by specialty and load | `packages/shared/src/my-cases/suggest.ts` | Away is one more hard limit, per case window |
| F6 | "Ask who can take this" already notifies the mission's clinicians who hold the patient's specialty (or Anesthesia) and aren't on the case | `apps/web/lib/my-cases/calls.ts` | The planner's way to find cover; it should skip people away at that time |
| F7 | Case notices go out in the app and by push, by kind | `apps/web/lib/my-cases/notices.ts`, `CASE_NOTICE_KINDS` in `packages/shared/src/my-cases/api.ts` | A new kind for a time-off clash |
| F8 | Mission markers today: `planner` and `anesthesia_lead`. The anesthesia lead puts anesthesia on cases. There is **no surgeon lead** | `MISSION_ROLES` in `packages/shared/src/my-cases/api.ts`, `mission_roles` (`apps/web/db/schema/myCases.ts`), `apps/web/lib/my-cases/drafts.ts` | The lead's reach is its field; a surgical lead is a question (AV7) |
| F9 | Membership has joined and left dates, but that is belonging to the mission, not being there | `team_members` (`apps/web/db/schema/myCases.ts`) | Arrival and departure are their own rows (D6) |
| F10 | `users` rows sync to every approved account (`staff_directory`) | `apps/powersync-server/config/sync-rules.yaml` | Away times and stays can go to the same audience; reasons can't |
| F11 | Volunteers arrive mid-mission and rotate (Mercy Ships surgeons about every 2 weeks) | `docs/features/my-cases/research/02-missions.md` → "Rotating and mid-mission arrivals" | Several stays per person per mission |

### Who can do what

Kyle's note asks how account types work. Plainly, today:

- **Account type** is one of two stored words: *Clinician* (stored as `Doctor`) or *Triage*
  (`packages/shared/src/user/accountTypes.ts`).
- **Admin** is separate from the account type: a row in `admins`. An admin can be either type.
- **Kind of care provider** (Doctor, Nurse, Nurse anesthetist…) is a label a person picks and an
  admin accepts. It is **never a right**: nothing reads it to allow anything
  (`apps/web/db/schema/providerKinds.ts`, with a guard test). This is likely the "user type" Kyle
  means.
- **Planner** and **anesthesia lead** are markers per mission, set by an admin in the mission's
  Cases settings (`mission_roles`). They are the only per-mission rights.

For time off and stays, this plan proposes:

| Who | Their own | For others | Sees the reason |
| --- | --- | --- | --- |
| Any approved account (Clinician or Triage) | Yes, anywhere | No | Their own |
| **Planner** of a mission | Yes | Members of that mission, tied to that mission | No |
| **Anesthesia lead** of a mission | Yes | Members of that mission who hold an Anesthesia specialty, tied to that mission | No |
| **Surgical lead** (proposed marker, AV7) | Yes | Members of that mission who hold a surgical specialty, tied to that mission | No |
| **Admin** | Yes | Anyone, for one mission or everywhere | Yes |

Someone entering time off for another person sets no reason ("Away"); only the person or an admin
sets one. The person is told who entered it and can change or remove it.

## How others do it (short, cited)

- **Microsoft Shifts**: a time-off request has an **All Day** toggle; turned off, the person picks
  the times ([Microsoft Support](https://support.microsoft.com/en-us/office/request-time-off-in-shifts-02cc8d31-80c6-4dbb-8124-4bd90ef70759)).
  Managers see a **time off conflict** when a shift lands on approved time off
  ([Microsoft Support](https://support.microsoft.com/en-us/office/view-the-team-schedule-in-shifts-863a9660-776d-4cba-81d1-631b27c91bcd)).
  Reasons include Vacation and Sick day, and a setting decides whether coworkers see why
  ([Shifts settings](https://support.microsoft.com/en-us/teams/shifts/configure-settings-for-your-team-s-schedule-in-shifts?nochrome=)).
- **QGenda**, as an anesthesiology department uses it: AM and PM assignments, and a **Partial
  Day** type ([UTMB Anesthesiology](https://anesth.utmb.edu/Residents/QGenda/AssignmentTypes.asp)).
  QGenda's nursing scheduler splits a shift into hours worked and hours off
  ([Schedule360 admin guide](https://www.qgenda.com/wp-content/uploads/2024/12/Schedule360-Nursing-Admin-Guide-Full-Dec-2022.pdf)).
- **Amion**: staff submit their own time off in categories (vacation, PTO, CME, conferences)
  ([Amion Next](https://support.amion.com/hc/en-us/articles/46492558837907-Amion-Next-Time-Off-Requests-Instructions-for-Staff)).
- **Deputy**: leave for some hours of a day; the manager is told the person has a shift then;
  only those hours are marked on the schedule, with a warning sign on the shift if kept
  ([Deputy, partial day leave](https://help.deputy.com/hc/en-au/articles/4658302902159-Partial-day-leave)).
- **UKG**: half-day leave on a shift that crosses midnight splits at the half
  ([UKG](https://communityfiles.ukg.com/support/KOL/OnlineHelp-WorkforceDimensions/en-us/Content/Employee/TimeOffRequest_MySchedule.htm)).
- **WhenToWork**: manager-entered time off can take the person off overlapping shifts at once and
  notify those able to work ([WhenToWork](https://when2work.com/help/mgr/h-mgr-ent-timeoff/)).
  We don't (AV3): the planner decides.
- **The UK regulator (ICO)**: a sickness record is health data; keep it to those who need it
  ([ICO](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/information-about-workers-health/how-do-we-handle-sickness-and-injury-records/)).

So: **all day or from–to times**, a visible conflict on the schedule, a notice to the scheduler,
the scheduler fixes it; everyone sees *that* someone is away, not *why*.

## Outcome we want

- A clinician opens Settings → **Time off**, adds "Thu 13:00–17:00, conference call" or "away 3–7
  March", and it shows on every mission calendar they belong to.
- On a sick morning, one tap on the phone ("I'm off today": all day, or from now) marks them away,
  offline too.
- A planner sees each person's stay on the mission as a bar on the people rail, away hours
  hatched, and an amber "Away" on any face whose case falls in that time; Suggest a plan never
  puts someone on a case they are away for.
- If time off hits a published case, the planners get a push at once; the person sees who was
  told.
- Nobody but the person and admins sees "sick".

## Non-goals

- Leave balances, approval chains, pay, HR records.
- Shift rotas or on-call (a My cases non-goal).
- Repeating time off ("every Tuesday afternoon"); later if asked.

## Architecture decisions

**D1. One table of away periods, in two shapes.** **All day**: a first and last date, read in each
mission's time zone (a day off is a day off wherever the mission is). **Part of a day**: a start
and end instant, to the quarter hour, entered in the mission's zone when tied to a mission, else
in the person's own time display zone; the zone it was entered in is kept so it shows back as
typed. A part-day period may run past midnight (a night shift). Optional mission: empty means
everywhere. *Rejected:* half days only (Kyle, AV4); minutes stored against a day (breaks across
midnight and zones).

**D2. The reason lives apart.** Away periods sync to every approved account, like names and
photos (F10). The reason (`sick`, `leave`, `travel`, `conference`, `other`) and an optional note
are in a second table that syncs only to the person and to admins (AV1). On screen, everyone
else sees "Away".

**D3. Who can enter** (AV2): the table in [Who can do what](#who-can-do-what). No approval step:
it is information for the planner. The row records who entered it, and the person is told.

**D4. A clash warns and pushes; nothing moves by itself** (AV3). Saving time off that overlaps a
published case the person is on pushes the mission's planners at once, and that field's lead
when the person's place is anesthesia (or surgical, AV7). The case shows an amber "Away
13:00–17:00" on that face. The planner moves people or asks for cover; nothing is taken off a case
automatically. See [the clash flow](#when-time-off-meets-a-published-case).

**D5. One shared helper decides "away for this case".** `awayFor(person, window, mission)` in
`packages/shared/src/my-cases/`, used by the calendar, the people rail, room teams, Suggest a
plan, calls for help and the server, so the web, the phone offline and the server agree. A case's
window:

- planned: its "about" start (day start plus the planned minutes of the cases before it in the
  room, as `dayTimes.ts` and `dayList.ts` compute) to start plus its planned minutes (60 when
  unknown);
- running or done: `started_at` to `ended_at` (or now);
- standby, or no room yet: the whole mission day (day start to day end).

Away if any minute overlaps. "About" windows move when the list changes, so clashes are worked out
when shown and on publish, never stored.

**D6. Mission stays: here from … to …** (AV5). A person's stays on a mission: arrive and leave, as
instants (a flight lands at 15:00). Several per person (two two-week rotations). No stays means
here for the whole mission. Outside a stay counts as away for D5, with no reason. Same people may
enter them as time off (D3). *Rejected:* membership dates (`team_members` joined and left mean
belonging, F9); time off with a "not arrived" reason (the opposite meaning, and a rotation would
need many rows).

**D7. Shown in the viewer's time setting.** Times show in the viewer's choice (mission, device or
home zone; 12/24 hour; Q33). The entry form names its zone ("Times in mission time, Erbil").

## Data model

| Table | Column | Note |
| --- | --- | --- |
| `staff_time_off` | `id` uuid | Primary key |
| | `user_id` | → `users`, cascade |
| | `mission_id` | → `missions`, cascade, nullable (null = everywhere) |
| | `all_day` | boolean |
| | `starts_on`, `ends_on` | `date`, inclusive; set when `all_day` |
| | `starts_at`, `ends_at` | timestamptz, on the quarter hour; set when not `all_day`; `ends_at > starts_at` |
| | `entered_zone` | IANA zone the times were typed in |
| | `entered_by_id` | → `users`, set null |
| | `created_at`, `updated_at`, `demo_space` | |
| `staff_time_off_reasons` | `id` uuid | Same id as the `staff_time_off` row, cascade on delete |
| | `reason` | `sick` \| `leave` \| `travel` \| `conference` \| `other` |
| | `note` | text, optional, up to 200 characters |
| `mission_stays` | `id` uuid | Primary key |
| | `mission_id`, `user_id` | → `missions`, `users`, cascade |
| | `arrives_at`, `leaves_at` | timestamptz; either may be empty (open start or end); `leaves_at > arrives_at` |
| | `entered_by_id`, `created_at`, `updated_at`, `demo_space` | |

A check makes each `staff_time_off` row exactly one shape. Side lists for all three: baseline,
backups column map (`apps/web/lib/backup/columnMaps.ts`), sync rules (time off and stays to
approved accounts; reasons to the person and admins) and the phone's local schema
(`apps/mobile/src/db/powerSyncSchema.ts`), delete paths (account deletion removes all three; a
mission's deletion its stays), demo seed (a conference afternoon, a sick day, one surgeon arriving
on day 3) and per-visitor copies, check-migrations. New notice kind `time_off_clash` in
`CASE_NOTICE_KINDS`.

## When time off meets a published case

The "ping pong" Kyle asks about. Recommended (AV6):

```
1. Saving time off (person, planner, lead or admin)
   → Firstline finds the published cases the person is on in that time (D5)
   → the saver sees: "You're on 2 cases Thu (about 13:10 and 14:40). Your planners will be told."
2. On save, at once: push + in-app notice to the mission's planners (and the field's lead)
   "Dr Khalil is away Thu 13:00–17:00: 2 cases"   (one notice per save, not per case)
   → if the mission has no planner: to its admins
3. The person sees, on the entry: "Told: Huda (planner), Omar (anesthesia lead), Thu 09:12"
4. The planner opens the case: amber "Away" on Dr Khalil's face, and
   → moves someone from the room or rail onto it, or
   → "Ask who can take this" (existing): clinicians of the mission holding the patient's
     specialty or Anesthesia, now skipping people away in that window
5. When the case has its place filled, the planners' notice shows "covered"
```

Why the person's save alerts the planners, and the planner then alerts the rest: the person knows
first and shouldn't have to chase anyone; the planner knows the room, the team and who could swap,
so a general call goes out only when the planner wants one. *Rejected:* the save sending calls for
help by itself (many pushes for a swap the planner could make in the room; WhenToWork does this);
the planner noticing only on screen (Kyle wants a push).

Time off that starts within the next 2 hours, or is already running, is marked **urgent** in the
push. Later changes to the same entry that change which cases clash send one updated notice.

## Flows

```
Person, Settings → Time off → Add
  → All day [on]  → first and last day
    All day [off] → day, from 13:00 to 17:00 (quarter hours; may end the next day)
  → reason (only you and admins see it), optional "only on <mission>"
  → saved (offline: written to the phone's local database and uploaded when back online, like
    other synced rows; the shared claim queue, apps/mobile/src/services/offlineClaims.ts, is the
    fallback if a route is needed)
  → clash? the flow above

Person, phone, sick morning → My cases header → "I'm off today" → [All day] [From now] → Sick

Person or planner, mission sheet → Who's here → "Here from Mon 3 Mar 15:00 to Sun 16 Mar"

Planner, Theatre list
  → People rail: each face with a thin bar over the mission's days: solid while here, gaps
    before arrival and after leaving, hatched for away hours; "Arrives Wed 15:00", "Away 13:00–17:00"
  → Month: arrivals and departures as small marks on the day; away faces greyed for the day
    (part-day: half-grey with the hours on hover)
  → Week: a "Who's here" strip per day (arrives, leaves, away hours)
  → Day: amber "Away" chip on a face whose case window clashes; dragging an away person onto a
    case asks "Away 13:00–17:00. Put on anyway?"
  → Suggest a plan: skips people away in a case's window or outside their stay; a patient left
    unplaced says "no surgeon free Thu afternoon"
```

## Admin and user experience

- **Settings → Time off** (web and phone): your periods, Add, Edit, Remove; the All day toggle
  first, as in Shifts. The reason picker says "Only you and admins see the reason."
- **Mission sheet → Who's here**: each member's stays; you edit your own.
- **Admin → Users → a person**: their time off with reasons, and Add for them.
- **Planners and leads**: Add for people they may (D3), without a reason field.
- **Everyone else**: "Away" and the hours on faces and in the staff directory, never the reason.
- Deliberately not there: approvals, balances, a leave report per person (ICO: no league tables).

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Entered offline on the phone | Queued; the phone shows it at once; planners see it and get the push after sync. If cases were changed meanwhile, the clash is worked out on arrival | 1 |
| Two overlapping periods | Shown as one span; both rows kept | 1 |
| Part-day period across midnight (night shift) | Allowed; drawn over both days | 1 |
| All-day period, person on two missions in different zones | Each mission reads the dates in its own zone | 1 |
| Part-day period with no mission | Entered in the person's display zone; shown in each viewer's choice (D7) | 1 |
| Daylight-saving change inside a period | Instants, so the hours stay true; the form shows the zone's abbreviation | 1 |
| "About" times move after a list change | Clashes recomputed; a newly clashing published case sends one notice to planners | 2 |
| Case running long into someone's away time | Amber mark on the running case; no push (they're in the room) | 2 |
| Standby case or no room | Whole mission day is its window (D5) | 2 |
| Room team member away part of a day | The room team shows the hours; new cases in that room take the team, with the mark where they clash | 2 |
| The only surgeon of a specialty is away | Suggest a plan leaves those patients waiting with the reason | 2 |
| No planner on the mission | Clash push goes to admins | 2 |
| Someone else enters time off | No reason; the person is told who and can change or remove it | 1 |
| Stay with no leave time | Here until the mission ends | 1 |
| Stays and time off both | Away = outside every stay, or inside any time off | 1 |
| Reason privacy on a shared screen | Only "Away" is ever drawn on calendars and rails, also for admins; the reason shows only on the person's own settings and the admin user page | 1 |
| Time off in the past | Kept; editable by the person and admins | 1 |
| Account removed | All rows go with the account | 1 |
| Older phone builds | Don't show the marks; accepted (pre-production) | 1 |

## Phases

### Phase 1: enter and see (one migration)

- [ ] `staff_time_off`, `staff_time_off_reasons`, `mission_stays`; side lists and sync rules
- [ ] `awayFor` and the case window in `packages/shared/src/my-cases/`, with tests (all day,
  part day, across midnight, two zones, daylight saving, stays)
- [ ] Settings → Time off on web (`apps/web/components/user-profile/settings/view/`) and phone
  (`apps/mobile/src/screens/settings/SettingsSheet.tsx`); Who's here on both mission sheets;
  admin user page; planner and lead add (and the AV7 marker if chosen)
- [ ] "I'm off today" (all day or from now) on the phone's My cases header
- [ ] Docs: `apps/docs/content/docs/clinicians/my-cases.mdx` (time off and stays),
  `apps/docs/content/docs/admin/users.mdx`

**Done when:** on a local stack, a person adds "Thu 13:00–17:00" on the phone offline, syncs, and a
planner's web Day view shows the amber mark on the 14:40 case and not on the 10:00 one, with no
reason visible to the planner.

### Phase 2: planning uses it

- [ ] People rail bars, Month marks, Week "Who's here" strip, Day chips (web, then phone)
- [ ] Suggest a plan: away and outside-stay are hard limits per case window; unplaced reasons
- [ ] Calls for help skip people away in the window
- [ ] `time_off_clash` push and notice, "Told: …" on the entry, "covered" when filled

**Done when:** Suggest a plan on a seeded mission never places an away or not-yet-arrived surgeon
(a property test in `suggest.test.ts`), and one save that clashes with two cases sends one push to
each planner.

## Coordinating with

- **Mission statistics** (`docs/features/mission-stats/`): time off is not counted there.
- **Programs** (`docs/features/programs/`): a consultation queue would read the same tables for who
  is working.

## Open questions

None open: AV1-AV9 are answered (Decisions from Kyle above).

## Rules for agents working on this

- One phase per branch, off `main`.
- The reason never reaches a client other than the person's and admins'. Add a test that reads
  the sync rules and fails if `staff_time_off_reasons` gets another audience.
- Nothing takes a person off a case because of time off (D4).
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 1 enter and see | Not started |
| 2 planning uses it | Not started |

Next task: answers to AV6–AV9, then Phase 1 on its own branch off `main`.
