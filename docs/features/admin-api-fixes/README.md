# Admin dashboard: calls that don't match their routes

## Goal

Every admin screen, on the web and the phone, sends what its route expects and shows what the route actually returns. Fix this before the work to make the two dashboards match (the parity plan comes after this one).

## Why this is needed

A read-only audit of both admin dashboards at `2c62c0d2` (29 Dec 2026) checked about 300 call sites and every local SQL statement in the phone's admin screens. Every route exists with the right method, but many screens read keys the route never sends, or send values the route never saves. A few of these lose data or report a success that didn't happen.

The full findings, with file:line on both sides, are in the lead's private folder (`firstline-private/admin-audit/`). This doc lists each fix and the phase it belongs to. Items about who can read what are listed only as S1, S2… and are described there, not here.

## Outcome we want

- No screen reports success for something that didn't happen.
- No screen loses or overwrites data because of a key mismatch.
- Every field a screen shows comes from a key the route really returns, checked by a test.
- The phone's local queries only name tables and columns that an admin's phone actually receives.

## Non-goals

- New features, or bringing the two dashboards to parity. That is the next plan.
- Building a real PowerSync upload queue (see D3).
- Adding new tables to phone sync (see D4).
- Restyling screens. Fixes keep today's layout and wording, except where the wording claims something false.

## Findings that shape the plan

| # | Finding | Where | Consequence |
|---|---------|-------|-------------|
| F1 | The web reads Mongo-era `_id` in several places, but the routes send `id`. | `denied-users/`, `shared/adminCreatedUsers.tsx`, `shared/PendingAdminCreatedUsers.tsx`, existing-users licence button | One theme. Add a guard test so `_id` doesn't come back in admin code. |
| F2 | `patient_intakes.mode` exists in the schema (`db/schema/patientIntake.ts:32`), but the POST route never writes it. | `app/api/admin/POST/patient-intake/route.ts` | No migration is needed. Check what the Telegram bot reads before the fix. |
| F3 | `download-encrypted` encrypts the stored bytes even when `backups.encrypted` is true. | `app/api/admin/POST/backups/[id]/download-encrypted/route.ts:57-60` | Encrypted backups downloaded this way can't be restored. The web and the phone both offer this button. |
| F4 | The PowerSync pending-queue, retry-all-failed and clear-completed-queue routes are placeholders that report success. | `app/api/powersync/*` | Admins think they retried or cleared something. |
| F5 | Signup creates pending users with `authorized = null` (`app/api/auth/signup/route.ts:164`). The phone counts new signups with `authorized = 0`. | `useStatisticsViewModel.ts` | The phone's "New" signups count is always 0. |
| F6 | The phone has no over-the-air updates. | `apps/mobile/package.json` | Phone fixes reach users only with the next store build. Pushing to `main` is still safe. |
| F7 | Admin routes answer a missing or expired session with 403. The web's session-expired modal waits for a 401. | 87 files under `app/api/admin` | The modal almost never opens. This is a cross-cutting change, so it gets its own phase (P4). |
| F8 | No other unmerged branch touches the files in P1-P3. `agent-setup-spike` touches only `server-setup` and `agent-prompts`. | `git diff origin/main...<branch>` (29 Dec) | P1, P2 and P3 can run side by side. |

## Decisions

- **D1. Fix the route when the route is wrong, the client when the client is wrong.** For a key mismatch, change the side that disagrees with the shared type in `@firstline/shared`. If the shared type itself is wrong, fix it too.
- **D2. Each fix gets a test that fails before the fix**: a route test for the shape it returns, or a view-model test for the keys it reads.
- **D3. Remove the fake PowerSync queue controls** (the tab, both buttons and the three placeholder routes) instead of building a queue. Nothing on the server records a queue to show. *(Q1)*
- **D4. The phone backup lists only the tables an admin's phone actually holds**, and names the ones that are server-only, instead of syncing new tables. *(Q3)*
- **D5. Phone screens with a fake action lose the action for now** (the Medical Orders CSV/PDF export). A real export comes in the parity plan. *(Q2)*
- **D6. 401 means "no or expired session", 403 means "signed in, not allowed".** One helper decides this, and every admin route uses it (P4). *(Q4)*

## Phases

One branch per phase, off `origin/main`. P1, P2 and P3 touch different files and run side by side.

### P1 — Data loss, wrong actions and access (web and server)  `fix/admin-api-p1`

- [ ] S1, S2 from the private register (access checks on two routes the admin screens use).
- [ ] Patient intake: the POST route saves `mode`. The editor shows the saved message after a reload. Check that the Telegram bot sends what the admin saved (F2).
- [ ] Existing users edit: changed specialties are saved (the view model sends the form's value). Error toasts read the server's `error`. Search results show approval dates.
- [ ] Existing users licence button opens the licence. The modal reads `licenses`. `get-medical-license` returns the user's name, not the admin's.
- [ ] Denied users: use `id`. Re-approve works, selecting one row selects one, and an empty id list is refused with 400.
- [ ] Admin-created user tables: the follow-up email sends the right id, and the "Follow-up Emails" column shows real data (F1).
- [ ] Backups: download an already-encrypted backup as stored, never re-encrypted (F3). The storage list shows `.firstline-backup` files.
- [ ] A guard test: no `_id` reads under `components/adminDashboard`.

**Done when:** each item has a test that failed before. In a browser on a scratch database: re-approve, specialty edit, intake reload and an encrypted backup download-then-restore all work.

### P2 — Wrong or blank data on web screens  `fix/admin-api-p2`

- [ ] Mission Join Requests: show names from `userFirstName` and `userLastName`. Search no longer crashes. Fix the shared `MissionRequestRow` type.
- [ ] Med Orders: the medication, dosage, frequency and quantity columns show the right fields. The CSV includes dates and medication.
- [ ] Admin Management: Start Date reads `adminStartDate`. An empty list shows the empty state instead of a spinner.
- [ ] Central notifications: the Announcement and Reminder filters stop causing 500s (map them to the database enum, or remove filters that can't match).
- [ ] Clear test data: the MedEvac filter works (the search route reads `patientType`, and rows carry their real type).
- [ ] PowerSync: remove the fake queue controls (D3). Load more on the processed queue asks for the next page. Uptime comes from the right field, or is removed.
- [ ] Translation service: the health response includes `config` and `download_progress`, so the two web cards show. This is a Python response-model change in `apps/translation-service/app.py`.
- [ ] Sending a notification to roles with no users returns 400 with a reason, and the web shows it.

**Done when:** each item has a test. A browser pass on a scratch database shows each screen filled in, with screenshots in light and dark.

### P3 — Phone admin  `fix/admin-api-phone`

- [ ] Medical Orders reads `med_orders` with columns the phone really receives. Remove the fake export (D5).
- [ ] Create user: specialties come from the shared catalogue, with a max of 2. Languages are required for Triage, and countries follow the server's rules.
- [ ] Statistics: count new signups as `authorized IS NULL` (F5). Compute last week and last month from local rows. Remove the ×10 fallback and fix the `denial_date = ""` quoting.
- [ ] Notifications history: show recipients and sender from fields that are synced, or hide the line.
- [ ] Backups: back up only tables the phone holds, and say which tables are server-only (D4). Don't hide a failed table behind "0 records".
- [ ] Translation: show the cache hit rate as sent (it's already a percentage).
- [ ] Patient Intake: the "last saved by" name stays after a save.
- [ ] User Feedback: attachment previews use the local cache (pass the right database object).
- [ ] Move to Denied calls `deny-existing-users`, as the web does.
- [ ] The New Signups badge is hidden when there is no count.
- [ ] A jest guard: every local SQL statement in the admin view models compiles against the client schema (method: `firstline-mobile-verify` → `references/local-sql-audit.md`).

**Done when:** phone types and jest pass, plus the web and shared suites (their guards scan `apps/mobile/src`). Simulator screenshots of Medical Orders, Statistics, Create user and Backups on the local stack.

### P4 — One rule for session errors, and the risky edges  `fix/admin-api-p4` (after P1-P3 are on main)

- [ ] One helper for admin routes: 401 with no or an expired session, 403 for signed in but not an admin. Move every `app/api/admin` route to it, with a guard test. Check first what the phone does on a 401 (sign out, or refresh) and keep that working.
- [ ] Forgot-password user search: exact email match, so it can't pick the wrong person (the web and the phone use the same route).
- [ ] Mission update: tell members only about fields that really changed.
- [ ] Dates and ids that don't parse return 400, not 500, in the routes the audit names.
- [ ] Phone list calls (backups, storage files) show errors instead of empty lists. `checkAdminApiHealth` treats a 5xx as unhealthy.
- [ ] Remove the `adminApi` methods that no screen calls.

**Done when:** the web session-expired modal opens on an expired session in a browser pass, the phone still signs out or refreshes as before on the simulator, and the guard lists every admin route.

## Shipping

- P1 goes to `main` alone: it changes access checks.
- P2 and P3 go together.
- P4 goes alone, last.
- Each push uses the lead's ship check (`firstline-web-verify` → `references/shipping-to-main.md`) and a live check after the deploy.
- P3 reaches phones with the next store build (F6).

## Open questions

| # | Question | Default |
|---|----------|---------|
| Q1 | Remove the fake PowerSync queue controls, or build a real queue? | Remove (D3). |
| Q2 | Phone Medical Orders export: remove it now, or build a real one now? | Remove now, build in the parity plan (D5). |
| Q3 | Phone backups: list only what the phone holds, or sync the missing tables to admins' phones? | List only what it holds (D4). |
| Q4 | Expired sessions: 401 everywhere, so the web modal opens? | Yes (D6). |

## Rules for agents working on this

- Read the root `CLAUDE.md`, `apps/web/components/adminDashboard/CLAUDE.md` and `apps/mobile/src/screens/admin/CLAUDE.md` first.
- One branch per phase, off `origin/main`. Merge `main` in, never rebase a pushed branch. Conventional Commits.
- Public repo: describe access fixes in neutral words in commits and docs.
- Every new `/api/admin` route needs a rule in `lib/demo/policy.ts`. Removed routes lose theirs.
- Add any new edge case found to this doc in the same PR.

## Tracking

| Phase | Status |
|-------|--------|
| P1 Data loss, wrong actions, access | not started |
| P2 Web screens | not started |
| P3 Phone admin | not started |
| P4 Session errors and edges | not started |

**Next task:** P1, P2 and P3 in parallel.
