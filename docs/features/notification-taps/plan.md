# Notification taps: every notice opens what it is about

Status: plan, 30 Dec 2026. Built on the audit in [`docs/audits/notifications/`](../../audits/notifications/README.md)
(findings F1-F11 there). Questions answered on the survey board `notification-taps` (round 1, all
defaults) and round 2 (Q10, Q11).

## Goal

When you tap a notification on the phone, the app opens the screen or the quick sheet it is about.
That holds for every kind the server sends, from the lock screen and from the Notifications list.
It is built so a new kind of notice is one catalog entry, with tests, not a new set of special cases.

## Why this is needed

- Push taps on iPhone never reach the app's routing code. `ios/FajrEMR/AppDelegate.swift:154-165` posts a
  NotificationCenter event nobody listens to. Notifee only reports taps on alerts it drew itself (audit F1).
- Three handlers decide what a tap opens, and they disagree: `apps/mobile/src/utils/notificationRouting.ts`,
  `components/notification-sheets/NotificationSheetRouter.tsx` and `services/PushNotificationService.ts:402`.
- The server writes where a notice should go in `redirectTo` (a web path). The web opens it. The phone
  reads it for missions and 2FA resets only, so 25 My cases paths and about 15 system notices open
  nothing, or the wrong screen (audit F2).
- Sheets: the system sheet can't open, "View details" buttons go nowhere, and the mission sheet is blank
  when the mission isn't synced (audit F3-F6).
- Four `redirectTo` values 404 on the web too, and one admin route writes notices nobody sees (audit F10).

## Outcome we want

- Every kind in the catalog has one tested answer to "what does a tap open", for admins and non-admins,
  from the list and from a push, warm and cold start.
- Quick sheets for the kinds Kyle picked (Q4). Every sheet has a working button to the full screen.
- Notices about web-only pages open a sheet with an **Open on the web** button (Q5).
- On test servers, a CLI command sends one of each kind to a test account (Q6 note), and each demo
  visitor gets a sample of each kind that fits their role (Q7).
- One developer page explains notifications end to end, checked against the catalog. It replaces the
  11 files in `docs/notifications/` (Q9).

## Non-goals

- Android push. It stays "being explored" on the roadmap. The router works on Android for list taps.
- ID-only push (the phone fetches the text). That is the roadmap's next step after the gateway, but D4
  builds the fetch it needs.
- Bringing web-only screens to the phone. They get a roadmap row (Q5 note); the router follows them
  automatically when they move (D6).
- Changing who receives which notice, quiet hours, or the staff bot's Telegram copies.

## Decisions from Kyle

| Q | Question | Decision (30 Dec 2026) |
| --- | --- | --- |
| Q1 | Merge the push gateway first? | Merge `feat/push-gateway` into main first, then build the tap fixes on top |
| Q2 | Turn the gateway on when it merges? | Ask him right before (DNS, Coolify app, Apple key) |
| Q3 | One tap router? | One shared router based on the server's link, a test per kind. Note: "I trust your architecture decisions. I'm ok with refactoring the notification logic, functions, and architecture to best fit for scaling as I'm getting ready to grow a lot" |
| Q4 | Sheet or screen? | Sheets: new sign-ups, patient with no specialist, welcome after approval, announcements and reminders, feedback, mission updates, account notices. Screens: My cases and anesthesia, patient notices, staff chat and missed calls, admin tasks. Note: "a good start. Can always adjust later if the sheet is a solid foundation to grow into" |
| Q5 | No phone page? | A sheet with the message and an **Open on the web** button. Note: the goal is the app fully on mobile; add a roadmap item for the web-only parts; clinical things must be on mobile, niche admin things may open on the web |
| Q6 | Testing push taps | Both: simulator for every kind, then TestFlight once the gateway is live. Note: add CLI support for notifications, like test accounts |
| Q7 | Demo samples | Each visitor gets one of each kind that fits their role |
| Q8 | Server-side bugs | A phase in this plan |
| Q9 | Docs | One Developers page replaces the 11 old files |
| Q10 | Anesthesia settings for a lead who isn't an admin | Web sheet for now; a roadmap item for a lead's screen on the phone (Phase 5 adds the row). Admins open the phone's Beta features section |
| Q11 | Pushing the Phase 0 merge to main | Ask Kyle in chat when the branch is green, with the list of changes |

## Coordinating with

| Work | Where | What it means here |
| --- | --- | --- |
| Push gateway | `feat/push-gateway`, PR 90 (draft), `docs/features/push-gateway/plan.md` on that branch | Phase 0 merges it. Its plan said "merge after `patient-portal`"; Q1 overrides that order. Whichever of the two lands second takes the `apps/notifications-server` → `apps/telegram-bots` conflicts |
| Patient portal | `origin/patient-portal` (not an ancestor of main; last merge of main 23 Dec) | Not touched. Rebase nothing; merge main in before each phase |
| Admin parity | thread 9714, `docs/features/admin-parity/`; items parity-m6b (chart access record), m6c (organization profile, server setup), m6d, m6e working now | They move admin sections from web-only to the phone by changing `onPhone` in `packages/shared/src/admin/constants.ts`. D6 reads that flag, so notices follow them with no change here. Don't hard-code a section as web-only |
| Admin API fixes | thread 9714, admin-api-p2 touched the web Notifications admin screens | Phase 1 rebases on whatever has merged; the admin notifications POST route (F10) may already be changed there: check first |
| My cases, anesthesia round 2 | thread 9206 / 8202 | They are the biggest senders (25 paths to `/my-cases`). Phase 1 moves their links to catalog builders: tell those threads by note when it merges |

## Findings that shape the plan

Audit findings F1-F11 apply. These are the extra facts this plan rests on.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| G1 | Production runs no push container today: `docker ps` on the production server shows web, docs, site, PowerSync, object storage, Coolify. The web app has `NOTIFICATIONS_SERVER_URL` and `GORUSH_URL` keys (values masked) | production server, 30 Dec 2026 | Merging the gateway takes no working iPhone push away from production, as far as this server shows. The values are masked, so one hosted elsewhere can't be ruled out: Phase 0 checks before the push |
| G2 | The gateway sends `data` as strings, with alert keys at the top level of the payload | `docs/features/push-gateway/contract.md` on the branch | The router's input from a push is all strings (`patientId: ""` possible). Parse, don't trust |
| G3 | The phone already has a pattern for web-only parts: `WebOnlyPartRow`, `webOnlyPartUrl` and the shared list `ADMIN_WEB_ONLY_PARTS` | `apps/mobile/src/utils/admin/webOnlyParts.ts` | The web-only sheet reuses it, so the phone says the same line as the admin screens |
| G4 | Admin sections carry `onPhone: 'section' \| 'none'` in one shared list | `packages/shared/src/admin/constants.ts:100-140` | `/admin?section=<web id>` maps to the phone section when `onPhone` is `section`, else to the web-only sheet |
| G5 | Anesthesia settings exist on the phone only inside Admin → Beta features (`AnesthesiaSettings.tsx`). The lead notice goes to a lead who may not be an admin | `lib/anesthesia/leadNotice.ts:55-69` | Admin: open the phone section. Not an admin: web-only sheet. Q10: web sheet now, a lead's phone screen goes on the roadmap |
| G6 | `redirectTo` strings are written inline at about 40 call sites | `producers.md` in the audit | A link catalog with builders, plus a guard test, keeps the phone and the server in step as kinds grow |
| G7 | The single-notification read doesn't exist: `GET /api/notifications/[id]` lists a user's notices (the param is a user id) | `apps/web/app/api/notifications/[id]/route.ts:11` | D4 needs a new read of one notice, own rows only |
| G8 | Notifee wraps AppDelegate as the notification delegate after launch and forwards remote taps to it | `NotifeeCore+UNUserNotificationCenter.m:43-61, 184-190` (9.1.8) | The fix is in AppDelegate plus a small native emitter, not in notifee. Read in code; Phase 3 proves it on a simulator first |
| G9 | Test accounts already have a CLI, a server switch and a scope list | `apps/cli/src/commands/testAccounts.ts`, `apps/web/lib/testAccounts/switch.ts`, `packages/shared/src/cli/scopes.ts` | `firstline notices send` lives beside it, behind the same switch, to test accounts only |

## Architecture decisions

**D1. One notice catalog in `packages/shared/src/notifications/`.** One entry per kind: id (for example
`case_list.assigned`, `mission.updated`, `account.two_factor_again`), row type, push `data.type`, link
builder, who receives it, and a sample (for the CLI and the demo). Server senders build `redirectTo`
with the catalog's builders. The phone router, the CLI, the demo seed and the developer page all read
the same list. A guard test fails on a `redirectTo:` string literal outside the catalog (allow-list
for the old forms the parser must still read). *Rejected:* keep links inline and document them. The
audit showed that drifting within months.

**D2. The link decides, the type is the fallback.** The router parses `redirectTo` first. Rows
without one (old rows, the demo seed today) fall back on `type` + `patientId`, as today. Old link
forms (`/admin-dashboard?…`, `/admin/new-signups`, `/admin/user-feedback`, `/missions/<id>`) stay
readable forever: they live in existing databases.

**D3. One pure function on the phone: `targetFor(input, context)`** in
`apps/mobile/src/utils/notifications/target.ts`. Input: `{ type, redirectTo, patientId, sourceId,
category, notificationId }` from a row or a push (strings). Context: `{ isAdmin, adminSectionsOnPhone }`.
Output, one of:
- `{ sheet: 'newSignups' | 'unassignedPatient' | 'onboarding' | 'announcement' | 'feedback' | 'mission' | 'account' | 'webOnly' | 'adminOnly', … , full?: Target }`
- `{ screen: 'PatientChart' | 'MyCases' | 'Messages' | 'AdminSection' | 'Profile', params }`
- `{ list: true }` (open the Notifications tab; last resort)

The list tap, the sheets' buttons, push taps and Telegram go-links all call it.
`notificationRouting.ts`'s three functions and `openNotificationTarget`'s switch are removed.
*Rejected:* patching each handler (Q3).

**D4. A push tap loads the notice, then routes it like a list tap.** The tap carries `notificationId`.
The phone fetches that one row (new own-rows route, G7), marks it read and calls `targetFor`. If the
fetch fails (offline, deleted), it routes from the push data itself. Same path as ID-only push later,
so that step needs no new routing.

**D5. Sheets: one host that stays mounted.** `NotificationSheetHost` is always mounted on the
Notifications tab and passes `visible={!!current}`. It keeps the last notice through the close
animation (`BottomSheet.tsx:94-104`'s rule). Each sheet is a registry entry with a primary button
built from the target's `full`. New sheets: `account` (system notices: message, plus a button to
Profile or the 2FA setup), `webOnly` (G3), `adminOnly` ("Only admins can open this", for a notice
that reaches someone who is no longer an admin). The mission sheet shows the message with a button to
Profile → missions when the mission isn't on the phone, never a blank tap.

**D6. Admin sections follow `onPhone`.** `/admin?section=<web id>` → phone section via the shared
`appId` when `onPhone` is `section`, else `webOnly`. A non-admin gets `adminOnly`. When admin parity
moves a section to the phone, notices open it there with no change in this code. The opened section
is scrolled into view.

**D7. Back goes back to Notifications.** Screen targets push with `initial: false` and
`fromNotification: true`. Back on a screen opened that way pops it off its tab's stack and returns to
the Notifications tab, so the Dashboard tab isn't left on an old chart (audit F8).

**D8. Push taps reach JS through a small native emitter.** `AppDelegate.didReceive` hands the tap's
`userInfo` to a `NotificationTaps` module (Swift + a JS wrapper). It queues taps until JS subscribes,
which covers cold start, as `StaffCallManager` already does for calls. Listeners are registered
once at app start, not per sign-in. A tap that arrives before sign-in waits for it. Notifee keeps
its local alerts, which go through the same `targetFor`.

**D9. `firstline notices send` for tests (Q6).** It works only while the server's test-accounts switch is
on, sends only to test accounts, and needs a new CLI scope `notices:send`. It sends through the real
send path (row, push, staff bot), so it tests delivery too. `--kind <id>` or `--kind all`, `--to
<label or email>`. The server refuses kinds that need a real patient or mission unless the set was made
`--with-patients` / `--mission-shape`.

**D10. Demo samples come from the catalog (Q7).** A new visitor gets one notice of each kind their
role can receive, each pointing at the visitor's own copies (patients, mission, thread). The seed's
two drifted rows go.

## Flows

```
server sender ──catalog builder──> notifications row (type, redirectTo, patientId, category)
      │                                   │
      └── push (gateway) data: type, notificationId, redirectTo, patientId (strings)
                                          │
List tap ────────────────> targetFor(row) ┤
Push tap ─> NotificationTaps ─> fetch row ┘ (fallback: targetFor(push data))
Go-link ─────────────────> targetFor(link)
                                          │
                 sheet (host on Notifications tab) | screen (initial:false, fromNotification) | list
```

Where each kind goes (Q4). The full per-kind table is generated from the catalog into the developer page.

| Kind | Opens | Button in the sheet |
| --- | --- | --- |
| New sign-ups | sheet | Admin → New signups |
| Patient with no specialist | sheet | Patient chart |
| Welcome after approval | sheet | Contact admin (today) |
| Announcements, reminders, admin alerts | sheet | Their link through `targetFor`, or none |
| Feedback | sheet | Admin → User feedback |
| Mission update | sheet | Profile → missions |
| Account notices (2FA again, staff bot, mission added/removed/deleted, join request reviewed) | sheet `account` | Profile (2FA setup when `twoFactor=again`) |
| My cases, anesthesia requests | screen | Dashboard → My cases |
| Patient notices (new patient, care team, prescription cancelled, intake form) | screen | PatientChart (`initialTab` from `?section=`) |
| Staff chat, missed call | screen | Messages `{ openThreadId }` / Messages |
| Admin tasks (CLI key, FHIR, auto-send stuck, 2FA reset, policy, beta features) | screen | Admin section per D6, else `webOnly` |
| Anesthesia lead marked | admin: Admin → Beta features; else `webOnly` | Open on the web |

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Old row with an old link form | Parser keeps the old forms (D2); test per form | 2 |
| Row with no `redirectTo` | Type + patientId fallback, as today | 2 |
| Push data values all strings, `patientId: ""` | Empty string = absent; parse in one place | 2 |
| Notice for a patient not yet on the phone | Chart's existing "Getting this chart…" then notice with Back (works today) | 2 |
| Notice for a mission not on the phone | Mission sheet shows the message and a Profile → missions button | 2 |
| Former admin taps an admin notice | `adminOnly` sheet | 2 |
| Admin section moved to the phone later | Follows `onPhone` (D6), no code change | 2 |
| Tap on the same card twice | Host keyed by notice id and open count, opens again | 2 |
| Push tap on cold start | Native queue until JS subscribes (D8) | 3 |
| Push tap while signed out or on the PIN lock | Held until signed in and unlocked, then routed once | 3 |
| Push tap while a call is ringing or a sheet is open | Close the sheet, then route. The call screen wins | 3 |
| Push for another server than the one signed in | Ignore the route, open the app (multi-server phones) | 3 |
| Push tap when fetching the row fails | Route from push data (D4) | 3 |
| Duplicate listeners after sign-out/in | Registered once at start (D8); test | 3 |
| Demo visitor | No push; list taps only. Samples point at the visitor's own copies | 4 |
| `notices send` on a production server | Refused unless the test-accounts switch is on; only to test accounts | 4 |
| Admin POST notification with no recipients rows | Writes `user_notifications` like every other sender | 1 |

## Phases

One branch per phase, off main after Phase 0 has merged. Each phase merges main in before it starts.

### Phase 0: merge the push gateway into main (server, docs; no phone change)

- [ ] Branch `merge/push-gateway` from `origin/feat/push-gateway`, merge `origin/main` in (never rebase).
      Resolve the 27 conflicts: docs pages (`admin/clinical.mdx`, `admin/notifications.mdx`,
      `services/object-storage.mdx`), `apps/site/components/install/InstallPageView.tsx`, the three Go files
      main added under `apps/notifications-server/` (move to `apps/telegram-bots/`), `telegram-bots/config.go`
      and `main.go`, the push monitor views main changed and the branch deleted, both
      `docker-compose.notifications*.yml`, `instrumentation.ts`, `lib/demo/adminSections.ts`, `lib/demo/policy.ts`,
      `lib/server-config/checks.ts`, two guard tests, `clientRoutes.test.ts`, `validate-apns/route.ts`.
- [ ] Migration: main has taken 0100 since. Regenerate the gateway's migration with drizzle so it takes the next free
      number. Journal and snapshot are generated, never hand-edited. Fix `db/baseline/schema.sql`.
- [ ] Carry main's changes to push monitor and notification admin screens into the gateway's versions, or say why dropped.
- [ ] Checks: Go tests and vet in `apps/push-gateway` and `apps/telegram-bots`, web types and the whole web suite,
      shared tests, `node apps/docs/scripts/code-refs.mjs`, docs build. Compare with main's baseline counts.
- [ ] Before pushing to main: confirm on the production server that nothing receives `GORUSH_URL` /
      `NOTIFICATIONS_SERVER_URL` pushes (G1), and list the Coolify env changes the merge needs (plan "Before merging"
      step 3 on the branch). The push to main and the env change wait for Kyle's go in chat. The gateway stays off (Q2).
- **Done when:** `merge/push-gateway` holds main plus the gateway, all checks match main's baseline, and Kyle has a list
  of what the deploy changes. After his go: merged, deployed, production healthy, gateway still off.

### Phase 1: notice catalog and server fixes (server, shared, docs)

- [ ] `packages/shared/src/notifications/catalog.ts`: one entry per kind (D1), link builders, samples. Tests: every
      `producers.json` row of the audit maps to one entry.
- [ ] Move every sender's `redirectTo` to a builder. Guard test for literals outside the catalog.
- [ ] Fix the four links that 404 (`/admin?section=new-signups`, `user-feedback`, `profile-update-requests`, missions → `/my-profile`),
      and add web redirects for the old forms so old rows still open on the web.
- [ ] `POST /api/admin/POST/notifications` writes `user_notifications` (check admin-api-p2 first). `profile_update_*` bump
      the unread count. `round2Notices.ts:188` pushes `case_list` like its siblings.
- [ ] Remove the dead helpers: `createNotificationWithRecipients` (`lib/notification-helpers.ts`),
      `utils/notifications/createNotification.ts`, `createNotificationForUsers.ts`, `specialtyNotification.ts`.
- [ ] List API returns `category`. New `GET /api/notifications/item/<notificationId>`: own rows only, 404 otherwise. Tests
      for another user's id.
- [ ] Push data always carries `notificationId` and `redirectTo` (strings).
- [ ] Docs: new developer page `developers/notifications.mdx` ("How notifications work": senders, rows, push, the kind
      table generated from the catalog by a script, with a test that fails when the page's table is stale).
- **Done when:** guard test passes with no allow-listed literals but the old forms. Every sender is in the catalog. The web
  opens every link (no 404 in a crawl of the catalog's sample links). Web and shared suites match baseline.

### Phase 2: one tap router and the sheet host (phone, JS only)

- [ ] `utils/notifications/target.ts` (`targetFor`, D3) and `linkParse.ts` (web path → target, old forms included).
      Jest: one test per catalog kind × admin / non-admin × from row / from push strings, plus old forms and missing links.
- [ ] `NotificationsScreen` calls it; remove `shouldOpenSheet`, `getNotificationRoute` and the action text switch (action
      text comes from the target).
- [ ] `NotificationSheetHost` (D5) replaces `NotificationSheetRouter`. New sheets `account`, `webOnly` (reuse
      `WebOnlyPartRow`), `adminOnly`. Mission sheet's not-found state. Every sheet's primary button goes through `targetFor`.
      Theme colours only (the system sheet's hard-coded white goes).
- [ ] Admin section targets per D6, scrolled into view. Messages gets `openThreadId`, PatientChart gets `initialTab`.
- [ ] Back behaviour (D7) for PatientChart, MyCases, Messages thread, Admin section.
- [ ] Simulator pass on a local stack: one row of each kind (from the catalog's samples via a seed script), tap each from the
      list, light and dark, admin and non-admin. Screenshots per kind.
- [ ] Docs: `clinicians/mobile-app/notifications-calls-dictation.mdx` (what a tap opens), screenshots of the new sheets.
- **Done when:** every catalog kind opens its target from the list on the simulator (shots), the jest table passes, phone
  types are at 0 errors, web guard tests that scan `apps/mobile/src` pass.

### Phase 3: push taps reach the router (phone, native: needs an app release)

- [ ] `NotificationTaps` native module (Swift, queue until subscribed) and JS wrapper. `AppDelegate.didReceive` hands taps to it.
- [ ] Listeners registered once in `App.tsx` start-up (notifee foreground and background events in `index.js`). Remove
      the per-sign-in registration in `PushNotificationService.initialize()`.
- [ ] Push tap → fetch the row (Phase 1 route) → mark read → `targetFor`. Fallback from push data. Go-links use `targetFor`.
- [ ] `scripts/notifications/sim-push.sh`: writes one `.apns` file per catalog kind from its sample and `simctl push`es it to a dev
      build with notification permission granted. Tap each warm and cold; screenshots.
- [ ] Docs: the developer page's "push tap" section.
- **Done when:** on a simulator dev build, every kind's simulated push opens its target warm and from a cold start, signed in
  and after signing in. TestFlight build uploaded (`app-store-shipping`).

### Phase 4: CLI notices and demo samples (server, CLI, docs)

- [ ] `firstline notices send --kind <id|all> --to <label|email>` (D9), scope `notices:send`, refused unless the test-accounts
      switch is on and the target is a test account. Route under `apps/web/app/api/cli/notices/`. Tests for each refusal.
- [ ] Demo: one sample per kind the visitor's role receives, pointing at the visitor's copies (D10). Remove the two drifted seed rows.
- [ ] Docs: `command-line/notices.mdx` (or a section of `test-accounts.mdx`), `developers/demo-mode.mdx` line for samples.
- **Done when:** `firstline notices send --kind all` on a local stack with the switch on gives the test account one row and one
  push per kind (push to a simulator build via a local gateway or sandbox), and refuses on a server with the switch off. A
  new demo visitor of each role sees its sample set and each tap works.

### Phase 5: docs clean-up and roadmap (docs only; lead or one docs package)

- [ ] Delete the 11 files in `docs/notifications/`. Point `CLAUDE.md`'s notification section at the developer page.
- [ ] `admin/notifications.mdx`, `clinicians/telegram-notices.mdx`, `publishing/push.mdx`, `services/push-gateway.mdx`: link to the
      developer page, remove what it now says.
- [ ] Roadmap, Notifications: a row for "tapping a notice opens what it is about" (being built → done), keep ID-only push, Android.
      Mobile and offline: a row "Bring the remaining web-only parts to the phone" naming the ones notices open on the web today (Q5 note),
      and a row for anesthesia settings on the phone for leads who aren't admins (Q10).
- [ ] History lines for the pages changed. Code refs, docs build, link check.
- **Done when:** the docs build and link check pass; `docs/notifications/` is gone; the roadmap rows are live on docs.firstline.care.

### Phase 6: TestFlight end to end (live; each step waits for Kyle's go)

- [x] Ask Kyle right before (Q2): DNS `push.firstline.care`, Coolify app from `docker-compose.push-gateway.yml`, Apple key.
      `/health` says the key is loaded. Done 30 Dec 2026: Kyle said go; a new team APNs key (the unused
      old one revoked, Kyle's choice), Coolify app `push-gateway`, `/health` answers `apple_key: true`.
- [ ] On the test install: turn on iPhone push, make a test account set, sign in on Kyle's phone with the TestFlight build.
- [ ] `firstline notices send --kind all`; Kyle taps each (or an agent on a device he lends). Record results per kind.
- **Done when:** every kind's real push opens its target on the TestFlight build.

## Open questions

None open. Round 2 (Q10, Q11) answered 30 Dec 2026; see Decisions from Kyle.

## Rules for agents working on this

- One phase per branch; merge main in before starting (never rebase). Phases 2 and 3 are phone, 1 and 4 are server: 1 and 2
  can run side by side once Phase 0 is on main (2 reads the catalog from 1: start 2 after 1's catalog file lands, or stub it).
- pnpm only; migrations generated by drizzle and listed in `_journal.json`.
- Phone: `pnpm --filter mobile check-types` stays at 0 errors; run the web suite before pushing a phone branch (its guard
  tests scan `apps/mobile/src`). Hermes runtime rules in `AGENTS.md`.
- iOS simulators from `sim-pick`, one iOS build at a time. Push tests on a dev build with permission granted.
- Docs travel with code; shared pages (roadmap, `meta.json`) only in Phase 5. Run `node apps/docs/scripts/code-refs.mjs`.
- A new kind of notice is a catalog entry first. Add new edge cases to the table above in the same PR.
- Questions go on the `notification-taps` board, not in chat.

## Tracking

| Phase | Status |
| --- | --- |
| Audit | done (`docs/audits/notifications/`) |
| 0 | done: PR 90 merged to main (`955c2c00`, 30 Dec 2026); migration 0108 ran on production; two empty Coolify settings removed; gateway off |
| 1 | done: PR 136 (`dc9e9b013`) |
| 2 | done: PR 138 (`e403b62e8`); simulator pass, 27 kinds, admin and non-admin, light and dark |
| 3 | done: PR 141 (`519aabdd5`) + follow-ups PR 142 (`23c326795`: pushes name their server; mission pushes find the mission by id); simulator: 160/160 banner taps, warm and cold |
| 4 | done: PR 137 (`50517acc0`); migration 0109 on production |
| 5 | done on `notification-audit`: old files removed, roadmap rows, links |
| 6 | waits for Kyle (Q2: gateway live) |

Shipped in TestFlight 1.0.149 (150), 30 Dec 2026. Next task: Phase 6, when Kyle says go on turning the push gateway live (Q2).
