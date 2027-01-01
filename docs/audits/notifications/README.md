# Notification tap audit (phone)

Base: `origin/main` @ `1dc37bee` (app 1.0.146). Audit only: nothing in the app was changed.
The question: when you tap a notification, does it open the screen it is about? For many kinds it doesn't.

Appendices in this folder:
- `producers.md` / `producers.json`: every place the server makes a notification (75 entries), with type, `patientId`, `redirectTo`, push `data.type`.
- `phone-targets.md`: every phone screen a tap tries to open, checked with file:line.

How it was checked: by reading the code, plus one run of the 1.0.144 Release build on an iOS 27.3 simulator against
demo.firstline.care (new demo visitor: clinician with admin rights).

## How a tap works today

There are **three separate tap handlers**, and they don't agree:

| Where the tap comes from | Code | What it decides with |
|---|---|---|
| A card in the Notifications tab | `utils/notificationRouting.ts` (`shouldOpenSheet`, `getNotificationRoute`) → `screens/NotificationsScreen.tsx:182` | row `type` + `patientId` (+ `redirectTo` only for missions and 2FA resets) |
| The sheet that a card opens | `components/notification-sheets/NotificationSheetRouter.tsx` + 6 sheets | row `type` again, its own rules |
| A push on the lock screen | `services/PushNotificationService.ts:402` `openNotificationTarget` (also used by Telegram go-links) | push `data.type`, which often differs from the row type |

The server says where each notice should go in `redirectTo`, a **web path** (`/my-cases`, `/patient/<id>`, `/messages/<id>`,
`/admin?section=…`, `/my-profile`). Web does `router.push(redirectTo)`. The phone ignores it almost everywhere.

## Findings, worst first

### F1. Tapping a push on iPhone never runs the app's routing code (every type)
- `ios/FajrEMR/AppDelegate.swift:66` makes AppDelegate the notification delegate. Notifee 9.1.8 then wraps it when the app
  launches (`NotifeeCore+NSNotificationCenter.m:69` → `NotifeeCore+UNUserNotificationCenter.m:43-61`).
- A server push has no notifee payload, so notifee hands the tap to the original delegate (`…UNUserNotificationCenter.m:184-190`)
  and **sends no PRESS event**. `AppDelegate.swift:154-165` posts `didReceiveNotificationResponse` to NotificationCenter, and
  nothing listens to it (grep: no JS/native subscriber).
- So `openNotificationTarget` runs only for notifee's own local alerts (transcription done, My cases draft reminder) and
  Telegram go-links. **Every server push just opens the app wherever it was.** This fits "tap does nothing".
- Cold start isn't handled either: `getInitialNotification` is never called, and the listeners are added inside `initialize()`
  after sign-in (`PushNotificationService.ts:326-347`). They are added again each time the user changes (duplicates), and
  `onBackgroundEvent` should be registered in `index.js`.
- Not shown on a device: the demo doesn't ask for notification permission, so `simctl push` was refused
  ("Source is not authorized"). Proof needs a TestFlight or dev build on a non-demo server (see Questions).
- Android: `registerDeviceToken` returns null on Android (`:149-152`), so there's no push there at all (roadmap: being explored).

### F2. The phone ignores `redirectTo`, so most notice kinds do nothing when tapped from the list
Live code paths by where they point (from `producers.md`). "Phone today" is the list tap:

| redirectTo | paths | Phone today |
|---|---|---|
| `/my-cases` (My cases, anesthesia requests; type `patient_update`, often with `patientId`) | 25 | **Opens the patient's chart** when `patientId` is set, otherwise **nothing**. Web opens My cases |
| `/my-profile`, `/my-profile?twoFactor=again` (mission added/removed/deleted, staff bot, 2FA again) | 9 | **Nothing** (`system_notification` has no route) |
| `/admin`, `/admin?section=beta-features`, `organization-profile` (CLI key, FHIR, auto-send stuck, policy) | 6 | **Nothing** |
| `/patient/<id>` (+`?section=medications`) | 7 | Chart, except type `message` (Telegram link) goes to Messages. `section` ignored |
| `/messages/<threadId>` (staff chat) | 1 | Messages tab, **not the thread** (Messages supports `openThreadId`) |
| `/anesthesia-settings/<id>` | 1 | Nothing (no phone page: should open web) |
| `/admin?section=password-reset&email=` | 2 | Works |
| `/missions/<id>` | 1 | Mission sheet, blank if the mission isn't synced (F5) |

Push routes on `data.type` and loses even more. `mission_updated`, `mission_deleted`, `mission_member_added|removed`,
`mission_request_review` and `notification` (the specialty case alert) all fall to "open Notifications tab". That is also moot
until F1 is fixed.

### F3. The System notification sheet can't open, and its button goes nowhere
- `shouldOpenSheet` has no `system_notification` case (`notificationRouting.ts:56-80`), so the sheet at
  `NotificationSheetRouter.tsx:142-168` can't be reached.
- Its "Set Up Now" button passes `{ screen: 'Profile' } as any` with no `tab` (`:159`). `navigateToRoute` switches on `tab`, so
  it does nothing. Profile takes no `section` param anyway.
- Its message text is hard-coded `rgba(255,255,255,0.8)` (`:184`): white on the light theme's white sheet.

### F4. The admin announcement sheet's "View details" button does nothing for most links
`AdminNotificationSheet.tsx:34-49` `actionUrlToRoute`:
- `/profile*` → Profile, but the real web page is `/my-profile`, which matches nothing.
- `/admin*` → always the Notifications section, ignoring `?section=`.
- `/messages*` → Messages with no thread.
- Anything else (`/patient/<id>`, `/my-cases`, `https://…`) returns null. The button still shows and does nothing (`:173-179`, `:324-333`).

Seen in the demo: the announcement "Surgery lists for day 3 are final" opens a tidy sheet (screenshot
`demo-announcement-sheet.png`). Its text says "check your patients' pre-op status on the dashboard", but it has no button
to get there.

### F5. Mission update sheet is blank when the mission isn't on the phone
`MissionUpdateSheet` → `MissionInfoSheet.tsx:267` returns null if the mission isn't in PowerSync or the id is null and the
name doesn't match. `activeNotification` stays set, so tapping the same card again does nothing.

### F6. Wrong sheet for some admin alerts
Any `alert` with no `patientId` that isn't a mission update opens the **feedback** sheet for admins
(`NotificationSheetRouter.tsx:110`, `notificationRouting.ts:76`), e.g. the specialty case alert sent without a patient.

### F7. Non-admins can be sent to the Admin tab, which they don't have
Admin is mounted only for admins (`navigation/MainNavigator.tsx:256`). `navigate('Admin')` then fails silently in release and
skips the fallback (`profile_update_request`, 2FA reset, `new_user_signup` in both handlers). The server sends these only to
admins, so this mostly bites a demoted admin.

### F8. Coming back from a chart
- List taps open the chart on the Dashboard stack with `initial:false`, so Back goes to the patient list, not Notifications.
- `returnTo:'Notifications'` (only from the unassigned-patient sheet) switches tabs but leaves the chart on the Dashboard stack.
- Push omits `initial:false` (`PushNotificationService.ts:475-479`), so the chart can become the Dashboard tab's only screen.

### F9. Possible: sheets mounted already open
`NotificationSheetRouter` returns null until a tap, then mounts each `BottomSheet` with `visible` already true. `BottomSheet.tsx:94-104`
warns this can stop the sheet from appearing, silently. **In the one simulator run the announcement sheet did open**, so treat
it as an intermittent race to fix in passing (keep the router mounted, pass `visible={!!notification}`), not a proven cause.

### F10. Server-side bugs found on the way
- Four `redirectTo` values 404 on web too: `/admin/new-signups`, `/admin/user-feedback`, `/missions/<id>`,
  `/admin-dashboard?section=profileUpdateRequests&requestId=` (should be `/admin?section=profile-update-requests`).
- `POST /api/admin/POST/notifications` writes `notification_recipients` but no `user_notifications`, so nobody sees it.
- `profile_update_*` rows skip the unread count. `tellAdminsNobodyWasTold` (`round2Notices.ts:188`) pushes `patient_update` where its siblings push `case_list`.
- The list API (`apps/web/utils/notifications.ts:257-271`) doesn't return `category`, so the phone can't tell a My cases
  notice from a chart notice except by `redirectTo`.
- Dead helpers with no callers: `createNotificationWithRecipients` (`lib/notification-helpers.ts:21`),
  `utils/notifications/createNotification.ts`, `createNotificationForUsers.ts`, `specialtyNotification.ts`.

### F11. Why the demo feels worst
- The demo sends no push, so the only path is the list, which is where F2–F6 live.
- A new demo visitor (clinician + admin) had **one** notification, the admin announcement. The 5 seeded rows go to the seeded
  staff (amira, omar, huda, karim) and are copied to visitors only in some cases (`lib/demo/visitors.ts:447`).
  So most kinds can't be tried in the demo.
- The seed has drifted from real code: Telegram registration is seeded as `patient_update` (real: `alert`), and
  `new_user_signup` has no `redirectTo`.

## What works
- Admin sections `newSignups`, `profileUpdateRequests`, `pwReset` (+ email), `userFeedback` exist and react to new params.
  The opened section isn't scrolled into view, though.
- The chart handles a patient who isn't on the phone yet ("Getting this chart…", then a clear notice and Back).
- New signups, onboarding and feedback sheets work once open. Unassigned patient sheet works (fetches over the network).

## Push gateway (`feat/push-gateway`, PR 90)
- 39 commits ahead of main, 953 behind. A trial merge (`git merge-tree`) gives **27 conflicts**: docs (clinical, notifications,
  object-storage), `notifications-server` → `telegram-bots` rename plus 3 Go files added on main in the old folder, push-monitor
  views deleted on the branch but changed on main, `docker-compose.notifications*.yml`, migration journal + `0100_snapshot.json`
  (add/add: migration number clash), `instrumentation.ts`, demo policy/sections, `server-config/checks.ts`, two guard tests.
- It changes **how the server sends** pushes (one door `lib/push`, Go gateway), not how the phone handles a tap. The phone diff
  is 4 files of renamed text. So F1–F8 are needed either way, and they can be built after merging it.
- Gateway rule to carry over: `data` values are strings only, and alert `data` keys sit at the top level of the payload. The tap
  handler must read strings.
- Roadmap's next step, "push that carries only an ID; the phone fetches the text", fits a single tap router: push already
  carries `notificationId`, so a push tap can load the row and route it exactly like a list tap.

## Docs that cover notifications today

(Phase 5 of the plan removed the 11 `docs/notifications/*.md` files; the developer page `developers/notifications` replaces them.)

- Developer notes `docs/notifications/*.md`: 11 files, ~4,500 lines, last touched September (two in November). They describe the
  gorush/notifications-server path that the gateway replaces, and none describes tap routing.
- `CLAUDE.md:88-95` lists the notification API routes.
- Docs site: `admin/notifications.mdx`, `clinicians/mobile-app/notifications-calls-dictation.mdx`, `clinicians/telegram-notices.mdx`,
  `publishing/push.mdx`, `services/staff-bot.mdx`, plus `services/push-gateway.mdx` on the branch. The roadmap's Notifications
  table has 3 rows.
- Suggested shape (for the plan): one developer page "How notifications work" (producers → row/push → where a tap goes, with
  the route table generated from or tested against the router), replacing the 11 old files. The site keeps short user pages
  and points to `services/push-gateway`.

## Questions before the plan

On the survey board `notification-taps` (Q1-Q9). The list below is the first draft of them.
1. **Order:** merge `feat/push-gateway` into main first (resolve the 27 conflicts) and build the tap fixes on top? Or fix
   taps on main in parallel and merge the gateway when it's ready?
2. **One router:** OK to replace the three handlers with one pure function `targetFor(notification | pushData)` built on
   `redirectTo`, shared by list taps, sheets, push taps and go-links, with a test per row of `producers.md`?
3. **Sheet vs screen**, per kind: which should stay as a quick sheet on the Notifications tab, and which should go straight to
   the screen? Suggested: sheets for new signups, unassigned patient, onboarding, announcements, feedback, mission update,
   system notices. Straight to the screen for chart, My cases, staff chat thread, admin section.
4. **No phone page** (`/anesthesia-settings/…`, `organization-profile`, unknown paths): open the web page in the browser, or
   show a sheet that says "open on the web"?
5. **Testing F1:** prove push taps on a TestFlight build on your own server, or a dev build on the simulator with a local stack?
   (The demo can't receive push.)
6. **Demo:** should demo visitors get a sample of each notification kind, so taps can be tried there?
7. **Server fixes** (F10: four 404 links, invisible admin POST, unread count): part of this plan, or a separate small one?
8. **Docs:** OK to delete the 11 `docs/notifications/*.md` files and replace them with one current developer page?
