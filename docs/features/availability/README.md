# Availability: time off and sick days

Status: plan only, nothing built. Written 28 Dec 2026 on `docs/my-cases-followups`, read on
`origin/feat/my-cases` at 82a15dd6. Paths are from the repository root.

## Goal

Kyle (round 2 of My cases, note on Q32):

> I am now wondering about "sick days" and "time off" ... from a planner process... it would be
> good to be able to see visually which of the team is not available and then probably on the user
> settings screen for users to let them enter in their time off or something?

So: people enter when they are away; planners see it on the calendar, the people rail and in
Suggest a plan; nobody else learns why someone is away.

## Why this is needed

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Nothing records that a person is away. A planner learns it by message | — (no table or field; `grep -i "time off\|sick"` finds only plans and research) | New, small table |
| F2 | The round 2 views will show people: faces on cases, room teams, a people rail with case counts, Month · Week · Day | `docs/features/my-cases/next.md` → Proposal 1 and 2, Decisions Q31, Q32 | Away people need a mark there, or the rail suggests someone who isn't there |
| F3 | Suggest a plan picks people through room teams or by specialty and load, from a list of mission surgeons | `packages/shared/src/my-cases/suggest.ts` on `origin/spike/my-cases-next` (`missionSurgeons`, `teams`) | Time off is one more hard limit: never put an away person on a case that day |
| F4 | "Ask who can take this" calls go to people who could fill a gap | `case_calls` (`apps/web/db/schema/myCases.ts`), plan D16 | Skip people who are away that day |
| F5 | User settings exist on both clients, with quiet hours and a time zone | `apps/web/db/schema/userSettings.ts`, `apps/web/components/user-profile/settings/view/`, `apps/mobile/src/screens/settings/SettingsSheet.tsx` | Time off goes on the same screen, as its own section |
| F6 | `users` rows (names, photos) already sync to every approved account | `apps/powersync-server/config/sync-rules.yaml` (`staff_directory` bucket) | Away dates without reasons can go to the same audience; reasons can't |
| F7 | Days are calendar dates in the mission's time zone | `packages/shared/src/my-cases/days.ts`, plan D9 | Time off is stored as dates, not times, and read in each mission's zone |
| F8 | Volunteers arrive mid-mission and rotate (Mercy Ships surgeons about every 2 weeks) | `docs/features/my-cases/research/02-missions.md` → "Rotating and mid-mission arrivals" | "Here from … to …" on a mission is the same thing as time off, per mission |

## How others do it (short, cited)

- **Microsoft Shifts** ships time off with reasons (Vacation, Sick day, Off, Parental leave,
  Unpaid). A manager setting decides whether coworkers see *why* someone is off or only that they
  are off; workers can request, managers can also enter it for them.
  ([Microsoft Support, Shifts settings](https://support.microsoft.com/en-us/teams/shifts/configure-settings-for-your-team-s-schedule-in-shifts?nochrome=);
  [Microsoft Tech Community](https://techcommunity.microsoft.com/blog/microsoftteamsblog/discover-the-latest-enhancements-in-microsoft-shifts/4002496))
- **Physician scheduling tools** (Amion, QGenda) treat vacation as a request the schedule owner
  approves, then pull the person from the schedule on those days; a pending request shows as a
  mark in the cell.
  ([Amion, vacation requests](https://support.amion.com/hc/en-us/articles/25786866301203-Resident-Special-Vacation-Requests);
  [QGenda tip sheet, Northwestern Medicine](https://physicianforum.nm.org/uploads/1/1/9/4/119404942/swap_or_request_shifts_and_approve_-_tip_sheet_qgenda.pdf))
- **The UK regulator (ICO)**: a sickness record is health data; a plain absence record without a
  condition usually isn't. Keep sickness records to those who need them, and never show
  individuals' sickness to all staff.
  ([ICO, sickness and injury records](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/information-about-workers-health/how-do-we-handle-sickness-and-injury-records/))

So: everyone may see **that** someone is away; **why** stays with the person and admins.

## Outcome we want

- A clinician opens Settings → **Time off**, adds "away 3–7 March", and it shows on every mission
  calendar they belong to.
- On a sick morning, one tap on the phone ("I'm off today") marks them away, offline too.
- A planner sees away people greyed in the people rail and the Month view, gets a warning on any
  published case they are on, and Suggest a plan never picks them.
- Nobody but the person and admins sees "sick".

## Non-goals

- Leave balances, approval chains, pay, HR records.
- Shift rotas or on-call (already a My cases non-goal).
- Hours within a day (first version is whole days; half days are AV4).

## Architecture decisions

**D1. One table of away periods per person.** Dates, not times (F7). Optional `mission_id`: empty
means away everywhere; set means "not on this mission those days" (arrives late, leaves early,
F8). *Rejected:* columns on the membership table (a synced table that S2 is building now; adding
there drags its sync rules in, and person-wide time off has no mission).

**D2. The reason lives apart from the dates.** Away dates sync to every approved account, like
names and photos (F6). The reason (`sick`, `leave`, `travel`, `other`) and an optional note are in
a second table that syncs only to the person and to admins. On screen, everyone else sees "Away".
*Rejected:* one table with a reason column hidden in the UI (it would still sit on every phone).

**D3. The person enters it; planners and admins can enter it for them.** A colleague calling in
sick is common on missions. The row records who added it, and the person is told ("Amira marked
you away on Thu"). No approval step: it is information for the planner, not a request
(non-goals).

**D4. It warns, it never moves cases.** Marking yourself away on a day you are on published cases
tells that mission's planners once ("Dr Khalil is away Thu: 3 cases"), and the cases show an amber
"away" mark on that person. The planner moves people; nothing is removed by itself (same rule as
clashes, Q29).

**D5. One shared helper decides "away on day X".** `isAway(personId, day, missionId)` in
`packages/shared`, used by the calendar, the people rail, room teams, Suggest a plan, case calls
and the server, so the web, the phone offline and the server agree.

## Data model

| Table | Column | Note |
| --- | --- | --- |
| `staff_time_off` | `id` uuid | Primary key |
| | `user_id` | → `users`, cascade |
| | `mission_id` | → `missions`, cascade, nullable (null = everywhere) |
| | `starts_on`, `ends_on` | `date`, inclusive; `ends_on >= starts_on` |
| | `added_by_id` | → `users`, set null |
| | `created_at`, `updated_at` | |
| | `demo_space` | As other tables |
| `staff_time_off_reasons` | `id` uuid | Same id as the `staff_time_off` row, cascade on delete |
| | `reason` | `sick` \| `leave` \| `travel` \| `other` |
| | `note` | text, optional, up to 200 characters |

Side lists: baseline, backups column map (`apps/web/lib/backup/columnMaps.ts`), sync rules (dates
to approved accounts; reasons to the person and admins) and the phone's local schema
(`apps/mobile/src/db/powerSyncSchema.ts`), delete paths (account deletion removes both), demo
seed (one away period, one sick day) and per-visitor copies, check-migrations.

## Flows

```
Person, Settings → Time off → Add
  → dates, reason (only you and admins see it), optional "only on <mission>"
  → saved (offline: queued in the shared offline queue, Q28)
  → if on published cases those days: "You're on 2 cases Thu. The planner will be told." → notice

Person, phone, sick morning → My cases header → "I'm off today" → reason Sick → same as above

Planner, Theatre list
  → Month: away faces greyed, small "away" mark on the day
  → Week / Day: a case whose person is away has an amber "Away" chip on that face
  → People rail: greyed, "Away until Thu"; dragging them onto a case asks "Away that day. Put on anyway?"
  → Suggest a plan: away people are skipped; a patient left unplaced says "no surgeon free on Thu"
```

## Admin and user experience

- **Settings → Time off** (web and phone): a list of your away periods, Add, Edit, Remove. The
  reason picker says "Only you and admins see the reason."
- **Admin → Users → a person**: their time off, with reasons, and Add for them.
- **Planner**: can add time off for people on their mission (reason defaults to Other and is not
  shown to the planner afterwards unless they are an admin).
- **Everyone else**: sees "Away" on faces and in the staff directory, never the reason.
- Deliberately not there: approvals, balances, a leave report per person (ICO: no league tables).

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Away period added offline on the phone | Queued in the shared offline queue; the phone's own calendar shows it at once; planners see it after sync | 1 |
| Two overlapping periods | Shown as one span; both rows kept | 1 |
| Period covers a published case | Warning chip; one notice to the mission's planners per change, not per case | 2 |
| Room team member away | The room team shows them with an amber mark; new cases in that room still take the team, with the mark | 2 |
| The only surgeon of a specialty is away | Suggest a plan leaves those patients waiting with the reason | 2 |
| Planner adds time off for someone | The person is told who added it; they can edit or remove it | 1 |
| Reason privacy on a shared phone screen | Only "Away" is ever drawn on calendars and rails, also for admins; the reason shows only on the person's own settings and the admin user page | 1 |
| Mission in another time zone | Dates read in the mission's zone; a period is whole days there | 1 |
| Time off in the past | Kept (statistics may count planned vs actual staff); editable by the person and admins | 1 |
| Account removed | Both rows go with the account | 1 |
| Older phone builds | Don't show away marks; accepted (pre-production) | 1 |

## Phases

### Phase 1: enter and see (one migration)

- [ ] Tables, side lists, sync rules for both tables
- [ ] `isAway` helper in `packages/shared` with tests
- [ ] Settings → Time off on web (`apps/web/components/user-profile/settings/view/`) and phone
  (`apps/mobile/src/screens/settings/SettingsSheet.tsx`); admin user page; planner add
- [ ] "I'm off today" on the phone's My cases header
- [ ] Docs: `apps/docs/content/docs/clinicians/my-cases.mdx` (time off section), admin users page

**Done when:** on a local stack, a person adds time off on the phone offline, syncs, and a
planner's web calendar shows them away, with no reason visible to the planner.

### Phase 2: planning uses it

- [ ] Month view, people rail, room teams, case chips (with W2a / W2b components once merged)
- [ ] Suggest a plan: away people are a hard limit; unplaced reasons
- [ ] Case calls skip away people
- [ ] Planner notice when time off overlaps published cases

**Done when:** Suggest a plan on a seeded mission never places an away surgeon (a property test
in `suggest.test.ts`), and the notice arrives once per change.

## Coordinating with

- **W2a / W2b** (`feat/my-cases-w2a`, `feat/my-cases-w2b`): build the rail, calendar and
  Suggest a plan this round. Phase 2 adds marks to their components after they merge; nothing here
  touches their files before then.
- **S2** (`feat/my-cases-s2`): no change asked; time off does not live on the membership table.
- **P2** (`feat/my-cases-p2`): the shared offline queue (Q28) carries the phone's writes.
- **Programs** (`docs/features/programs/`): a consultation queue would read the same table for
  who is working.

## Open questions

For the board **availability** (https://questions.testing.firstline.care/b/availability, once the lead
adds it), each with the recommended answer first.

| # | Question | Recommended |
| --- | --- | --- |
| AV1 | Who may see the reason (sick, leave)? | Only the person and admins; everyone else sees "Away" (D2) |
| AV2 | Who may enter time off for someone else? | Planners of their mission and admins; the person is told (D3) |
| AV3 | What happens to published cases on an away day? | Warn and tell the planners; never move cases by itself (D4) |
| AV4 | Whole days only, or half days too? | Whole days first; half days later if asked |
| AV5 | "Here from … to …" for people joining a mission late? | Yes, as time off tied to that mission (D1) |

## Rules for agents working on this

- One phase per branch; Phase 2 starts after the round 2 view packages merge.
- The reason never reaches a client other than the person's and admins'. Add a test that reads
  the sync rules and fails if `staff_time_off_reasons` gets another audience.
- Add new edge cases to the table in the same PR. Public repo: plain, humble wording.

## Tracking

| Phase | Status |
| --- | --- |
| 1 enter and see | Not started |
| 2 planning uses it | Not started (waits for W2a, W2b) |

Next task: answers to AV1–AV5, then Phase 1 on its own branch off `feat/my-cases`.
