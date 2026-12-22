# Mission scoping: spike

Status: spike only, nothing built. Question: should mission membership limit which patients a
staff member sees? This page lists what missions are in the code today, what scoping by mission
would change in the server routes and in phone sync, the options, and the open questions.

Read on `main` at 25b8e923. Paths are from `apps/web/` unless they start with `apps/` or
`packages/`.

## What missions are today

- **Table** `missions` (`db/schema/missions.ts`): name, country, city, hospitals (JSON),
  status (`planned`, `active`, `completed`), start and end dates, `is_active_intake`, a group
  chat thread, URLs.
- **Patients** carry `patients.mission_id` (nullable, `ON DELETE SET NULL`). `POST /api/patient`
  takes the client's `missionId`, else the mission marked as the active intake mission
  (`lib/missions/getActiveIntakeMission.ts`), else none. The chart's Patient Info lets staff
  change it (`PATCH /api/patient/{id}` maps `missionId`; the phone writes `mission_id` through the
  same route). Visits (`patient_encounters.mission_id`) and anesthesia cases
  (`surgical_cases.mission_id`) also carry a mission.
- **Staff** carry `users.missions` (text array of mission ids). It is filled when an admin
  approves a join request (`POST /api/admin/POST/review-mission-request`, logged in
  `user_profile_logs`), when an admin assigns members (`assign-mission-members`), and when an
  account is approved (`approve-users`; missions picked at sign-up arrive as join requests,
  `POST /api/auth/signup`). A member can leave
  (`/api/missions/{missionId}/leave`). Nothing removes members when a mission ends.
- **What membership gates today**: mission files only (`lib/storage/mediaAccess.ts`, mission
  kind: members, or every staff member while the organization setting `missionFileAccess` is
  `open_missions`, the default), and FHIR API clients and auto-send rules whose patient scope is
  "missions" (`fhir_api_clients.mission_ids`, `lib/fhir/autosend`).
- **What it does not gate**: patient lists, charts, messages and sync. The mission is a filter
  the user picks on the web dashboard (`MissionFilterSection`) and on the phone
  (`apps/mobile/src/hooks/usePatients.ts`, `mission_id IN (...)`), and the "my missions" list on
  the phone profile (`useMyMissions`).
- **Sync**: `missions` and `mission_attachments` reach every approved account in
  `reference_data`; `users.missions` rides along in the users rows
  (`apps/powersync-server/config/sync-rules.yaml`).

## What scoping by mission would mean

### Server routes

- One rule, next to the chart rule (`packages/shared/src/care-team/chart-access.ts` and
  `lib/patient/chartAccess.ts`): "the patient's mission is one of the viewer's missions", with the
  exceptions decided below (admins, patients without a mission, care-team members, remote
  specialists).
- Every list route would filter by it: `GET /api/patient` (active, all), `patient/archived`,
  `patient/unassigned-specialty`, `patients/search`, follow-ups, the messages patient search,
  the admin views that list patients.
- Chart routes already go through `checkChartAccess` (`lib/patient/chartAccessDb.ts`), so one
  added condition there covers notes, lists, visits, orders, media, calls and anesthesia.
- Patient create: a patient made by someone outside the active intake mission would land in a
  mission they can't see. Create would have to pick one of the creator's missions.
- Mission changes on a patient (Patient Info) become access changes: moving a patient to another
  mission hides it from the old mission's members. That needs a confirmation and a record.

### Sync (PowerSync)

- Sync rules can't join, so "patients of my missions" needs either a parameter query per mission
  (`SELECT mission_id FROM user_missions WHERE user_id = request.user_id()`) over a real table
  (`users.missions` is an array column; a `user_missions` table kept in step by the routes above,
  or a trigger) or a server-kept access table like the one the chart-access work uses.
- A bucket per mission is cheap (few missions per user) compared with a bucket per chart. Child
  tables (notes, lists, visits, orders, media, anesthesia rows) carry `patient_id`, not
  `mission_id`: each would need the patient's mission copied onto it (and kept current when a
  patient moves), or go through a per-patient bucket.
- Patients with no mission need a home: a "no mission" bucket for everyone, or only for admins
  and triage.
- Moving a patient between missions moves its rows between buckets: phones of the old mission
  drop the chart on the next sync, which is right but surprising mid-shift.

## Options

1. **Not now** (the default in the privacy plan): keep missions as a filter. Chart access stays
   care team, specialty and recorded 24-hour looks.
2. **Lists only**: the dashboard shows the viewer's missions first (or only), with an "all
   missions" switch. No access change, no sync change. Small.
3. **Triage only**: triage see patients of their missions plus patients without one; doctors keep
   care team and specialty. Medium (routes, a sync bucket per mission for triage).
4. **Everyone except admins**: as 3 for every account, with care-team membership and 24-hour
   looks as the way across missions. Large; needs memberships kept current.

## Open questions

- Are memberships kept up to date? Remote doctors often belong to no mission; nothing removes
  members when a mission completes.
- Patients with no mission (created before missions, or with no active intake mission): who sees
  them?
- Does a completed mission still scope its patients (follow-ups after the trip), or do they
  return to everyone?
- Should moving a patient to another mission need an admin, or be recorded in the chart access
  record?
- Do FHIR clients' mission scopes and the mission files setting stay separate, or follow the same
  rule?
