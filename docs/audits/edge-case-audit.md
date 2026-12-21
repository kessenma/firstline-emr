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

## Phase 3: buttons in reach, sticky form footers (phone)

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

## Phase 4: calls that go nowhere or hide failures

| ID | Sev | Finding | Where |
| --- | --- | --- | --- |
| API-3 | P1 | Phone admin "Edit user" says saved, sends nothing | `useExistingUsersViewModel.ts:145` |
| API-4 | P1 | Phone "Create New User" posts to a missing route | `useUserCreationViewModel.ts:198` (use `/api/admin/POST/create-user`) |
| API-6 | P2 | Phone media storage delete / bulk delete: missing routes | admin image storage |
| API-7 | P2 | Phone Telegram bot settings: all 4 calls 404 | admin patient intake |
| API-8 | P2 | Web chart Telegram chat stops updating after one SSE error | web chat hook |
| API-9 | P2 | Web toast "mark read": missing route | web notifications |
| API-10 | P2 | Web sync queue single "Retry": missing route | web admin |
| API-11 | P2 | Web users "Export CSV": missing route | web admin |
| API-13 | P2 | Web "Refer" uses the collection PATCH; refusals invisible | web chart |
| API-14 | P2 | Phone preference toggles drop write failures | user-settings hooks |
| API-15 | P2 | Doctor signup: licence upload failures swallowed | signup |
| API-18 | P2 | Phone Telegram queue: one refused item blocks the rest | `useTelegramMessagesViewModel.ts` |
| API-12, 19-22 | P3 | Dead callers, a 401 that doesn't clear the token, a debug call without a token | various |
| API-23 | P3 | The route-scan test passes while 8 phone calls miss routes: widen it | `src/config/__tests__/apiUrls.test.ts` |

Plus a few items from the private register.

## Phase 5: data and sync correctness

| ID | Sev | Finding | Where |
| --- | --- | --- | --- |
| DB-1 | P1 | Notes written on the phone reach the server with no author (`authorId` vs `authorID`) | notes PATCH route `:220/289/327`, phone `apiPayload.ts` |
| ST-8 | P1 | After one upload the chart shows only that photo until reopened | media gallery hooks |
| ST-9 | P1 | Offline patient photos are queued but nothing uploads them | `useMediaUpload.ts:83-94` |
| DB-3 | P2 | Same row in several buckets with different columns: admins lose `unit_system` and user fields | `sync-rules.yaml` |
| DB-4 | P2 | Publication name setting has no effect (PowerSync reads `powersync` only) | `setup-database.sh`, docs |
| DB-5 | P2 | Unused views pin every column of `patients`/`notes`: a future DROP/ALTER fails at deploy | `user-functions.sql` |
| DB-6 | P2 | A refused phone upload is dropped when another table in the batch succeeds | `PowerSyncService.ts` |
| ST-12 | P2 | Patient Info edit sends every field (overwrites a colleague's change) | `PatientInfoView.tsx:122-193` |
| ST-19/21 | P2/P3 | Web profile forms reset on tab focus, and send a stale account type | web profile view model |
| ST-16-18 | P3 | Query hook keeps old rows on param change; single-slot listeners; preferences in several places | hooks, services |
| DB-7-13 | P3 | Fresh-install path, unused phone columns, enum width, journal hygiene, indexes | see private copy |

Checked clean: fresh baseline vs upgraded database identical (except `uuid-ossp`), no schema
drift from drizzle-kit, `seed-demo` runs.

## Phase 6: account type and specialty changes need an admin

Kyle's decision: admins change a person's account type and specialties directly; everyone else
sends a request that an admin approves (the `profile-update-requests` flow and
`lib/profileUpdateHelpers.ts` already exist and list both fields). Each change, approved or
direct, is written to that user's profile log. Phone: the Settings switcher stays admin-only;
the Profile form's type/specialty pickers become "Request a change" for non-admins. Web: same.

## Phase 7: a demo of one's own

Kyle's decision: each demo visitor gets their own experience, e.g. a pseudo user per demo
session, so one visitor's changes (account type, profile, data) don't show for the others.
Needs its own short plan first (how far the copy goes: account only, or the patients too;
cleanup; limits per address).

## Security and privacy

Items from the privacy pass and the other passes are in the private register on the Mac mini.
They are fixed in their own branches after Kyle says go.

## Changelog

- 2026-12-20: audit written; Phase 1 fixed (6 commits), checked on the Pixel, merged to main.
- 2026-12-20: Phase 2 fixed on `fix/phone-session-state` (7 commits + this note), checked on the
  Pixel against the demo; jest 1063 passed, 3 known failing suites (AdminContext now passes).
