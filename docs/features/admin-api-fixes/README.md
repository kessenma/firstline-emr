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
- **D4. (Replaced by Kyle's answer to Q3: the missing tables sync to admins' phones in P3B.)**
- **D5. (Replaced by Kyle's answer to Q2: the Medical Orders export becomes real in P3.)**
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

- [ ] Medical Orders reads `med_orders` with columns the phone really receives. Export makes a real CSV, and a PDF only if the app already has a generator (Q2).
- [ ] Create user: specialties come from the shared catalogue, with a max of 2. Languages are required for Triage, and countries follow the server's rules.
- [ ] Statistics: count new signups as `authorized IS NULL` (F5). Compute last week and last month from local rows. Remove the ×10 fallback and fix the `denial_date = ""` quoting.
- [ ] Notifications history: show recipients and sender from fields that are synced, or hide the line.
- [ ] Backups: a table that fails shows an error instead of "0 records". The missing tables come in P3B (Q3).
- [ ] Translation: show the cache hit rate as sent (it's already a percentage).
- [ ] Patient Intake: the "last saved by" name stays after a save.
- [ ] User Feedback: attachment previews use the local cache (pass the right database object).
- [ ] Move to Denied calls `deny-existing-users`, as the web does.
- [ ] The New Signups badge is hidden when there is no count.
- [ ] A jest guard: every local SQL statement in the admin view models compiles against the client schema (method: `firstline-mobile-verify` → `references/local-sql-audit.md`).

**Done when:** phone types and jest pass, plus the web and shared suites (their guards scan `apps/mobile/src`). Simulator screenshots of Medical Orders, Statistics, Create user and Backups on the local stack.

### P3B — Tables the phone backup misses, synced to admins' phones  `fix/admin-api-phone-sync` (after P3)

- [ ] Add the tables P3 lists as missing (from the audit: `legal_documents`, `legal_document_versions`, `patient_consents`, `mission_requests`, `organization_profile`, `user_agreements`, `notifications`, `notification_recipients`) to the admin-only `global` bucket in `apps/powersync-server/config/sync-rules.yaml`, and to the phone's client schema. Only the columns the phone needs; no secrets.
- [ ] Check bucket size against the sync bucket limit (`docs/features/chart-access-sync.md`), and sync only the last 30 days of notifications (Q5).
- [ ] The phone backup includes them. Sync-rule tests and a headless sync check (`firstline-mobile-verify` → `references/headless-sync-rig.md`) prove that an admin receives them and a doctor doesn't.

**Done when:** an admin's phone on the local stack syncs the new tables, a non-admin's doesn't, and a phone backup lists every table with a real count. Pushes alone (a sync-rule change).

### P4 — One rule for session errors, and the risky edges  `fix/admin-api-p4` (after P1-P3 are on main)

- [ ] One helper for admin routes: 401 with no or an expired session, 403 for signed in but not an admin. Move every `app/api/admin` route to it, with a guard test. Check first what the phone does on a 401 (sign out, or refresh) and keep that working.
- [ ] Forgot-password user search: exact email match, so it can't pick the wrong person (the web and the phone use the same route).
- [ ] Mission update: tell members only about fields that really changed.
- [ ] Dates and ids that don't parse return 400, not 500, in the routes the audit names.
- [ ] Phone list calls (backups, storage files) show errors instead of empty lists. `checkAdminApiHealth` treats a 5xx as unhealthy.
- [ ] Remove the `adminApi` methods that no screen calls.
- [ ] Admin notices (`POST /api/notifications/admin`) go only to approved accounts, not pending or denied ones (found in P2).
- [ ] The phone shows the route's `error` text when a send or save is refused, not only the status code.
- [ ] Phone New Signups leaves out denied users (`authorized = false`), as the Denied list holds them (found in P3). Check whether the web list does the same.
- [ ] Patient intake's confirmation message is saved but nothing sends it: send it after intake, or remove the field. Pick the smaller change and say which (found in P1).

**Done when:** the web session-expired modal opens on an expired session in a browser pass, the phone still signs out or refreshes as before on the simulator, and the guard lists every admin route.

## Shipping

- P1 goes to `main` alone: it changes access checks.
- P2 and P3 go together.
- P3B goes alone (sync-rule change).
- P4 goes alone, last.
- Each push uses the lead's ship check (`firstline-web-verify` → `references/shipping-to-main.md`) and a live check after the deploy.
- P3 and P3B reach phones in one TestFlight build after both are on `main` (F6, Q7).

## Decisions from Kyle (29 Dec 2026)

| # | Question | Decision |
|---|----------|----------|
| Q1 | Fake PowerSync queue controls | Remove them (D3 stands). |
| Q2 | Phone Medical Orders export | Build a real export now. D5 is replaced: P3 makes the CSV real through the app's existing share path, and makes the PDF real only if a PDF generator is already in the app (no new native module). |
| Q3 | Phone backups miss tables the phone never receives | Start syncing those tables to admins' phones. D4 is replaced by phase P3B. |
| Q4 | 401 for an expired session across admin routes | Yes (D6, P4). |
| Q5 | How many notifications admins' phones hold (P3B) | The last 30 days. |
| Q6 | Patient consents on admins' phones (P3B) | Sync them. |
| Q7 | When the phone fixes go out | One TestFlight build once P3 and P3B are on main. |

## Open questions

None open. Q5-Q7 were answered on the survey board `admin-api`.

## Rules for agents working on this

- Read the root `CLAUDE.md`, `apps/web/components/adminDashboard/CLAUDE.md` and `apps/mobile/src/screens/admin/CLAUDE.md` first.
- One branch per phase, off `origin/main`. Merge `main` in, never rebase a pushed branch. Conventional Commits.
- Public repo: describe access fixes in neutral words in commits and docs.
- Every new `/api/admin` route needs a rule in `lib/demo/policy.ts`. Removed routes lose theirs.
- Add any new edge case found to this doc in the same PR.

## Tracking

| Phase | Status |
|-------|--------|
| P1 Data loss, wrong actions, access | on main (d425a76c, 29 Dec) |
| P2 Web screens | on main (219e933e, 29 Dec). MedEvac filter removed: the MedEvac table was dropped in migration 0010. Announcement/Reminder filters removed: those types live in admin notices. |
| P3 Phone admin | on main (219e933e, 29 Dec). CSV export is real; PDF removed (the app can show PDFs but not make them). |
| P3B Missing tables synced to admins | on main (ecf695d6, 29 Dec). Legal documents and versions, user agreements, patient consents and mission join requests reach admins' phones. Notifications and the organization profile stay on the server: PowerSync can't hold a moving 30-day window, and the organization profile is kept out of sync rules on purpose. The phone backup shows them as "Kept on the server". |
| P4 Session errors and edges | done; 109 of 147 admin and PowerSync routes use one `requireAdmin` (the data-exchange routes keep their own 401/403 wrappers; 4 routes are open by design). Patient intake's confirmation message is now sent. A destructive restore refuses tables the file lacks. |

**Next task:** TestFlight build with P3 and P3B (Q7), then the parity plan.

The translation-service part of P2 goes live only when that service is redeployed in Coolify. The deploy workflow doesn't build it.
