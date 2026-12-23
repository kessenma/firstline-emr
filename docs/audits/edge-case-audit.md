# Edge case audit: phone and web (Dec 2026)

Status: audit done (written on `audit/edge-cases`, from `main` at `dfcda70f`), Phase 1 merged,
Phase 2 fixed on `fix/phone-session-state` (not merged), Phases 3-5 open.

What was looked at: state that goes stale between screens, buttons out of reach, form layout,
client calls to routes that don't exist, database and sync drift, and who can see what.
Five read-only passes over the code, then checks on a Pixel 9a against the demo.

Security and privacy findings are kept out of this public repository until they are fixed
(same rule as the compliance plan). This file only says how many there are and which phase
picks them up.

## How to work this doc

- One phase per agent, in order. Check `git status` and `git log` first: other threads work in
  this repo.
- Read the phase's findings, fix, add tests next to the code (`src/utils/__tests__/` for pure
  logic), run the checks in Phase 0, commit per finding or small group, push the branch.
- Never merge. Kyle merges.
- Tick the boxes and add a line to the changelog at the end.

## Phase 0: setup

- Node: `export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH`.
- Install: `pnpm install --frozen-lockfile --filter mobile... --filter web...`.
- Checks: `pnpm --filter mobile check-types` (0 errors), `cd apps/mobile && npx jest` (baseline
  on this branch: 1000 passed, 4 failed in the 4 known unrelated suites: App, AdminContext,
  adminApi, SharedComponents), commitlint from the repo root.
- Phone: Pixel 9a release build and JS-only reinstalls are described in the
  `firstline-mobile-verify` skill. Demo: Try the demo → Continue.

## Phase 1: account type, profile, offline queue, chart reuse (done)

| ID | What was wrong | Fix |
| --- | --- | --- |
| ST-1 | Profile kept the account type it loaded at first; a switch in Settings didn't show (seen on the Pixel) | Profile follows the signed-in user and reloads on foreground (`useProfileViewModel.ts`, `utils/profileSync.ts`) |
| ST-1 | Any profile edit sent the old account type back to the server | Save sends only changed fields |
| ST-1 | Save reply lacks email/photo and replaced the loaded profile | Reply is laid over the loaded profile; AuthContext updated too |
| ST-1 / API-5 | Switcher treated "sync not connected" as offline, kept refused changes locally, deleted failed queue items, posted to a route with no POST | `OfflineAccountSwitcherService.ts`: server first, queue only when unreachable, refusals shown |
| ST-2 | Every sync start deleted ALL `offline_queue` rows: queued staff/Telegram messages, translations, photos | Switcher touches only its own rows |
| ST-3 | Opening patient B while A's chart was open reused A's screen and state | `getId` per patient, provider keyed on the id |
| UI-1 | Profile Save/Cancel at the end of a long page, Cancel under the tab bar (seen on the Pixel) | Sticky footer above the tab bar while editing (`utils/tabBarLayout.ts`) |

- [x] Tests: `profileSync.test.ts`, `tabBarLayout.test.ts`, `OfflineAccountSwitcherService.test.ts`
- [x] Pixel: switch Doctor ↔ Triage with Profile open; footer in reach
- [x] Pixel: ST-3 reproduced on the old build (a height typed for one patient showed on the next
  patient opened by link) and gone on the fix (new chart opens fresh; Back returns to the first
  patient with its edit intact)

## Decisions from Kyle (2026-12-20)

| Question | Decision |
| --- | --- |
| Urgent security fixes | Push to main as soon as tests pass |
| Who changes account type / specialties | Admins directly; others send a request an admin approves, logged in the user's profile log |
| Sticky Save / Cancel | Every edit form, through one shared form component so the UX is the same everywhere |
| Merging | Merge to main as each phase is done and checked |
| Remaining phases | One phase at a time, in order |
| Demo visitors sharing accounts | Each visitor gets their own experience (a per-visitor pseudo user, e.g. by session); planned as its own package |

## Phase 2: sign-in and sign-out state (phone) (done on `fix/phone-session-state`, not merged)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| ST-5 | P1 | Approved while in the waiting room: Home stays "Loading…", nothing syncs until relaunch | Every sign-in (pending too) goes to `AuthContext.login`; approval calls `markApproved` (stores it, starts sync, reads rights) |
| ST-6 | P1 | "Sign out" on the agreement prompt and in the waiting room skips `AuthContext.logout` | Every sign-out is `AuthContext.logout` (clears tokens, closes the database, emits `onSignedOut`); App.tsx only follows |
| ST-10 | P2 | Three copies of the user (App, AuthContext, Profile); tab colour stays on the old role after a switch (seen on the Pixel) | App.tsx keeps no user: `SessionGate` and `MainNavigator` read `useAuth()`; profile and photo saves go through `updateUser` |
| ST-11 | P2 | Home, Messages and Profile remount when App re-renders (new `onLogout` each render; seen on the Pixel: a theme change dropped a Profile edit) | Tab screens are module-level components; `onLogout` props removed |
| ST-14 | P2 | "Signed in" decided from two token keys | Only TokenStorage's `auth_token` (expiry checked); the old `authToken` key is no longer read and is removed at launch |
| ST-15 | P2 | Sign out and in again opens a second database on the same file | `PowerSyncService.closeForSignOut`; `initialize` closes a handle left open |
| ST-22 | P3 | `AdminContext` reads the user once at launch | Follows `useAuth().user`; admin session only for the user who started it (`utils/adminSession.ts`) |

The private-register items for this phase are fixed on the same branch (see the private copy).
`GET /api/user/{id}` now answers `isAdmin` too.

- [x] Tests: `sessionUser.test.ts`, `transcriptionJobScope.test.ts`, `adminSession.test.ts`,
  `AuthContext.test.tsx`, `TranscriptionJobsContext.test.tsx`, `AdminContext.test.tsx` (was
  failing, passes now), `useCallDirectoryStore.test.ts`, `PowerSyncService.signOut.test.ts`
- [x] Pixel: account type switch on the old build left the tab tint on the old role; on the fix
  it follows both ways (Doctor ↔ Triage) without relaunch
- [x] Pixel: Profile → Logout, then Enter the demo again in the same run: one database opened
  (no second handle, no busy errors), patients load
- [x] Pixel: Profile edit survives a dark/light switch on the fix; the old build dropped it
- [ ] Waiting room approval and the agreement prompt's Sign out can't be reached on the demo:
  covered by `AuthContext.test.tsx` only

## Phase 3: buttons in reach, sticky form footers (phone) (done on `fix/form-layout`, not merged)

Root cause (UI-18): no shared bottom inset. The tab bar floats over screens (50 pt + safe area),
the Data Preferences pill adds ~56 pt, and Android draws edge to edge. Build one helper (start
from `utils/tabBarLayout.ts` and the anesthesia `KeyboardForm`) and move forms onto it.

| ID | Sev | Finding | Where |
| --- | --- | --- | --- |
| UI-2 | P1 | Android: 5 tab screens use core `SafeAreaView` (no-op on Android): headers under the status bar | `HomeScreen.tsx:156` and 4 more |
| UI-3 | P1 | Android chart Messages: composer stays under the keyboard | `TelegramMessagingView.tsx:84-92,244-247` |
| UI-4 | P2 | Patient Info edit: Save at the top, weight/height at the bottom; drags collapse the sheet | `PatientInfoView.tsx:271-312` |
| UI-5 | P2 | Full-height sheets: last control on the home indicator / nav bar | `TelegramMessageInput.tsx:487`, `ExpandableFAB.tsx:156` |
| UI-6 | P2 | Dashboard: last card's actions under the tab bar; first tap after search only closes the keyboard | `MobilePatientDashboardTable.tsx:356-375` |
| UI-7 | P2 | Home FAB overlaps the tab bar (Android) / pill (iOS) | `HomeScreen.tsx:434` |
| UI-8 | P2 | Create Patient button at the end of ~15 fields; errors shown at the top | `CreatePatientScreen.tsx` |
| UI-9 | P2 | Signup: Next under the gesture bar, Back under the Dynamic Island | `SignupScreen.tsx` |
| UI-10 | P2 | Note / RX / Med order: Publish at the end of the scroll | note and order sheets |
| UI-11 | P2 | Vitals and list-item sheets: footer inside the scroll, under the number pad | form sheets |
| UI-12 | P2 | Admin forms: no `keyboardShouldPersistTaps`, no keyboard avoidance | admin sections |
| UI-13 | P2 | Demo banner: keyboard offsets short by the banner height | `DemoFrame` users |
| UI-14 | P2 | Modals with inputs: no keyboard avoidance, no bottom inset | modals |
| UI-15 | P3 | Data Preferences: Continue at the end of a 90 % scroll | `DataOnboardingSheet` |
| UI-16/17 | P3 | Tap targets under 44 pt / 48 dp without `hitSlop` | various |

Rule for every edit form: Save/Cancel in a footer above the tab bar (or the keyboard when it
is open), never at the end of a long scroll. Kyle's decision: build ONE shared form component
(scroll body + sticky footer + keyboard handling, from `KeyboardForm` and `utils/tabBarLayout.ts`)
and move every edit form onto it, Profile first, so the UX is the same everywhere. Full list of screens and a Pixel check list:
private copy of the layout pass (ask the lead).

The shared pieces: `components/form/FormLayout.tsx` (`FormLayout` + `FormFooter`: scrolling body,
footer above the tab bar / safe area / keyboard, Hide keyboard button, status and error line
next to the buttons, works in a sheet via `rawContent`), `components/form/keyboard.ts`
(`useKeyboardOverlap`, measured in the keyboard's own coordinates), `SheetFollower`,
`hooks/useBottomChrome.ts` (`useBottomChromeInset`: tab bar, Data Preferences pill, safe area).
Pure math with tests: `utils/formLayout.ts`, `utils/tabBarLayout.ts`, `utils/minimizedSheets.ts`.

- [x] UI-18 one bottom inset (tab bar 58 pt pinned to NavigationBar by a test, pill height,
  BottomSheet no longer assumes 50)
- [x] UI-1 follow-up, UI-4, UI-8, UI-10, UI-11, UI-15: Profile, Patient Info, Create Patient,
  note / RX / med order, vitals / list item and Data Preferences on `FormLayout`
- [x] UI-9 signup on `FormLayout` (header from the safe area, step bar as the footer)
- [x] UI-14 Missions create/edit on `FormLayout`; Cancel prescription, backup passphrase and
  user details modals lift by the measured keyboard overlap
- [x] UI-12 admin list and 15 section scroll views take the first tap with the keyboard up;
  the list ends above the keyboard
- [x] UI-2 the last core `SafeAreaView` tab screen (Admin) pads by `androidStatusBarInset`
  (Notifications and Profile cherry-picked from main's fix)
- [x] UI-3, UI-13 chart Messages and the staff thread composer: measured overlap instead of
  a KeyboardAvoidingView with a guessed offset
- [x] UI-5 media sheet FAB and chart Messages in a sheet clear the home indicator / nav bar
- [x] UI-6, UI-7 dashboard list and Home FAB take `useBottomChromeInset`
- [x] UI-16/17 note card actions, thread / chart messages headers, Profile header, search
  clear, mission image badge, patient card actions (48 dp on Android)
- [ ] Left: `PatientSearchModal` still uses a KeyboardAvoidingView with a fixed offset (UI-13);
  ChangePassword / Feedback / TOTP / ForgotPassword sheets are short and not on `FormLayout`
  yet; iPhone not checked on a device (Pixel only)

## Phase 4: calls that go nowhere or hide failures (done on `fix/broken-api-calls`, not merged)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| API-3 | P1 | Phone admin "Edit user" says saved, sends nothing | `PATCH /api/user/{id}` with the changed names (`adminApi.updateUser`, `utils/adminUserEdit.ts`); refusals shown, form stays open; email read-only (the route never changes it) |
| API-4 | P1 | Phone "Create New User" posts to a missing route | Posts to `/api/admin/POST/create-user`; says when the setup email didn't go out |
| API-6 | P2 | Phone media storage delete / bulk delete: missing routes | Hidden: "Browse only. Deleting stored files isn't available yet." (needs a server route with demo rules and an audit entry) |
| API-7 | P2 | Phone Telegram bot settings: all 4 calls 404 | Section rebuilt as "Telegram Intake Messages" on `/api/admin/{GET,POST}/patient-intake`, like the web |
| API-8 | P2 | Web chart Telegram chat stops updating after one SSE error | Polls the thread's own route every 15 s, retries the live stream after a minute; polling service removed |
| API-9 | P2 | Web toast "mark read": missing route | `PATCH /api/notifications/{id}`; failure shown |
| API-10 | P2 | Web sync queue single "Retry": missing route | Button removed (queued changes live on the phones; no route retries one item) |
| API-11 | P2 | Web users "Export CSV": missing route | Reads `/api/admin/GET/existing-users` (`lib/admin/existingUsersCsv.ts`) |
| API-12 | P3 | Phone "Clear Test Data": missing route | Section says to use the web admin's Clear Test Data; old view model removed |
| API-13 | P2 | Web "Refer" uses the collection PATCH; refusals invisible | `updatePatient` (per-patient route, clearance check); refusal in a toast |
| API-14 | P2 | Phone preference toggles drop write failures | `utils/userSettingsSave.ts`: "Changed on this phone only" (chart view, translation model, call transcription) or old value back with "Setting not changed" (notifications, Wi-Fi only sync) |
| API-15 | P2 | Doctor signup: licence upload failures swallowed | Signup names the licences that didn't upload and where to add them |
| API-18 | P2 | Phone Telegram queue: one refused item blocks the rest | `utils/telegramQueueDrain.ts`: refused items marked and skipped, banner with Discard |
| API-19, 20 | P3 | Dead web callers of missing routes | Removed (`/complete-signup`, MessagesPolling, MessageThreadView(Model), NotificationBell, `handleDoctorNoteSave`) |
| API-21 | P3 | apiClient 401 doesn't clear the token | Already fixed in Phase 2 (401 → `sessionEvents.onUnauthorized`) |
| API-22 | P3 | APNs debug call without a token | Sends the session |
| API-23 | P3 | Route-scan test passes while 8 phone calls miss routes | `@firstline/shared/api-scan`: phone `apiUrls.test.ts` and web `app/api/clientRoutes.test.ts` read every literal, check routes and stated methods; on `origin/main` they list the 8 phone and 10 web misses |
| ST-13 | P2 | Web call directory cache shared by everyone on the browser | Cache carries an owner (user id), emptied on sign-out (phone side was done in Phase 2) |

Plus a private-register item (see the private copy). API-2 and API-17 are another branch's.

- [x] Tests: `apiFailure`, `adminUserEdit`, `patientIntakeMessages`, `userSettingsSave`,
  `signupLicenses`, `telegramQueueDrain`, `adminApi` (was failing, passes now), `apiUrls`
  (widened), web `translation/sessionChecks`, `existingUsersCsv`, `useCallDirectoryStore`,
  `clientRoutes`, shared `api-scan`
- [x] Pixel (JS-only build against the demo, admin role): see the changelog line

## Phase 5: data and sync correctness (done on `fix/data-sync`, not merged)

| ID | Sev | Finding | Fix |
| --- | --- | --- | --- |
| DB-1 | P1 | Notes written on the phone reach the server with no author (`authorId` vs `authorID`) | Route reads both, falls back to the sender for a new note (`lib/notes/noteAuthor.ts`); phone also sends `authorID` |
| ST-8 | P1 | After one upload the chart shows only that photo until reopened | Uploaded photos listed next to the synced ones, dropped when their row arrives (`utils/chartPhotos.ts`) |
| ST-9 | P1 | Offline patient photos are queued but nothing uploads them | Copied into the app folder, drained by `usePatientPhotoQueueDrain` (own `offline_queue` rows only, `utils/patientPhotoQueue.ts`); refusals kept with Discard in the Images tab |
| DB-6 | P2 | A refused phone upload is dropped when another table in the batch succeeds | No answer / 401 / 408 / 429 keep the batch; 5xx retried 15 min; other refusals listed in the sync sheet (`uploadRefusals.ts`); an edit of an unknown note gets 409 and the phone sends the whole note (DB-12) |
| ST-12 | P2 | Patient Info edit sends every field (overwrites a colleague's change) | Sends only changed fields, emptied ones as null (`utils/patientInfoPatch.ts`) |
| DB-3 | P2 | Same row in several buckets with different columns: admins lose `unit_system` and user fields | One column list per table in every bucket; `uploadRoutes.test.ts` compares them and checks them against the phone schema |
| DB-9 | P3 | `SELECT *` sends patient columns phones don't use | `patients` listed by name; history columns and one server-only column no longer sent |
| — | P2 | Only admins synced `patient_media`: other users lost a photo once the chart closed | New bucket `chart_media` (every approved user) |
| DB-5 | P2 | Unused views pin every column of `patients`/`notes`: a future DROP/ALTER fails at deploy | Migration `0082_drop_unused_sync_views`; `user-functions.sql` no longer creates them |
| DB-4 | P2 | Publication name setting has no effect (PowerSync reads `powersync` only) | Setup and configure scripts create/check `powersync`; the setting is gone from config and docs |
| ST-19/21 | P2/P3 | Web profile forms reset on tab focus, and send a stale account type | Load keyed on the user id, never resets while editing; Save sends changed fields only (`profilePatch.ts`) |
| ST-16 | P3 | Query hook keeps old rows on param change / sign-out | Rows cleared when the query changes, is off or the database closes |
| ST-17 | P3 | Single-slot service listeners | Any number per event (`utils/listenerRegistry.ts`); `addEventListener` returns its own remover |
| ST-18 | P3 | Server info cached until relaunch (one of three preference items) | Five-minute cache, asked again on foreground |
| DB-8 | P3 | Phone `users` columns nothing fills | Removed with their readers; test: phone declares no `users`/`patients`/`patient_media` column the rules don't send |

Checked clean: fresh baseline vs upgraded database identical (except `uuid-ossp`), no schema
drift from drizzle-kit, `seed-demo` runs.

- [x] Tests: `noteAuthor`, `apiPayload`, `uploadOutcome`, `PowerSyncService.upload`, `chartPhotos`,
  `patientPhotoQueue`, `useMediaUpload`, `patientInfoPatch`, `uploadRoutes` (column checks),
  `profilePatch`, `usePowerSyncQuery`, `listenerRegistry`, `StaffBotService.serverInfo`
- [x] Migration 0082 on a scratch Postgres: with the old views a column drop on `patients` fails,
  after 0082 it goes through; fresh install = upgrade; drizzle-kit check clean
- [x] Sync rules on a local PowerSync stack (`scripts/openemr-test/powersync`): every bucket's
  copy of a `users` row has the same columns; a non-admin doctor gets `patient_media`
- [x] Web (local dev server): a profile edit survives a tab-focus session refresh (the old code
  reset it), and Save sent `{"firstName": …}` only, leaving an account type changed meanwhile
- [x] Pixel (JS-only build against the demo): see the changelog line
- [ ] Left (P3): DB-7 (CI job for the upgrade-path catalog diff), DB-10 (shared account-type and
  gender lists wider than Postgres; overlaps Phase 6), DB-11 (move non-journal SQL to
  `db/migrations/manual/`), ST-18 (chart-view and Wi-Fi-only caches not per user, Wi-Fi-only
  override never cleared), DB-8 rest (`admin_notifications` title/audience flags,
  `notifications` tables without a rule). Also seen: 30 phone schema tables declare an `id`
  column, which the PowerSync SDK warns about at every start ("custom id columns are not
  supported").

Deploy: no app update is needed. After the sync-rule change PowerSync reprocesses the rules,
and phones download the changed buckets again on their next sync, without signing out:
`reference_data` (every patient and note), `global`, `user_data`, `staff_directory`, plus the
new `chart_media` once. An app from before this branch ignores columns it doesn't declare and
keeps an empty `telegram_access_hash` column. Migration 0082 drops views only (no data).

## Phase 6: account type and specialty changes need an admin (done on `feat/profile-change-requests`, not merged)

Kyle's decision: admins change a person's account type and specialties directly; everyone else
sends a request that an admin approves (the `profile-update-requests` flow and
`lib/profileUpdateHelpers.ts` already exist and list both fields). Each change, approved or
direct, is written to that user's profile log. Phone: the Settings switcher stays admin-only;
the Profile form's type/specialty pickers become "Request a change" for non-admins. Web: same.

| Where | Before | Now |
| --- | --- | --- |
| `PATCH /api/user/{id}` | Saved account type and specialties from any profile form | Only an admin: others get 403 `ADMIN_APPROVAL_REQUIRED`, nothing written (a value equal to the stored one is not a change). Values checked against the Postgres enums, gender too (400, was a 500). An admin's change is logged as an admin action, own profile included |
| `PATCH /api/user-settings/{id}` | Also saved specialties (no log entry) | Ignores specialties |
| `POST /api/profile-update-requests` | Cookie only (the phone couldn't use it), value unchecked, current value from the client, 409 on a second request | Cookie or Bearer, value checked, current value from the database, one open request per person and field: a new one replaces the open one's value (200 `replaced`) |
| `PATCH /api/admin/profile-update-requests/{id}` | Status, change and log in one transaction, decline not logged, value unchecked | Approve and decline both logged in the same transaction as the change (a decline keeps old = new and names the value asked for); 409 if reviewed meanwhile, 422 if the stored value can't be stored (left open to decline) |
| Phone Profile | Specialties editable by everyone | Non-admins: account type and specialties read-only with "Request a change" (sheet on the shared FormLayout) and "Requested: … Waiting for an admin."; a save never sends the two fields. Admins unchanged |
| Web profile | Account type and specialties editable by everyone | Same as the phone (dialog); admins keep the pickers |
| Web admin requests | Never loaded (waited for a Bearer token web sessions don't have) | Loads, approve/decline work, counts cover every status, a profile log per row and in the review dialog |
| Profile log views (web) | Field / old / new only | Plain field names and "Request approved" / "Request declined (asked for: …)" with the admin's note |

Shared rules: `@firstline/shared/user` `profileChanges.ts` (stored account types = the Postgres
enum, a web test compares them; DB-10 for the server's checks). The phone admin area already had
a requests list with approve/decline (`components/admin/sections/profileUpdateRequests`): wired,
unchanged. The phone has no profile log view.

- [x] Tests: `profileChangeRequests.test.ts` (routes: refuse, allow, request, replace, approve,
  decline, log in the same transaction with rollback, validation), `profilePatch.test.ts`,
  `components/user-profile/profileChangeRequests.test.ts`, shared `profileChanges.test.ts`,
  phone `utils/__tests__/profileChangeRequests.test.ts`, `useProfileViewModel.requests.test.ts`
- [x] Real Postgres (scratch, baseline + seed): the routes end to end as a triage user and an
  admin; web pages on a local dev server (non-admin profile and request dialog, admin approve and
  decline, profile log with the decision)
- [x] Pixel (JS-only build against the demo, which runs main): non-admin read-only fields with
  "Request a change", both sheets, admin pickers, phone admin requests list; nothing sent
  reached the demo (main refuses the phone's token on the request route)
- [ ] Left: no migration, so two requests sent at the same instant can both stay open (no
  partial unique index); an admin's direct change leaves an open request for that field open

## Phase 7: a demo of one's own

Kyle's decision: each demo visitor gets their own experience, e.g. a pseudo user per demo
session, so one visitor's changes (account type, profile, data) don't show for the others.
Needs its own short plan first (how far the copy goes: account only, or the patients too;
cleanup; limits per address).

Step A (an account per visitor, patients shared) is done on `feat/demo-per-visitor`; the
patients-per-visitor spike and its recommendation are in `docs/features/demo-per-visitor.md`.

## Security and privacy

Items from the privacy pass and the other passes are in the private register on the Mac mini.
They are fixed in their own branches after Kyle says go.

## To do later

- [ ] Stop writing the fixed review notes on withdrawn and closed profile update requests
  ("Withdrawn by the person who asked.", "Closed: an admin changed this directly.") once all
  phones run 1.0.139 or later: older builds read only the note to tell those requests apart.
  Keep `requestOutcome` reading the notes for rows already stored.

## Changelog

- 2026-12-20: audit written; Phase 1 fixed (6 commits), checked on the Pixel, merged to main.
- 2026-12-20: Phase 2 fixed on `fix/phone-session-state` (7 commits + this note), checked on the
  Pixel against the demo; jest 1063 passed, 3 known failing suites (AdminContext now passes).
- 2026-12-20: Phase 4 fixed on `fix/broken-api-calls` (18 commits + this note): web 2501 pass,
  0 fail; jest 1200 passed, failing suites App, SharedComponents and LoginScreen.demoEntry
  (the last one fails on `origin/main` too; adminApi passes now). Pixel against the demo:
  admin user edit saved and showed "Saved" (name put back afterwards), intake messages saved
  and put back, media storage shows browse only with no delete, Clear Test Data points to
  the web admin. The demo server runs main, so the web fixes and the translation session
  checks were not seen on the phone; translation, signup licences and the Telegram queue
  were covered by tests only.
- 2026-12-20: Phase 3 fixed on `fix/form-layout` (20 commits + this note, on top of
  `fix/broken-api-calls`): one shared form layout, every edit form listed above moved onto it.
  jest 1212 → 1237 passed, failing suites App and SharedComponents before and after; types 0
  errors at every commit. Pixel against the demo (JS-only builds, before/after): Profile,
  Create Patient, Patient Info, a SOAP note, Add medicine and Edit temperature keep Save /
  Cancel above the tab bar and above the keyboard, the last field scrolls clear of the footer,
  and Cancel / Hide keyboard work on the first tap with the keyboard up. Nothing typed or
  changed on the demo (Profile's Save was tapped with its values unchanged). Found on the
  Pixel and fixed: Create Patient's tabs filled the screen, and a sheet
  that opens with a field focused (Add medicine) left its footer under the keyboard.
- 2026-12-21: Phase 5 fixed on `fix/data-sync` (13 commits + this note, on top of
  `fix/form-layout`): web 2532 → 2545 pass, 0 fail; jest 1237 → 1302 passed, failing suites
  App and SharedComponents before and after; shared 584; types 0 errors at every commit; one
  migration (0082, views only). Pixel against the demo (JS-only build): Patient Info Save with
  nothing changed sent nothing; changing City logged `Saving: city` only and the server had it
  (put back to its old value the same way); staff thread participants and the call
  directory's contacts load with the slimmer `users` table. The demo runs main and blocks
  uploads, so the photo fixes, the sync rules and the web changes were checked by tests and on
  a local stack / dev server instead.
- 2026-12-21: Phase 6 done on `feat/profile-change-requests` (8 commits + this note, on top of
  `fix/data-sync`): web 2545 → 2570 pass, 0 fail; jest 1302 → 1318 passed, failing suites App
  and SharedComponents before and after; shared 584 → 591; types 0 errors (web: the known
  `migrate-license-keys` one) at every commit; no migration. Routes checked end to end on a
  scratch Postgres and the web pages on a local dev server. Pixel against the demo (JS-only
  build): a demo doctor sees account type and specialties read-only with "Request a change",
  the sheets fit above the tab bar (title shortened after the first look), the demo admin keeps
  the pickers. The demo runs main, so sending a request there is refused (the sheet says so)
  and the pending state, approval and the log were checked locally only.
- 2026-12-21: Phase 8 part 1: route checks, on `fix/route-access` (9 commits + this note, on top
  of `feat/profile-change-requests`): web 2570 → 2606 pass, 0 fail; jest 1318 passed, failing
  suites App and SharedComponents before and after; shared 591 → 594; types 0 errors (web: the
  known `migrate-license-keys` one); no migration. Checked by route tests (no database).
- 2026-12-21: phone changes on `fix/phone-protections` (5 commits + this note, on top of
  `feat/profile-change-requests`): sign-in tokens move to the Keychain / Keystore (no
  sign-out on update), sign-out stops push to the phone and can remove its patient data, and
  the app shows a cover in the app switcher. jest 1318 → 1365 passed, failing suites App and
  SharedComponents before and after; types 0 errors at every commit. Pixel against the demo
  (release build): an older build's session survived the update and a relaunch, sign-out with
  and without removing data. Android now also finds the local database when clearing it.
- 2026-12-21: user docs updated for the merged phases on `docs/edge-audit-updates` (apps/docs
  only): account type requests and the profile log, denying accounts, care team and prescribing
  rules, 2FA add and remove, push detail level, phone sign-out and session messages, offline
  photos and refused changes, the phone admin tab, and the self-hosting notes (sync rules,
  `powersync` publication, migration 0082). Docs build, code-refs and internal links clean.
- 2026-12-21: Phase 6 follow-ups on `feat/profile-requests-followups` (8 commits + this note and the
  user docs, on top of main): people remove their own specialties without an admin (Triage keeps them),
  withdraw their open request, and an admin's direct change closes the open request for that
  field (stored as approved/denied with a fixed note, no migration); the profile log is
  readable on the phone Profile and the web profile (collapsed, cursor pages, own log or any
  log for an admin); approving a denied account again within 7 days puts back the care teams
  and conversations the denial removed, and every deny confirmation says so. web 2612 → 2647
  pass, 0 fail; jest 1371 → 1388 passed, failing suites App and SharedComponents before and
  after; shared 597 → 613; types 0 errors (web: the known `migrate-license-keys` one). Routes
  checked end to end on a scratch Postgres; web pages on a local dev server; Pixel (release
  build) against a local demo server: withdraw, remove a specialty and the paged history. The
  phone admin's request list and deny dialogs read from sync, which that stack lacks: tests only.
- 2026-12-21: follow-up on `feat/admin-device-settings`: an admin Privacy Settings section
  (web) holds the push detail level (own setting now, the staff bot's level stays for
  Telegram; migration 0083 copies a standard/full bot level over), screenshot blocking on
  phones (default on; iOS can't refuse screenshots, it covers those screens while the screen
  is recorded or shared) and "care team leads may delete patients" (default off). Phones keep
  chart view and Wi-Fi-only per person, the sign-out sheet shows the app's storage next to the
  phone's, and offline photos end with one summary toast. Web tests 2612 → 2622, shared 597 → 601, phone jest 1371 →
  1404 (failing suites App and SharedComponents before and after); types unchanged.
- 2026-12-21: who sees which chart, on `feat/chart-access-model` (8 commits + this note, from
  main): patient lists (web routes, dashboard, search, phone search) carry the shared list
  fields only; a record of chart access (web and phone opens, exports, 24-hour looks with their
  reasons) with an admin view, CSV export and retention; doctors see their care team and
  specialty charts, anyone else's for 24 hours with a reason, and admins can end a look early.
  web 2612 → 2662 pass, 0 fail; jest 1371 → 1388 passed, failing suites App and
  SharedComponents before and after; shared 597 → 606; types 0 errors (web: the known
  `migrate-license-keys` one); migrations 0084 and 0085 (after
  0083 of `feat/admin-device-settings`). Sync scoping on the phone is not in
  this branch: `docs/features/chart-access-sync.md`.
- 2026-12-21: docs illustrations: three candidate styles drawn for two scenes on
  `docs/illustrations` (`apps/docs/drafts/illustrations/`, not shipped) and a page plan in
  `docs/features/docs-illustrations-plan.md`; no docs page changed yet.
- 2026-12-21: docs illustrations rolled out in the chosen fine-line style: a small drawing set in
  `apps/docs/illustrations/` (shared parts, theme variables, README), an `<Illustration>` figure
  (lazy, follows the theme toggle, alt text and a plain caption) and one picture on each of the
  twelve planned pages; the B and C drafts were removed. Docs build, code-refs and internal links
  clean; every page checked in light and dark at 1280 and 390 px.
- 2026-12-21: Phase 7 step A on `feat/demo-per-visitor` (on top of `main`): each demo visitor
  gets their own copy of the admin or doctor account, found again by a random id; patients stay
  shared. Migration 0086. web 2707 → 2731 pass, 0 fail; jest 1438 → 1453 passed, failing suites
  App and SharedComponents before and after; shared 626 → 631; types 0 errors (web: the known
  `migrate-license-keys` one). Checked on a local demo (web and Pixel); the step B spike is
  written up, not built.
- 2026-12-21: Phase 7 step A, before merging: on a demo, routes that act on one person or request
  by id answer another visitor's own account like a missing one (404); the Chart Access Record,
  its 24-hour looks, the admins, mission and admin notification lists leave other visitors out.
  Demo only; seeded staff unchanged.
- 2026-12-22: Second round of small follow-ups on `feat/edge-followups-2`: profile update requests
  have real `withdrawn` and `closed` statuses (migration 0087 moves old rows that carried the fixed
  notes; admin totals on web and phone count them apart); a Doctor keeps at least one specialty
  (400 from the server, no remove control on the last one); screen protection follows the screen
  in view, not mounting (Pixel: chart blocked, Profile and Home capturable, back to the chart
  blocked); iOS shows a short reminder after a screenshot of a patient screen (simulator, event
  posted in the app with lldb); the web demo's Sign Out is "Leave the demo". web 2734 → 2750 pass,
  0 fail; jest 1485 → 1496 passed, failing suites App and SharedComponents before and after;
  shared 631 → 637; types 0 errors (web: the known `migrate-license-keys` one).
- 2026-12-22: chart access on the phone (`feat/chart-access-sync`): a doctor's phone holds only
  the charts the chart rule opens for them (care team, specialty, a running 24-hour look, an
  anesthesia case they are named on); triage and admins every chart; every approved account the
  slim patient list. Migration 0088 (`sync_scope`, `patient_access`, kept by triggers, a
  once-a-minute sweep for ended looks), new `chart` and `org_reference` buckets, PowerSync bucket
  limit 5000 (`POWERSYNC_MAX_BUCKETS`). A chart that leaves while open says so and goes back. The
  staff-chat patient card no longer carries the diagnosis. Pixel (release build, local sync stack):
  a doctor's phone held its 3 charts and the 16-patient list; a started look brought the chart in
  about 1.5 s, an ended one showed the notice and went back. web 2750 → 2756 pass, 0 fail; jest
  1496 → 1504 passed, failing suites App and SharedComponents before and after; shared 637 → 640;
  types 0 errors (web: the known `migrate-license-keys` one).
- 2026-12-22: Third round of follow-ups on `feat/edge-followups-3`: a profile update request
  closed by an admin's direct change records whether the change set what was asked
  (`closed_match`, migration 0089, filled from the profile log for requests already closed; the
  admin lists on web and phone say "Closed: changed as asked" / "changed differently" / "Closed");
  the screens that list patients by name (Patients tab and its search, Messages, Notifications,
  call notes in the sync sheet, the CSV upload rows, admin Medication Orders and Patient Photos)
  hold the same screen protection as the chart (Pixel: dashboard, Messages and Notifications
  black in a screenshot with the setting on, Home and Profile capturable, dashboard capturable
  with it off). web 2767 → 2768 pass, 0 fail; jest 1538 → 1549 passed, failing suites App and
  SharedComponents before and after; shared 654 → 656; types 0 errors (web: the known
  `migrate-license-keys` one).
- 2026-12-22: demo visitors' own patients (`feat/demo-own-patients`, demo step B): each demo
  visitor gets a copy of the made-up patients and charts that only their own admin and doctor
  accounts see, on the web and on phones, kept while in use and deleted with the visitor.
  Migration 0090 (`demo_space`, filled by triggers, NULL on every organization's server), four
  demo-only sync buckets and a `demo_space IS NULL` filter on the shared ones. The entry note now
  reads "Your demo is yours alone and is cleared after a day without use."
- 2026-12-22: Last round of follow-ups on `feat/edge-followups-4`: a patient's anesthesia case
  list and the "Start a case" screen hold the screen protection like the other patient lists
  (Pixel: case list capturable with the setting off, black with it on, Profile capturable); the
  demo banner reads "Made-up patients. Yours alone, cleared after a day without use." on web and
  phones; on a demo the doctor specialty statistics and the admin call log count the seeded
  clinic and the visitor's own accounts only (no change off a demo; database test for a visitor,
  a seeded account and an organization's server); `apps/powersync-server/compact.sh` compacts
  the sync storage, run on the demo nightly at 03:20 UTC after the reset (optional elsewhere).
  web 2830 → 2830 pass, 0 fail (the new database test runs against a scratch database: 14 pass);
  jest 1552 → 1556 passed, failing suites App and SharedComponents before and after; shared
  656 → 657; types 0 errors (web: the known `migrate-license-keys` one).
- 2026-12-23: The demo banner can be closed (web and phones, `feat/edge-followups-5`): a close
  button named "Close the demo banner"; closed, it stays closed for that visitor in that browser
  or on that phone (also after a relaunch) and is back for a new visitor or after "Leave the
  demo"; a refusal of the demo still shows on the web, and phones offer "Leave the demo" in
  Profile while the banner is closed. The demo entry shows the notice as its one line: the
  server no longer sends the second line saying the same (phone builds that showed it show
  nothing without it). Pixel: closes, stays closed after a relaunch, back for a new visitor,
  confirm card one line. web 3097 → 3104 pass, 0 fail; jest 1991 → 1999 passed, failing suites
  App and SharedComponents before and after; shared 697 → 698; types 0 errors (web: the known
  `migrate-license-keys` one).
- 2026-12-23: A small "Demo" mark in the header while the demo banner is closed
  (`feat/edge-followups-6`): phones show it in the header of Home, Patient Dashboard, the chart,
  Messages, Notifications and Profile, the web beside the organization's name in the top bar;
  accessible name "Demo account", light and dark; tapping it shows the banner again. Never on a
  server that is not a demo. Leave the demo stays in Profile.
