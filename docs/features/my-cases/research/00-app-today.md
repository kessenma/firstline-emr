# My cases: what the app has today

Read on `origin/main` at 337d7e71 (27 Dec 2026). Paths are from the repo root.

## Who is who

| What | Today | Where |
| --- | --- | --- |
| Account types | Two: Clinician (`doctor` in the database) and Triage. Admin is a flag on either | `apps/web/db/schema/users.ts` (`accountTypeEnum`), `apps/docs/content/docs/leadership/roles.mdx` |
| A third account type | An unknown type opens no chart; adding one means a database enum change and every rule that asks `isClinician` / `isTriage` | `packages/shared/src/care-team/chart-access.ts` (`unknown-account-type`) |
| Kind of care provider ("Nurse anesthetist") | A label on the account, never a right: a guard test refuses any rule that reads it | `apps/web/db/schema/providerKinds.ts`, `lib/providerKinds/label.guard.test.ts` |
| Specialties | Per person and per patient (orthopedic list, plus Anesthesia and Mental health fields) | `apps/web/db/schema/specialties.ts` |
| Mission membership | `users.missions` (array of mission ids), set by admins or join requests. Gates mission files only, not patients | `docs/features/mission-scoping-spike.md` |
| A coordinator | **None as an account.** `coordinator` exists as a care-team role triage can pick, and `patients.coordinator_id` exists as a column, but no screen or route writes it | `packages/shared/src/care-team/utils.ts`, `apps/web/db/schema/patients.ts` |
| A mission or team leader | **None.** Missions have no lead person | `apps/web/db/schema/missions.ts` |

## How a clinician gets a patient today: they pick it

| What | Today | Where |
| --- | --- | --- |
| The model | Self-select. A clinician joins a patient's care team as **Surgeon (Lead)**, **Assistant** or **Consulting** (dashboard **Join Team** on cleared patients, or the chart's **Care Team**) | `apps/web/app/api/patient/[id]/take-case/route.ts`, `apps/docs/content/docs/clinicians/doctor.mdx` |
| Joining as lead | Also moves the patient to **Peri-Op / In Surgery**, on web and phone | take-case route line 77; `apps/mobile/src/screens/patient-dashboard/usePatientDashboardViewModel.ts` |
| Two leads | Allowed to happen; both and all admins are notified; admins settle it under **Care Team Conflicts**. A second clinician can **Request Lead** instead | `apps/web/app/api/patient/care-team/route.ts`, `care_team_conflicts` |
| Assigning someone else | Possible: the patient's lead or an admin may add another person to the care team | `apps/web/lib/patient/careTeamChanges.ts` |
| Telling the person assigned | **None.** Adding someone else sends no notification (only lead conflicts notify) | `apps/web/app/api/patient/care-team/route.ts` |
| Triage assigning a clinician | **Not allowed** unless the triage account is an admin | `careTeamChanges.ts` (`ADD_OTHERS_REFUSED`) |
| Specialty notice | Clinicians can be notified when triage gives a patient their specialty | `apps/web/app/api/user/send-specialty-notification/route.ts` |
| Anesthesia as a care-team role | **None** yet (planned in the anesthesia plan, D11) | `docs/features/anesthesia/README.md` |

## The "My Cases" that exists: a dashboard filter

| What | Today | Where |
| --- | --- | --- |
| Filter | **Care Team: My Cases / I'm Lead / All** on the web and phone patient dashboard | `packages/shared/src/patient-dashboard/constants.ts`, `filtering.ts` |
| What it lists | Patients whose care team you are on. No date, no order, no room, no "today" | same |
| Planned operation date | `patients.surgery_date` exists and syncs to phones, but **no screen or route writes or shows it** | `apps/web/db/schema/patients.ts` |
| Operating list / theatre list | **None.** The anesthesia plan names a "Theatre list" (today's cases for the mission) but it is not built | `docs/features/anesthesia/README.md` (Screens, Tracking) |

## The case as a record: exists, behind the anesthesia Beta switch

| What | Today | Where |
| --- | --- | --- |
| `surgical_cases` | One row per operation: patient, visit, mission, hospital, operation, staffing mode, status `planned → running → recovery → signed` | `apps/web/db/schema/anesthesia.ts` |
| `case_staff` | Who is on the case, from when to when: `surgeon`, `anesthesia_provider`, `watcher`, `supervisor`, `nurse`; an account or a typed name (people without accounts) | same, `packages/shared/src/anesthesia/api.ts` (`CASE_STAFF_ROLES`) |
| Planned cases | The API accepts `status: planned`; the phone starts cases as `running` | `packages/shared/src/anesthesia/api.ts` |
| Who writes | A Doctor account that may open the chart, with the anesthesia Beta feature on | `apps/web/lib/anesthesia/http.ts` |
| Case list | Per patient only (a patient's anesthesia cases), not across patients | `apps/mobile/src/screens/anesthesia/AnesthesiaCasesScreen.tsx` |

## Why assignment matters more than a list: the phone holds only "my" charts

Built this month (`docs/features/chart-access-sync.md`): a clinician's phone holds only the charts
they may open — care team, specialty match, a running 24-hour look, or **anesthesia cases they are
named on** (`case_staff`). Triage and admins hold every chart. So putting a clinician on a case
decides what is on their phone offline in theatre. A pick-your-own model works only if they pick
while they still have signal; an assigned model needs the assignment to arrive before they lose it.

## What the website promises

`apps/site/components/aboutPage/sections/UserRolesSection.tsx`: "Triage coordinators … manage mission
logistics, patient scheduling, case prioritization". The app has no scheduling and triage can't
assign a clinician.

## In plain words

Firstline already runs on "pick your own": clinicians join a patient's care team, and **My Cases** is
a filter on the patient list. What it lacks for a real "my cases" screen is the case as a dated,
ordered thing (a day, a room or order, a planned operation), a person whose job is to put
clinicians on cases (triage can't, the lead and admins can but nobody is told), and a list across
patients. The anesthesia work already built the right record (`surgical_cases` + `case_staff`,
with a `planned` status and people without accounts), but it sits behind a Beta switch and only
the patient's own case list reads it. One quirk: joining as lead marks the patient as in surgery,
so picking a case days ahead would show the wrong status.
