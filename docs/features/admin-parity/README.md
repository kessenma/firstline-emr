# Admin dashboard: phone and web at parity

## Goal

An admin can do on the phone what they can do on the web admin, except for the few things that
belong on a big screen; those open the web at the right section. After that, the web gets the
few things only the phone has today (confirmations, filter tabs, and so on).

Phone first, then the web.

## Why this is needed

- A read-only audit of both dashboards (29 Dec 2026, at `2c62c0d2`) listed every gap per
  section. The full audit, with file:line, is in the lead's private folder
  (`firstline-private/admin-audit/admin-parity-audit.md`).
- The run that fixed calls that don't match their routes (`docs/features/admin-api-fixes/README.md`)
  then shipped to `main` and closed most of the audit's "broken" items. This plan re-checked each
  gap against `main` at `6e25be2d` (29 Dec) and keeps only what is still open.
- The phone has 24 sections, the web 32 (`apps/mobile/src/components/admin/AdminDashboardView.tsx`
  `ADMIN_SECTIONS`, `apps/web/components/adminDashboard/sectionRegistry.ts`). Nine web sections
  have no phone section, and one phone row only says "On the web admin".
- The users docs say it too: `apps/docs/content/docs/admin/index.mdx` → "On the iPhone app" tells
  admins to use the web for Clear Test Data, Care Team Conflicts, Mission Join Requests and
  restoring backups.

## Outcome we want

- Every web section has a phone section, or a phone row that opens the web at
  `/admin?section=<id>` with one line on why.
- Inside shared sections, the phone can do what the web does, except the items listed as
  web-only below.
- Section titles, subtitles, categories and the demo-blocked list come from one list in
  `@firstline/shared`, so the two dashboards can't drift again.
- The web gains the phone's confirmations, filter tabs, reviewer and notes, copy link, the extra
  statistics and the sign-in move summary.

## Non-goals

- New admin features that neither app has.
- Restyling sections beyond what a ported control needs.
- Backup restore and encrypted backup import (Q6), Mission Cases settings and the anesthesia
  drug list and template editors (Q7). These open the web. Everything else is ported (Q1).
- Offline copies of server-only data. Notifications and the organization profile stay off
  phones (the API fixes run, P3B: PowerSync can't hold a moving 30-day window, and the
  organization profile is kept out of sync rules on purpose). Phone screens for them read the
  API and need a connection.
- A real PowerSync upload queue (removed on purpose, admin-api-fixes D3).

## Coordinating with

| Work | Where | What it means here |
|------|-------|--------------------|
| Agent setup spike | `origin/agent-setup-spike` (not on `main`) touches `server-setup/ServerSetupView.tsx`, `coolify/AgentPromptsCard.tsx` and `apps/web/lib/demo/adminSections.ts` | M0 and M6c touch the same files. Rebase on `main` before each phase; whichever lands second merges the other's lines. |
| Anesthesia round 2 | `docs/features/anesthesia/round-2/README.md` F11, D1-D4 | Mission case settings stay in a web dialog, and the anesthesia lead has a page outside the admin dashboard. The phone links to the web for the Cases dialog and the anesthesia editors (D7). |
| What's new in the apps | `origin/feat/whats-new-3a`, `origin/docs/whats-new-apps-plan` | Touch no admin files. No overlap. |
| Admin API fixes | `docs/features/admin-api-fixes/README.md` | Done. Its next task (one TestFlight build with P3 and P3B) comes before this plan's first phone phase reaches phones. |

## Findings that shape the plan

| # | Finding | Where | Consequence |
|---|---------|-------|-------------|
| F1 | The phone has no over-the-air updates. | `apps/mobile/package.json` | Every phone phase reaches people only with a store build. Pushing to `main` is still safe. |
| F2 | The phone already has the native pieces most ports need: date picker, clipboard, file picker, image picker, file download (`react-native-blob-util`), a PDF and image viewer (`components/ui/FullScreenMediaViewer.tsx` with `react-native-pdf`). | `apps/mobile/package.json` | No phase needs a new native module by default. Only a PDF maker (Q5) or saving a QR image would. |
| F3 | Every route a port would call takes the phone's Bearer session (`verifySessionFromRequest`). | `apps/web/lib/dal.ts`, `apps/web/lib/org/http.ts` | Ports are client work. Server changes are listed per phase and are small. |
| F4 | Four lists of sections drift: the shared `ADMIN_SECTIONS` (used by neither dashboard, only by `packages/shared/src/admin/utils.ts` and a test), the web registry, the phone's own list, and the help modal's typed list. Titles differ (shared "Password Reset" vs "Password & 2FA Reset"; phone "Existing Users" vs web "Existing Clinicians & Triage"). | `packages/shared/src/admin/constants.ts`, `sectionRegistry.ts`, `AdminDashboardView.tsx` | M0 makes the shared list the source for both apps. |
| F5 | The demo-blocked lists still differ: Translation Service is blocked on the web and open on the phone. The phone test checks only its own ids. | `apps/web/lib/demo/adminSections.ts`, `apps/mobile/src/utils/demoAdminSections.ts`, `apps/mobile/src/utils/__tests__/demoAdminSections.test.ts` | M0 moves the ids and descriptions to shared; the web keeps its route checks. |
| F6 | `packages/shared/src/patient/accountTypeWords.test.ts` pins the list of shared section ids. | that test | Adding Patient Media to `AdminSectionId` breaks it. Keep phone-only sections in their own shared list (D3). |
| F7 | Mission join requests, legal documents and versions, user agreements and patient consents now reach admins' phones; care team conflicts already did. | `apps/mobile/src/db/powerSyncSchema.ts` (`mission_requests`, `care_team_conflicts`), `apps/powersync-server/config/sync-rules.yaml` | Join requests and conflicts can be listed offline from local tables; only the decision is a POST. |
| F8 | The phone already fetches medical licences for the user's own profile, and its media viewer opens PDFs. | `apps/mobile/src/screens/user-profile/hooks/useProfileMedicalLicense.ts`, `FullScreenMediaViewer.tsx` | The admin licence viewer is reuse, not new code. |
| F9 | The phone's notifications view model already holds description, action URL, links and images, and uploads images, but the view never shows them. | `apps/mobile/src/viewModels/admin/useNotificationsViewModel.ts`, `components/admin/sections/notifications/NotificationsView.tsx` | The rich send form is mostly view work. |
| F10 | The patient intake route now saves `mode` (default or custom). | `apps/web/app/api/admin/POST/patient-intake/route.ts` | The phone's "use the default message" switch needs no server change. |
| F11 | The phone signs out on an expired session (kept by admin-api-fixes P4). | `apps/mobile/src/components/admin/AdminDashboardView.tsx` (`health.sessionEnded`) | No session-expired modal on the phone: different by design, not a gap. |
| F12 | The analytics address is hard-coded on the phone, and no route sends it. The passphrase reaches only the web page, from server env. | `apps/mobile/src/viewModels/admin/useAnalyticsViewModel.ts`, `apps/web/app/admin/page.tsx` | One small server change (send the address). The passphrase stays off the phone (D8). |
| F13 | Web statistics have no route for signups in the last week or month. | `apps/web/app/api/admin/GET/statistics/` (only the two spread routes) | The web's statistics extras (W3) need a small new route. |
| F14 | The help modal names 13 of 24 sections, and a placeholder branch for missing sections is unreachable. | `AdminDashboardView.tsx` (`renderHelpModal`, `default:` case) | Built from the shared list in M0. |
| F15 | Setup checklist steps for web-only sections open the web's grid, not the section. | `apps/mobile/src/utils/setupChecklist.ts` (`${base}/admin`) | One line in M0. |

## Gaps still open on `main` (re-checked 29 Dec, at `6e25be2d`)

Phone paths are under `apps/mobile/src/`, web paths under `apps/web/components/adminDashboard/`.

| Area | Still missing on the phone | Phone | Web | Phase |
|------|---------------------------|-------|-----|-------|
| Existing users | Edit account type, specialties, languages, countries, gender, date of birth; end sessions; assign a mission; licence; CSV; per-person edit and call logs; all-users edit and call logs | `components/admin/sections/existingUsers/UserDetailsModal.tsx` (name only) | `sections/existing-users/`, `sections/userProfileAdminViewModel.ts` | M1a |
| New signups | Licence viewer; mission on approve; Telegram status; country without a city | `viewModels/admin/useNewSignupsViewModel.ts`, `components/admin/shared/UserCard.tsx` | `sections/new-signups/` | M1b |
| Create user | Admin-created accounts still pending, with the follow-up email; a date picker for date of birth | `components/admin/sections/createUser/CreateUserView.tsx` | `shared/PendingAdminCreatedUsers.tsx` | M1b |
| Profile requests | Per-person profile log; what approve and deny will do | `components/admin/sections/profileUpdateRequests/` | `sections/profile-update-requests/` | M1b |
| Admin management | Search by name as well as email | `viewModels/admin/useAdminManagementViewModel.ts` | `sections/admin-management/` | M1b |
| Password & 2FA reset | Wrong-tries line and "Clear sign-in lock"; open a person from a `?email=` link; language; the "no second step set up" hint | `components/admin/sections/passwordReset/` | `sections/forgot-password/TwoFactorResetCard.tsx` | M1b |
| Notifications | Description, action URL, links, image when sending; central and per-user lists; push monitoring; push devices | `components/admin/sections/notifications/NotificationsView.tsx` | `sections/notifications/` | M2 |
| Missions | Keep-or-delete chat choice on delete; open group chat; attachments when creating; date pickers; Cases settings and anesthesia link (link to the web, D7) | `components/admin/sections/missions/MissionsView.tsx` | `sections/missions/` | M3 |
| Mission join requests | Whole section | none | `sections/mission-requests/` | M3 |
| Staff bot | Sign-in approval switch; the organization name read from the organization profile, as on the web | `components/admin/sections/staffBot/StaffBotAdminView.tsx` | `sections/staff-bot/StaffBotAdminView.tsx` | M4 |
| Patient intake | "Use the default message" with a language picker; "send a confirmation" switch; preview; previous settings | `components/admin/sections/patientIntake/` | `sections/patient-intake/` | M4 |
| User feedback | Category filter; open PDFs and other files; open an existing chat | `components/admin/sections/userFeedback/UserFeedbackView.tsx` | `sections/user-feedback/` | M4 |
| PowerSync | Sync stats, processed queue, replication, details; the local status card shows made-up values | `components/admin/sections/powerSyncService/`, `viewModels/admin/usePowerSyncViewModel.ts` | `sections/powersync/PowerSyncView.tsx` | M5a |
| Translation | Configuration, model download progress, details, sample phrases | `components/admin/sections/translationService/` | `sections/translation-service/` | M5a |
| Media storage | Search; thumbnail switch; owner details; the error still says "API not yet implemented" | `components/admin/sections/imageStorage/ImageStorageView.tsx`, `viewModels/admin/useImageStorageViewModel.ts` | `sections/image-storage/` | M5a |
| Statistics | All specialties (the phone cuts to 10 and 8); spread view | `components/admin/sections/statistics/StatisticsView.tsx` | `sections/staistics/` | M5a |
| Analytics, phone builds, sign-in move | Address from the server; builds grouped per person with email and text labels; TOTP and Zitadel tests in the app | `viewModels/admin/useAnalyticsViewModel.ts`, `components/admin/sections/phoneBuilds/`, `components/admin/sections/verifyAuthMigration/` | matching web sections | M5a |
| Backups | Server backup; delete; plain-backup warning; restore and auth bundle (Q6) | `components/admin/sections/backup/BackupView.tsx` | `sections/database-backups/` | M5b |
| Beta features | Clearances-before-surgery setting; leads-edit-lists switch (drug list and template editors link to the web) | `components/admin/sections/betaFeatures/` | `sections/beta-features/anesthesia/` | M5b |
| Web-only sections | Privacy settings, care team conflicts, chart access record, organization profile, server setup; links for appearance, legal documents, data exchange, clear test data, testing | none | `sections/privacy-settings/`, `care-team-conflicts/`, `chart-access/`, `organization/`, `server-setup/`, `data-exchange/`, `delete-patients/`, `testing/` | M6a-c |
| Shell | Categories; section nav; code-list notices reminder; pull-to-refresh only reloads the checklist | `components/admin/AdminDashboardView.tsx` | `AdminDashboardView.tsx`, `shared/AdminSectionNav.tsx`, `code-list-notices/` | M7 |
| Shell | One section list, titles, help modal, demo list, checklist links | as F4, F5, F14, F15 | | M0 |

### Already closed by the API fixes run

| Audit item | Now |
|------------|-----|
| Medical Orders read a missing table; export did nothing | Reads `med_orders`; CSV export is real (P3). PDF removed. |
| Create user: made-up specialties, no max, Triage needed countries | Shared catalogue, max 2, languages for Triage (P3). Languages show for every account type. |
| Statistics: last week and month always 0; ×10 guesses | Counted from local rows; the API fallback asks one row per page (P3). |
| Backups: storage rows did nothing | Each row opens its signed download (`StorageFileRow.tsx`). |
| Notifications history never showed the sender | Sender joined from synced users (P3). |
| New Signups badge always "0" | Removed (P3). |
| Move to Denied called `deny-users` | Calls `deny-existing-users` (P3). |
| Backup app version hard-coded | Uses `APP_VERSION`. |
| Backup list errors showed as empty lists | Show the error (P4). |
| Web: admin Start Date, empty admin list, Med Orders columns, intake `mode` not saved | Fixed (P1, P2). |
| Web: care team conflicts list access | Fixed (P1). |
| Web: PowerSync pending-queue tab | Removed on purpose (D3); not a gap. |

Still open from the audit but not on this plan: the dead `sections/UserBreakdownView.tsx` (W4
removes it), and the Media Storage error text (M5a).

## Decisions

- **D1. Phone first, by area, then the web.** Kyle's order. Each phase is one area, so phases
  touch different folders and can run side by side.
- **D2. One section list in `@firstline/shared`** (`ADMIN_SECTIONS` gains each section's phone
  id and whether the phone has it). Both dashboards take titles, subtitles and categories from
  it; icons and components stay in each app. The web keeps today's titles; the shared list's
  stale "Password Reset" becomes "Password & 2FA Reset". *(Q3)*
- **D3. Phone-only sections (Patient Media) live in their own shared list**, so
  `AdminSectionId` and the test that pins it don't change (F6).
- **D4. The demo-blocked ids and their descriptions move to shared.** The web keeps
  `blockedRoutes` beside them in `apps/web/lib/demo/adminSections.ts` with its existing test,
  and the phone shows the same description the web shows. Section parts (push monitoring, push
  devices, anesthesia parts) move too, so ported parts lock the same way.
- **D5. A web-only part shows on the phone as a row that opens the web** at
  `/admin?section=<id>` in the browser, with one line on why. One shared component. After Q1 only
  backup restore, Mission Cases settings and the anesthesia editors use it.
- **D6. Phone screens for server-only data read the API and say when there is no connection**
  (notifications lists, push devices, chart access, server setup, PowerSync stats). Nothing new
  is synced in this plan.
- **D7. Mission Cases settings and the anesthesia editors link to the web**, because the
  anesthesia plan keeps them there (round 2, F11). *(Q7)*
- **D8. Secrets stay off the phone.** The analytics passphrase is not sent to the phone; the
  phone shows the address and "the passphrase is on the web admin". Server setup shows secrets
  only as the hint the route already gives.
- **D9. Nothing new is fixed in place on the phone.** Category headings and a section jump row
  scroll with the list (Kyle: "we just don't have that much space"). *(Q2)*
- **D10. Destructive actions ask first on both apps** (the phone's rule in
  `apps/mobile/src/screens/admin/CLAUDE.md`). Ported actions keep it; W1 adds it to the web.
- **D11. Lists that name patients hold the screen protection**: chart access record and care
  team conflicts join `ADMIN_SECTIONS_WITH_PATIENT_NAMES` (`apps/mobile/src/utils/patientNameScreens.ts`).
- **D12. One TestFlight build per wave of phone phases**, not per phase (F1).
- **D13. Big web screens get a phone layout, not a squeezed copy** (Q1): long forms split into
  steps or sheets, wide tables become cards with a detail sheet, editors get a full-screen sheet
  with a preview tab. Same routes and the same rules as the web.

## Phases

Every phone phase reaches phones only with a store build (F1). "Native" below means a new native
dependency (pod install and a full build); "JS-only" means no new native dependency. "Server"
lists route changes.

### M0 — One section list, shared  `feat/admin-parity-m0`  (M, JS-only, server: none)

Objective: both dashboards read their sections from `@firstline/shared`; the demo list, help
modal and checklist links follow from it. Groundwork for every later phase: a new phone section
becomes one flag and one component line.

- [ ] `packages/shared/src/admin/constants.ts`: each `ADMIN_SECTIONS` entry gains `appId` (the
      phone's id, e.g. `existing`) and `onPhone: 'section' | 'link' | 'none'`; add
      `PHONE_ONLY_ADMIN_SECTIONS` for Patient Media (D3). Fix stale titles (D2).
- [ ] New `packages/shared/src/admin/demoSections.ts`: blocked section ids, part keys and
      descriptions (D4). `apps/web/lib/demo/adminSections.ts` reads them and keeps
      `blockedRoutes`; its test still passes unchanged in what it checks.
- [ ] Phone: `ADMIN_SECTIONS` in `components/admin/AdminDashboardView.tsx` is built from the
      shared list plus a local map of icon and component per `appId` (a new file,
      `components/admin/sectionComponents.tsx`). Remove the unreachable placeholder branch.
- [ ] Phone: `utils/demoAdminSections.ts` reads the shared ids (Translation Service becomes
      blocked on a demo, as on the web). `components/admin/shared/DemoSectionNote.tsx` shows the section's
      description.
- [ ] Web: `sectionRegistry.ts` takes titles from the shared list; a test fails when a registry
      id is missing there.
- [ ] Help modal: its section list is made from the same list (title and subtitle).
- [ ] `utils/setupChecklist.ts`: web-only section steps open `${base}/admin?section=<id>`.
- [ ] Tests: every shared section is on the phone or marked `link`/`none`; the phone and web
      demo lists come from one source; the help list has every phone section.

**Done when:** the phone list shows the same sections in today's order, with the agreed titles;
on a demo, Translation Service opens with the web's description; the help modal lists every
section; phone types, jest, web and shared suites pass.

### M1a — Existing users: full edit and actions  `feat/admin-parity-m1a`  (M, JS-only, server: none)

- [ ] `UserDetailsModal.tsx`: edit account type, specialties (shared catalogue, max 2), languages,
      countries, gender, date of birth (date picker), through `PATCH /api/user/{id}` as the web
      does (`sections/userProfileAdminViewModel.ts`). Show the route's `error` on a refusal.
- [ ] End sessions (phones, browsers, both) with a confirm: `POST /api/admin/POST/sign-out-phones`.
- [ ] Assign to a mission: `POST /api/admin/POST/assign-mission-members`.
- [ ] Licence for clinicians: `GET /api/admin/get-medical-license`, shown in
      `FullScreenMediaViewer` (reuse `useProfileMedicalLicense`, F8).
- [ ] CSV of the listed users through the share path Medical Orders uses (`utils/admin/medOrders.ts` `shareFile`).
- [ ] Per-person edit log (`/api/user-profile-logs`, reuse `utils/profileLog.ts`) and call history
      (`/api/admin/GET/call-logs`).

**Done when:** on the simulator against the local stack, an admin changes a clinician's
specialties and account type, ends their sessions and opens their licence; jest covers the
request bodies.

### M1b — The other user sections  `feat/admin-parity-m1b`  (M, JS-only, server: none)

- [ ] New signups: licence viewer; mission picker on approve (`missionId`, add it to
      `types/admin.ts`); country shown without a city (`UserCard.tsx`); Telegram status read from
      `GET /api/admin/GET/new-users` when online (staff bot links don't sync).
- [ ] Create user: pending admin-created accounts with "Send follow-up"
      (`GET /api/admin-signup/pending-users`, `POST /api/admin-signup/send-follow-up`); date picker
      for date of birth.
- [ ] Profile requests: per-person log; the web's approve and deny explanation text.
- [ ] Admin management: search by name and email through `GET /api/admin/GET/search-users`.
- [ ] Password & 2FA reset: wrong-tries line and "Clear sign-in lock"
      (`POST /api/admin/POST/clear-sign-in-limit`); open a person from a notification's `email`
      (a route param beside `initialSection`); language; the "no second step set up" hint.
- [ ] All-users edit log and call log lists, paged.

**Done when:** each item works on the simulator; jest covers the new calls.

### M2 — Notifications  `feat/admin-parity-m2`  (L, JS-only, server: none)

Scope follows Q4.

- [ ] Send form: description, action URL, links, one image (the view model already has them, F9).
- [ ] Central notifications: filters, paged (`GET /api/admin/GET/central-notifications`).
- [ ] Per-user notifications (`adminApi.getUserNotifications`).
- [ ] Push monitoring, read-only: health and counts.
- [ ] Push devices: list, filters, send a test, deactivate, delete with a confirm
      (`/api/admin/push-devices[/id][/test]`).
- [ ] On a demo the two push parts show their note (shared parts list from M0).
- [ ] No connection: each online list says so (D6).

**Done when:** on the simulator an admin sends a notice with a link and an image, finds it in the
central list, and sends a test push to a device; jest covers each call.

### M3 — Missions and join requests  `feat/admin-parity-m3`  (M, JS-only, server: none)

- [ ] New section Mission Join Requests (`onPhone: 'section'`): counts, search, status filter,
      from local `mission_requests` joined with users and missions (F7); approve or deny with
      notes through `POST /api/admin/POST/review-mission-request`.
- [ ] Missions: keep or delete the group chat on delete (a switch in the confirm); open the group
      chat from members; attachments when creating (upload after create, as the web does); date
      pickers.
- [ ] Cases settings and anesthesia settings: a link row to the web (D7).

**Done when:** an admin approves a request on the simulator and it shows as approved after sync;
a mission made with an attachment shows it.

### M4 — Staff bot, patient intake, feedback  `feat/admin-parity-m4`  (M, JS-only, server: none)

- [ ] Staff bot: the sign-in approval switch (`signInApproval`); the organization name shown
      read-only from the organization profile, with "change it in Organization Profile", as the web.
- [ ] Patient intake: "use the default message" with the language picker (shared defaults from
      `sections/patient-intake/default-telegram-prompts.ts` move to `@firstline/shared`);
      "send a confirmation" switch; a plain preview; previous settings.
- [ ] User feedback: category filter; PDFs and other files open in `FullScreenMediaViewer`; open
      an existing chat thread.

**Done when:** each works on the simulator; the default message saved on the phone reloads as
default on the web.

### M5a — Service sections  `feat/admin-parity-m5a`  (M, JS-only, server: one small change)

- [ ] PowerSync: Sync Stats, Processed Queue (paged, filters), Replication and Details, read-only
      (`/api/powersync/sync-stats`, `/api/powersync/processed-queue`); the local status card
      uses the real sync status (`hooks/powersync/useSyncStatus.ts`) instead of "now" and 0.
- [ ] Translation: configuration, model download progress, details, sample phrases (fields the
      service sends since admin-api-fixes P2; live once that service is redeployed).
- [ ] Media storage: search (the client already takes it), thumbnail switch, owner details
      (`GET /api/admin/GET/image-storage/owner`); replace "API not yet implemented".
- [ ] Statistics: every specialty (no top 10 / top 8 cut), the spread view; drop the extra API
      calls when local data is ready.
- [ ] Analytics: the address from the server. **Server:** add it to an admin GET (e.g.
      `server-links`), with a test. No passphrase (D8).
- [ ] Phone builds: one row per person with email; status as text, not colour only.
- [ ] Verify auth migration: the TOTP and Zitadel tests in the app (`/api/auth/verify/totp`,
      `/api/auth/verify/zitadel`); the passkey test stays a browser link.

**Done when:** each screen filled in on the simulator against the local stack; route test for
the analytics address.

### M5b — Backups and beta settings  `feat/admin-parity-m5b`  (M, JS-only, server: none)

- [ ] Backups: a server backup (`POST /api/admin/POST/backups/create-server`) as the first choice,
      the phone's own copy as the second; delete with a confirm; the plain-backup warning and
      confirm; list 50 as the web. Restore and the auth bundle follow Q6.
- [ ] Beta features: the clearances-before-surgery setting and the leads-edit-lists switch
      (`/api/anesthesia/clearance-setting`, `org-profile` `anesthesiaLeadsEditLists`), locked on
      a demo; drug list and templates open the web (D7).

**Done when:** a server backup made on the phone shows in the web list; a deleted one is gone;
the two settings round-trip with the web.

### M5c — PDF exports  `feat/admin-parity-m5c`  (M, **native**, server: none)

- [ ] Pick one PDF maker that works offline on iOS and Android with the new architecture (for
      example `react-native-html-to-pdf` or `expo-print`; check which builds with this app's
      React Native and Rock setup, and its licence). One shared helper that turns a title, a
      table and notes into a PDF and opens the share sheet.
- [ ] Medical Orders: PDF of the listed orders (same columns as the CSV).
- [ ] Statistics: PDF of the charts' numbers.
- [ ] Patient names on a PDF follow the screen protection rules (D11).

**Done when:** both PDFs open in Files on the simulator and on Android; one full store build
carries the module.

### M6a — Privacy settings, care team conflicts, link rows  `feat/admin-parity-m6a`  (S, JS-only, server: none)

- [ ] Privacy Settings section: push detail level, block screenshots, leads delete patients
      (`GET/POST /api/admin/{GET,POST}/privacy-settings`, labels from
      `packages/shared/src/org/privacySettings.ts`), locked on a demo.
- [ ] Care Team Conflicts section: open conflicts from the local table (`hooks/useCareTeamConflicts.ts`
      with no patient), resolve sheet (`POST /api/patient/care-team/resolve-conflict`). Admins
      also get Resolve on the chart banner. Holds the screen protection (D11).
- [ ] The shared "Open on the web" row (D5), for the parts Q6 and Q7 leave on the web.

**Done when:** a conflict resolved on the phone disappears on both apps; a privacy change shows
on the web.

### M6b — Chart access record  `feat/admin-parity-m6b`  (M, JS-only, server: none)

- [ ] Paged record with person, patient, dates and action filters (date picker);
      `GET /api/admin/GET/chart-access`.
- [ ] 24-hour looks running now; end one with a reason (`GET chart-looks`, `POST end-chart-look`).
- [ ] Retention setting (`POST chart-access-retention`).
- [ ] CSV: Bearer download (`format=csv`, `react-native-blob-util`) to the share sheet.
- [ ] Holds the screen protection (D11).

**Done when:** an admin ends a look on the phone and the clinician's banner goes away.

### M6c — Organization profile and server setup  `feat/admin-parity-m6c`  (M, JS-only, server: none)

- [ ] Organization Profile: the details form with the route's field errors; the settings cards
      (Powered by, phone code list, mission file access, two-factor reset policy); month names;
      the "publish again" banner. The phone's cached profile refreshes after a save.
- [ ] Server Setup, read-only: settings by feature and level, checks with refresh, version, the
      diagnostic report with Copy. Encryption actions stay on the web.
- [ ] Setup checklist steps for both now open in the app.

**Done when:** a name changed on the phone shows in the web header; the server report copies.

### M6d — Appearance and legal documents  `feat/admin-parity-m6d`  (L, JS-only unless the logo picker needs one, server: maybe)

- [ ] Appearance: colours from the same presets and fields as the web (a phone colour picker that
      needs no native module, or preset swatches plus a hex field), live preview of the app's
      header and buttons, logo upload from Photos or Files. `adminApi` sends JSON only: add a
      multipart path (the profile licence upload already uploads files; reuse it).
- [ ] Legal documents: list, draft editor in a full-screen sheet with a preview tab, checkboxes,
      translation checked, publish with "ask people to agree again", version history. Same
      routes as the web.

**Done when:** a colour and a logo set on the phone show on the web; a document published on
the phone asks web users to agree again.

### M6e — Clear test data and the testing section  `feat/admin-parity-m6e`  (M, JS-only, server: none)

- [ ] Clear Test Data: patient search (recent, ID, phone, name), delete with the web's
      confirmation; locked on a demo as on the web.
- [ ] Testing: what the web's server-rendered Testing section shows, read from its routes (add a
      JSON route only if the section has none, and say so).

**Done when:** a test patient deleted on the phone is gone on the web.

### M6f — Data exchange  `feat/admin-parity-m6f`  (L, JS-only if possible, server: maybe)

- [ ] Runs list and progress. A run stalls unless something keeps calling `/step`: the phone
      drives it while the screen is open and says so; find out whether a server-side runner is
      needed for the phone (ask before building one).
- [ ] OpenEMR sign-in: the pop-up OAuth through an in-app browser session (check what the app
      already uses for sign-in redirects).
- [ ] FHIR upload from Files (multipart, large files: show progress, refuse over the route's
      limit), signed downloads to the share sheet.

**Done when:** an import and an export run end to end on the simulator against the local stack.

### M7 — Dashboard shell  `feat/admin-parity-m7`  (M, JS-only, server: none)

Layout follows Q2.

- [ ] Category headings from `ADMIN_CATEGORY_ORDER`, sections in the web's order.
- [ ] Search matches title, subtitle and category.
- [ ] A "Jump to a section" row as the first row of the list, opening a sheet by category
      (scrolls away, D9).
- [ ] The code-list notices reminder card (`GET/POST /api/admin/{GET,POST}/code-list-notices`),
      opening Legal Documents on the web.
- [ ] Pull to refresh reloads the open section, and the help text says what it does.

**Done when:** simulator screenshots, large and small phone, light and dark.

### M8 — Phone docs  `docs/admin-parity-phone`  (S, no code)

- [ ] `apps/docs/content/docs/admin/index.mdx` → "On the iPhone app": rewrite from the shipped
      phases (single writer).
- [ ] Each section page that says "web only" for something now on the phone (see Docs below).
- [ ] Screenshots of the new phone sections.

### W1 — Confirmations on the web  `feat/admin-parity-w1`  (S, server: none)

- [ ] Ask before: approving signups, reinstating denied users, adding or removing an admin,
      deleting a profile request, clearing the translation cache, clearing expired reset links.
      Reuse the confirm the web uses for deny (`denyConfirm.ts` and its dialog).
- [ ] The Select All button on new signups (`handleSelectAll` exists, no button).

**Done when:** each action asks once; browser screenshots light and dark.

### W2 — User section extras  `feat/admin-parity-w2`  (S, server: check)

- [ ] Account-type filter tabs with counts on existing and denied users.
- [ ] Decided profile requests show who decided and their notes (the route saves
      `reviewedByName`; check the list route returns it, add it if not).
- [ ] Copy button for the reset link (`apps/web/components/ui/CopyButton.tsx`).

### W3 — Statistics extras and the sign-in move summary  `feat/admin-parity-w3`  (M, server: one new route)

Scope follows Q8.

- [ ] Statistics: summary cards, users by type, top 5 specialties, signups last week and month,
      CSV export. **Server:** a small `GET /api/admin/GET/statistics/summary` (F13), with a demo
      rule and a test.
- [ ] Verify Auth Migration: the status summary from `GET /api/admin/GET/auth-migration/status`
      above the tests.

### W4 — Shell on the web  `feat/admin-parity-w4`  (S, server: none)

- [ ] Search matches subtitles and categories (from the shared list), as the phone.
- [ ] Grid tiles show the shared subtitle.
- [ ] Refresh reloads the open section's data instead of spinning for a second.
- [ ] Remove the unused `sections/UserBreakdownView.tsx`.

### W5 — Web docs  `docs/admin-parity-web`  (S, no code)

- [ ] Pages for W1-W4, with screenshots.

## Running phases side by side

| Wave | Phases | Why they don't collide |
|------|--------|------------------------|
| 1 | M0, W1 | M0: shared list, phone dashboard file, the two demo lists, web registry. W1: web section folders only. |
| 2 | M1a, M1b, M2, M3, W2 | Different section folders. M1a and M1b both touch `UserCard.tsx` only if M1b changes it: M1b owns it. |
| 3 | M4, M5a, M5b, M5c, M6a, M6b, M6c, W3 | Different folders. M5c is the only native change: one store build after it. M3, M6a-c each add one line to `sectionComponents.tsx` and flip one flag in the shared list; merges keep both sides. |
| 3b | M6d, M6e, M6f | The ports Kyle added (Q1). Different folders. |
| 4 | M7, W4 | Both touch the shell; they run after the sections settle. |
| 5 | M8, W5 | Docs, one writer each. |

- Phone workers can write code side by side, but only one simulator runs at a time on the Mac
  mini (shared rules). Two phone workers per wave is the practical limit.
- M6c waits for `agent-setup-spike` if it lands first in `server-setup/` (Coordinating with).
- A store build after waves 2, 3 and 4 (D12).

## Docs

| Page | Change | Phase |
|------|--------|-------|
| `apps/docs/content/docs/admin/index.mdx` ("On the iPhone app") | must change | M8 (single writer) |
| `admin/users.mdx` | must change (phone edit, licence, end sessions) | M1a, M1b |
| `admin/notifications.mdx` | must change | M2 |
| `admin/missions.mdx` | must change (join requests on the phone) | M3 |
| `admin/staff-bot.mdx`, `admin/feedback.mdx` | check, likely small | M4 |
| `admin/system.mdx` | must change (backups, PowerSync, media) | M5a, M5b |
| `admin/beta-features.mdx` | must change (two settings on the phone) | M5b |
| `admin/organization.mdx`, `admin/clinical.mdx` | must change | M6a-c |
| `admin/danger-zone.mdx`, `admin/data-exchange.mdx` | link only | none |
| `admin/analytics.mdx` | must change (phone address, W3 extras) | M5a, W3 |

## Decisions from Kyle (29 Dec 2026)

| # | Question | Decision |
|---|----------|----------|
| Q1 (P1) | Web-only sections on the phone | **Port everything**, Appearance and Clear Test Data included. Kyle: "We can adjust the UX to be mobile friendly for the big screens, but I would like to get as much as possible on mobile." New phases M6d-M6f. Only restore (Q6) and the Cases/anesthesia editors (Q7) stay links. |
| Q2 (P2) | Phone dashboard layout | Category headings in today's list; no grid. |
| Q3 (P3) | One section list | Yes: titles, subtitles, categories and demo-blocked ids from one shared list. |
| Q4 (P4) | Notifications on the phone | Everything the web has: both lists, push monitoring and devices. |
| Q5 (P5) | A PDF maker on the phone | **Yes**, for Medical Orders and Statistics: new phase M5c (native module, store build). Note: the phone has no PDF maker today (`react-native-pdf` only shows PDFs; chart export is FHIR JSON). |
| Q6 (P6) | Backup restore on the phone | Restore stays on the web; the phone links to it. Kyle: be careful and secure about how backups are managed. |
| Q7 (P7) | Cases settings and anesthesia editors | Link to the web. |
| Q8 (P8) | Phone-only features to the web | All of them. |
| Q9 (P9) | Section jump on the phone | A "Jump to a section" row at the top of the list, opening a sheet by category (scrolls away). |

## Open questions (answered; kept for the record)

| # | Question | Default |
|---|----------|---------|
| Q1 (P1) | Which web-only sections get a phone port, which a link? | Port privacy, conflicts, chart access, organization profile, server setup (read-only); link appearance, legal documents, data exchange, clear test data, testing. |
| Q2 (P2) | Phone dashboard layout | Category headings in today's list; no grid. |
| Q3 (P3) | One section list in `@firstline/shared`? | Yes: titles, subtitles, categories and demo-blocked ids from one list. |
| Q4 (P4) | Notifications on the phone: how much? | Central and per-user lists online, plus push monitoring and devices. |
| Q5 (P5) | A PDF maker on the phone (new native module)? | No: CSV only. |
| Q6 (P6) | Backup restore on the phone? | No: link to the web for restore; the phone gets server backups, delete and the warning. |
| Q7 (P7) | Mission Cases settings and anesthesia editors on the phone? | Link to the web. |
| Q8 (P8) | Which phone-only features go to the web? | All of them. |
| Q9 (P9) | Section jump on the phone | A "Jump to a section" row at the top of the list that scrolls away. |

## Rules for agents working on this

- Read the root `CLAUDE.md`, `apps/web/components/adminDashboard/CLAUDE.md` and
  `apps/mobile/src/screens/admin/CLAUDE.md` first, and the skill notes they point to.
- One branch per phase, off `origin/main`. Merge `main` in, never rebase a pushed branch.
  Conventional Commits.
- Phone: `useThemeColors()`, `FlashList`, the four states (loading, error, empty, success),
  confirm before anything destructive, the shared components in `components/admin/shared/` and
  `components/ui/` (reuse `FullScreenMediaViewer`, `ConfirmDialog`, the share path in
  `utils/admin/medOrders.ts`).
- Before pushing a phone branch: phone types and jest, plus the web and shared suites (their
  guards scan `apps/mobile/src`).
- A new `/api/admin` route needs a rule in `apps/web/lib/demo/policy.ts`. Server changes get a
  route test.
- Keep secrets off the phone and show them only as hints (D8).
- Public repo: no weaknesses in commits or docs; neutral words for access changes.
- Add any new gap or edge case found to this doc in the same PR.
- Docs travel with the code (Docs table); the shared overview page has one writer (M8).

## Tracking

| Phase | Size | Native | Server | Status |
|-------|------|--------|--------|--------|
| M0 One section list | M | no | none | on main (79babc2d) |
| M1a Existing users | M | no | none | on main (bf6978c1) |
| M1b Other user sections | M | no | none | on main (bf6978c1); adds the phone-only Edit and Call Logs section |
| M2 Notifications | L | no | none | on main (bf6978c1) |
| M3 Missions and join requests | M | no | none | on main (bf6978c1) |
| M4 Staff bot, intake, feedback | M | no | none | on main (a4e4b6e0) |
| M5a Service sections | M | no | analytics address | on main (a4e4b6e0); analytics address in `server-links` |
| M5b Backups and beta settings | M | no | none | on main (a4e4b6e0) |
| M6a Privacy, conflicts, link rows | S | no | none | on main (a4e4b6e0) |
| M6b Chart access record | M | no | none | on main (782cb963) |
| M5c PDF exports | M | yes | none | on main (782cb963); `react-native-html-to-pdf` 1.3.0 |
| M6c Organization profile, server setup | M | no | none | on main (782cb963); encryption actions ported |
| M6d Appearance, legal documents | L | maybe | maybe | on main (782cb963); no native module |
| M6e Clear test data, testing | M | no | maybe | on main (782cb963); new `GET /api/admin/test-accounts/overview` |
| M6f Data exchange | L | maybe | maybe | on main (0e3545e6); OpenEMR sign-in, sending, API clients and keys open the web |
| M7 Dashboard shell | M | no | none | on main (0e3545e6) |
| M8 Phone docs | S | no | none | on main (this push) |
| W1 Confirmations | S | n/a | none | on main (79babc2d) |
| W2 User extras | S | n/a | maybe (reviewer name) | on main (bf6978c1); denied-users route gained `kind` and `counts` |
| W3 Statistics, sign-in move summary | M | n/a | statistics summary route | on main (a4e4b6e0); new `GET /api/admin/GET/statistics/summary` |
| W4 Web shell | S | n/a | none | on main (0e3545e6); `/admin?section=` links survive sign-in |
| W5 Web docs | S | n/a | none | on main (this push) |

Q5 is yes: M5c adds a native PDF maker (store build).

**Next task:** none in this plan. One TestFlight build carries the last phone phases.

### Follow-ups (not built; for Kyle)

- A server-side runner for data exchange, so a run moves without a screen open (the Go
  notifications server could tick an internal step route, as it does for automatic sending).
- A native in-app sign-in session, so OpenEMR sign-in works on the phone (needs a store build).
- Data exchange sending, automatic sending, API clients and command-line keys on the phone.
- A SafeAreaProvider in the Missions and Mission Join Requests sheets, so the keyboard fix reaches
  them.
- `GET /api/admin/GET/new-users` has no demo-visitor rule (not reachable today; add it to the
  guard test).
