# Phone notification navigation targets: audit

Repo: `/Users/ke/ws/firstline-emr-notification-audit` @ `1dc37bee` (origin/main). Read-only: grep and reading only, nothing run.
Paths are relative to `apps/mobile/src/` unless they start with `apps/web/` or `packages/`.
React Navigation 7 (`apps/mobile/package.json:63-65`).

---

## 0. Cross-cutting: probably why sheets "don't open" (BROKEN, code-level)

`components/BottomSheet.tsx:94-104` and `:291-300` say: **keep BottomSheet mounted and toggle `visible`. Mounting it with `visible` already true drops `present()`, and the sheet never appears (no error).**
`NotificationSheetRouter.tsx:40` does exactly that. It returns `null` while `notification` is null, then mounts each sheet with `visible` hard-coded true (`:47, :63, :79, :86, :102, :113, :132, :145`). Every sheet child mounts its `<BottomSheet visible>` in the same commit (`NewSignupsSheet.tsx:82`, `UnassignedPatientSheet.tsx:134`, `OnboardingSheet.tsx:72`, `FeedbackAlertSheet.tsx:31`, `AdminNotificationSheet.tsx:183`, system sheet `NotificationSheetRouter.tsx:144`).
`MissionInfoSheet` is worse: it returns `null` until the mission is found (`screens/user-profile/components/MissionInfoSheet.tsx:267`). When PowerSync's `useMissions` resolves, the BottomSheet mounts already visible.
I haven't run this on a device. But the component's own docs say this pattern breaks silently, and it covers every notification sheet. Fix: keep the router mounted and pass `visible={!!notification}`, with the last notification kept for the close animation.

---

## 1. Registered tabs and routes: WORKS (Admin is conditional)

`navigation/MainNavigator.tsx` sets up the bottom tabs:
| Route | Line | Notes |
|---|---|---|
| `Home` → HomeStack (`HomeMain`, `CreatePatient`) | 206-213; `HomeStackNavigator.tsx:16-21` | |
| `Messages` → `MessagesScreen` | 215-224 | **Always mounted. No feature flag.** |
| `Notifications` → `NotificationsScreen` | 226-234 | **A tab, not a stack screen.** Has the unread badge. |
| `Dashboard` → PatientStack (`PatientDashboard`, `PatientChart`, Anesthesia*, `MyCases`, `TheatreList`) | 236-245; `PatientStackNavigator.tsx:60-86` | `PatientChart` has `getId=patientId` (:75) |
| `Profile` → `ProfileScreen` (re-export of `user-profile/ProfileScreenView`) | 247-254 | |
| `Admin` → AdminStack (`AdminDashboard`, `PowerSyncTest`) | 256-267 | **Mounted only when `user.isAdmin`.** Linking config is also conditional (:190). |

- For a non-admin, `navigate('Admin', …)` names a route that doesn't exist. In React Navigation 7 that is a dev-only console error ("action NAVIGATE … was not handled") and **a silent no-op in release**. `PushNotificationService.ts:403-491` catches only thrown errors, so it never reaches the `nav.navigate('Notifications')` fallback.
- `AdminStackNavigator.tsx:41-63` has its own "Access Denied" screen, but non-admins can never reach it because the tab isn't mounted.
- Phone paths that can send a non-admin to `Admin`: list taps on `profile_update_request` (`notificationRouting.ts:126-131`) and on a 2FA-reset `system_notification` (`:143-152`). Neither checks `isAdmin`; only the action text does (`:195, :212`). The push cases `new_user_signup`, `profile_update_request` and `two_factor_reset_*` (`PushNotificationService.ts:421-447`) don't check either. In practice the server sends these only to admins, so it bites only a demoted admin with old notices.

## 2. AdminDashboard `initialSection` / `email`: WORKS (two small gaps)

- Params: `screens/admin/AdminDashboardScreen.tsx:36-37` reads `route.params.initialSection` and `email` and passes them to `AdminDashboardView` (:60). The param type is at `AdminStackNavigator.tsx:13`.
- Accepted ids are `PHONE_ADMIN_SECTION_ORDER` (`utils/adminSections.ts:21-50`) and `SECTION_VIEWS` (`components/admin/sectionComponents.tsx:79-108`). **`newSignups` (:81), `profileUpdateRequests` (:84), `pwReset` (:86), `userFeedback` (:103) and `notifications` (:88) all exist.** Each needs a matching shared entry (`packages/shared/src/admin/constants.ts:111` etc.); all five have one.
- `email` is used: `AdminDashboardView.tsx:203` passes `openEmail` to `pwReset` only (`sectionComponents.tsx:86` → `PasswordResetView initialEmail`). `PasswordResetView.tsx:120-124` re-runs the search when `initialEmail` changes.
- Re-navigation while mounted is handled: `AdminDashboardView.tsx:76-84` (`useEffect` on `[initialOpenSection, initialEmail]` with a `lastLink` ref) opens the new section.
- Gap: the section opens but **isn't scrolled into view**, either on first mount or on re-navigation. Only the checklist path scrolls (`:132-145`). `pwReset` is item 7 and `userFeedback` item 24 in a long accordion list, so the user may see nothing change.
- Gap: an unknown id (e.g. a web id like `password-reset`) just leaves nothing open. That's harmless.

## 3. PatientChart via `navigate('Dashboard', {screen:'PatientChart', …})`: PARTIAL

- `PatientChart` is in the Dashboard stack (`PatientStackNavigator.tsx:69-79`). The list tap uses `initial:false` (`NotificationsScreen.tsx:159-163`), so `PatientDashboard` stays underneath and Back returns to the patient list, **not to Notifications**. List routes never set `returnTo` (`notificationRouting.ts:100-103, 110-113`).
- `returnTo` is set only by the specialty sheet's "View Full Patient Chart" (`NotificationSheetRouter.tsx:71`). `PatientChartScreen.tsx:55-62`: `handleBack` calls `navigate(returnTo)`, which bubbles up to the tab navigator and switches to the Notifications tab. **The chart stays pushed on the Dashboard stack**, so the next time the user taps Dashboard they get that old chart, with the tab bar hidden (`:41-53`), instead of the patient list.
- Push handler (`PushNotificationService.ts:475-479`) **omits `initial:false`**. In RN7, if the Dashboard tab was never opened, `PatientChart` becomes the stack's only route. Back then has no stack history: `navigation.canGoBack()` falls through to the tab navigator, which goes back to the first tab. The Dashboard stack is left rooted at that chart. Contrast `case_list`, which passes `initial:false` (:458), and `MainNavigator.tsx:131`.
- Inaccessible or not-yet-synced patient: `useChartOnPhone` (`hooks/useChartOnPhone.ts`) and `utils/chartOnPhone.ts:31-41`. While the query loads it shows nothing special (`checking`). Then for up to 20 s you see "Getting this chart…" with a spinner (`CHART_ARRIVAL_WAIT_MS`, :22, :27). After that: "This chart isn't on this phone. It arrives with the next sync once you have access (join the care team or start a 24-hour look)." (:28-29). A chart that disappears while open says "You no longer have access to this chart." and auto-backs after 2.5 s. All of these have a Back button (`components/patient-chart/ChartNotOnPhoneNotice.tsx:29-51`; `PatientChartScreen.tsx:64-80`). **This works.** Note: the notice sends every non-care-team user through a 20 s spinner first.

## 4. Messages `openThreadId`: PARTIAL (screen supports it, notifications never send it)

- `screens/MessagesScreen.tsx:9,15` reads `route.params.openThreadId`. `screens/messages/MessagesScreenView.tsx:136-158` opens it once `groupThreads` (internal threads only, `hooks/useMessages.ts:218`) contain the id or slug. It waits if another thread is already open (:139). Patient threads aren't searched.
- Used by `OnboardingSheet.tsx:53-58` and `PatientChartScreen.tsx:88-89`.
- **Notifications never pass it.** The route type allows it (`notificationRouting.ts:18`), but `message` and `missed_call` return `{tab:'Messages'}` with no params (:137-141). Push does `nav.navigate('Messages')` (`PushNotificationService.ts:413-419`).
- The server already supplies the id: internal-message notices store `redirectTo: /messages/${thread.id}` (`apps/web/app/api/internal-messages/[id]/route.ts:231`) and `sourceId: thread.id` (:232). Push data carries `redirectTo` (`apps/web/lib/NotificationService.ts:196-202`). Parsing `/messages/<id>` into `{openThreadId:id}` in both places would open the thread.
- Mismatch: `apps/web/app/api/telegram-thread/link-patient/route.ts:125-127` sends `type:'message'` with `patientId` and `redirectTo:/patient/<id>`. On the phone that goes to Messages (`notificationRouting.ts:137`); web opens the patient.

## 5. Profile `section` param: BROKEN (confirmed no-op)

- `NotificationSheetRouter.tsx:159` calls `onNavigate({ screen:'Profile', params:{section:'security'} } as any)`. This reaches `handleSheetNavigate` and then `navigateToRoute` (`NotificationsScreen.tsx:201-209, 153-180`), which switches on `route.tab`. That object has no `tab`, so no case matches and nothing happens. The sheet closes (`onClose()` at :160), so the button looks like it worked but went nowhere.
- `ProfileScreenView` has no `useRoute` and reads no params. A grep for `useRoute|route.params` in `screens/user-profile/` finds nothing. **Profile accepts no `section` param.** The 2FA entry point is a menu row, "Manage 2FA" (`screens/user-profile/ProfileScreenView.tsx:941`).
- And it doesn't matter yet: shouldOpenSheet never opens this sheet (see 7).

## 6. Each sheet

| Sheet | Renders | Buttons | Verdict |
|---|---|---|---|
| NewSignupsSheet (`NewSignupsSheet.tsx`) | pending signups via `useNewSignupsViewModel`; loading / error / "No pending signups" (:102-120) | Open Full Dashboard → Admin `newSignups` (works, admin-only); Approve / Deny per user (:131-164) | works, apart from §0 |
| UnassignedPatientSheet | fetches `GET /patient/:id` over the network, not PowerSync (:84). Shows patient detail, specialty card, "Resolved" state (:168+). Error: "Failed to load patient data" / "Patient not found" (:158-163) | View Full Patient Chart → PatientChart with `returnTo:'Notifications'` (partial, see §3); Change Specialty (only for triage/coordinator/admin, :67) | partial |
| OnboardingSheet | welcome text (:91-98) | Contact Admin → POST `/internal-messages/contact-admin`, then `CommonActions.navigate('Messages',{openThreadId})` (:40-58). Works if the new thread is in `groupThreads`. "Maybe later" closes. | works, apart from §0 |
| FeedbackAlertSheet | embeds `UserFeedbackView` (:52), `rawContent` | Open Feedback Dashboard → Admin `userFeedback` (works) | works. But it's shown for **any** admin `alert` with no `patientId` that isn't a mission update (`NotificationSheetRouter.tsx:110`), e.g. specialty case alerts with no patient (`apps/web/app/api/notifications/route.ts:129-137`). Those get the feedback list. |
| MissionUpdateSheet (`MissionUpdateSheet.tsx`) | looks up the mission in PowerSync by id, then by name from the legacy message (:24-31). Renders `MissionInfoSheet` | none of its own | **broken when not found**: `missionId` null and the name doesn't match, a mission not synced to this user, or one deleted. `MissionInfoSheet.tsx:267` returns `null`, so the tap does nothing. `activeNotification` stays set, and tapping the same card again is a no-op (same object, no re-render). |
| AdminNotificationSheet (`AdminNotificationSheet.tsx`) | type badge, date, message, markdown-ish description, signed images + gallery, links (`openServerLinkOrSay`), CTA (:183-334) | CTA via `actionUrlToRoute` (:34-49) | partial: see below |
| system_notification (inline, `NotificationSheetRouter.tsx:142-168`) | icon + message + "Set Up Now" | Set Up Now is a no-op (§5) | broken and unreachable (§7). **Message text hard-coded `color:'rgba(255,255,255,0.8)'` (:184)**: invisible white-on-white on the light theme. `palette` is imported (:10) but unused. |

AdminNotificationSheet `actionUrlToRoute` (:34-49):
- `/profile*` → `{tab:'Profile'}`. But the web's real profile page is `/my-profile` (`apps/web/app/my-profile`; `/profile` doesn't exist on web either). The web form's placeholder suggests `/profile` and `/profile?section=security` (`apps/web/components/adminDashboard/sections/notifications/AdminNotificationsView.tsx:199`). `/my-profile` matches no branch, so the CTA, labelled "View Details", does nothing.
- `/admin*` → always the `notifications` section, ignoring `?section=`. For non-admins this is a silent no-op (§1).
- `/messages*` → Messages with no thread id.
- Anything else (`/patient/<id>`, `/my-cases`, `https://…`) returns `null`. The CTA still renders as "View Details" (:324-333, :56) and **does nothing when pressed** (:173-179). It should either open the URL (`openServerLinkOrSay`, already imported at :24) or not render.
- Colours: themed (`colors.warning`, `textInverse`). No hard-coded rgba.

## 7. shouldOpenSheet vs NotificationSheetRouter mismatches: BROKEN

shouldOpenSheet (`notificationRouting.ts:56-80`) returns true, but the router (`NotificationSheetRouter.tsx:42-172`) renders nothing:
1. `alert` mission notice (`isMissionNotification`, :74) where the mission isn't in PowerSync: the router returns MissionUpdateSheet, which returns `MissionInfoSheet` → `null` (`MissionInfoSheet.tsx:267`). The tap does nothing.
2. **Every sheet case**: the router mounts BottomSheet with `visible` already true (§0), so the sheet may not present at all.
3. No path where shouldOpenSheet is true and the router hits `return null` outright: the `new_user_signup`/`isAdmin`, `specialty_no_doctors`/`patientId` and alert conditions match line-for-line (:62/44, :64/60, :72-76/83-125). The only drift is the mission-sheet null in item 1.

Router cases shouldOpenSheet never reaches:
- **`system_notification` (router :142-168)**: shouldOpenSheet's `default:` returns false. The tap goes to `getNotificationRoute` (:143-155), which handles only `/admin?section=password-reset…`. Every other system notice does nothing on tap (marked read only): set up 2FA again (`/my-profile?twoFactor=again`, `apps/web/lib/setUpAgain.ts:37,134`), mission assignment, deletion and request review (`/my-profile`), staff-bot linking (`/my-profile`), CLI/FHIR import notices (`/admin`), beta features (`/admin?section=beta-features`), and the org 2FA policy change (`/admin?section=organization-profile`). These cards also show no action text (:211-214).

Taps that do nothing at all (no sheet, route `null`), though web handles them:
- `patient_update` with no `patientId`: My cases and anesthesia notices (`apps/web/lib/my-cases/notices.ts:49,55` → `/my-cases`; `apps/web/lib/anesthesia/round2Notices.ts:115,121,189,196`; lead notice → `/anesthesia-settings/<id>`, `apps/web/lib/anesthesia/leadNotice.ts:69`).
- `alert` with no `patientId` for non-admins, when it isn't a mission update.
- `profile_update_request` / `new_user_signup` for non-admins (route to `Admin`, which isn't mounted).

## 8. Web click handling (for comparison)

- There's **no bell dropdown**. The bell is a link to the `/notifications` page (`apps/web/components/ui/bottom-menu.tsx:140-142`, `apps/web/components/ui/userDrawer.tsx:116`). `NotificationToast` is mounted in `apps/web/components/nav/LoggedInNav.tsx:209`. Clicking the toast goes to `/patient/<patientId>` or else `/notifications` (`apps/web/components/notifications/NotificationToast.tsx:116-121`).
- On the page, `apps/web/components/notifications/NotificationsView.tsx:108-110,332` calls `getModalHandler(n)` (`apps/web/components/notification-modals/NotificationModalRouter.tsx:37-71`). If that returns a modal it opens; otherwise `handleNotificationClick` (`apps/web/components/notifications/NotificationsViewModel.ts:299-333`) does **`router.push(redirectTo)`, else `router.push('/patient/'+patientId)`**, after marking read (:309-315).
- Web modals (4): NewSignups (`redirectTo==='/admin/new-signups'` or `type==='new_user_signup'`, for anyone), UnassignedSpecialtyPatient (`specialty_no_doctors` with `patientId`), Onboarding (`profile_update_approved`), AdminNotification (`announcement`/`reminder`/admin `alert`). That's the same set as the phone except mission and feedback, which the phone added. The AdminNotificationModal CTA is a plain `router.push(actionUrl)` (`apps/web/components/notification-modals/AdminNotificationModal.tsx:92-96`), so any path works there.
- `/admin?section=<web-id>` is read once on mount from `window.location.search` (`apps/web/components/adminDashboard/AdminDashboardView.tsx:283-288`). `/admin` is admin-only: the proxy sends non-admins home (`apps/web/proxy.ts:237-238`).

redirectTo values the server writes, whether web resolves them, and the phone mapping to mirror (web id → phone id from `packages/shared/src/admin/constants.ts`):
| redirectTo (source) | Web | Phone today | Suggested phone target |
|---|---|---|---|
| `/patient/<id>` (+`?section=medications`, `apps/web/lib/rx-cancellation.ts:214`) | page | chart if type is alert / patient_update / specialty; **Messages** if type is `message` | Dashboard › PatientChart `{patientId}` (+`initialTab`, which the screen supports: `PatientChartScreen.tsx:19,85`) |
| `/messages/<threadId>` (`apps/web/app/api/internal-messages/[id]/route.ts:231`) | page `app/messages/[id]` | Messages, no thread | Messages `{openThreadId}` |
| `/messages` (missed call, `apps/web/lib/calls.ts:516`) | page | Messages | same |
| `/my-profile`, `/my-profile?twoFactor=again` | page | nothing (system_notification) / Profile (profile_update_*) | Profile (+ 2FA setup when `twoFactor=again`) |
| `/admin?section=password-reset&email=` | page + section | Admin pwReset + email ✔ | ✔ |
| `/admin?section=beta-features` / `organization-profile` / `/admin` | page + section | nothing | Admin `{initialSection: appId}` (betaFeatures). `organizationProfile` is `onPhone:'none'`, so open the dashboard or the web |
| `/admin/new-signups` (`apps/web/lib/notification-helpers.ts:430`) | **404**, but the modal intercepts first | sheet ✔ | Admin newSignups |
| `/admin-dashboard?section=profileUpdateRequests&requestId=` (`apps/web/lib/notifications/profileUpdateNotifications.ts:69`) | **404** (no `app/admin-dashboard`) | Admin profileUpdateRequests ✔ (by type) | ✔. Web bug: should be `/admin?section=profile-update-requests` |
| `/admin/user-feedback` (`apps/web/app/api/feedback/route.ts:236`) | **404** | feedback sheet ✔ | Admin userFeedback |
| `/missions/<id>` (`apps/web/app/api/admin/POST/update-mission/route.ts:211`) | **404** (no `app/missions`) | mission sheet (§6) | mission sheet, or Profile › missions |
| `/my-cases` (`apps/web/lib/my-cases/notices.ts:55`, `apps/web/lib/anesthesia/round2Notices.ts:121,196`) | page | nothing | Dashboard › MyCases (`initial:false`) |
| `/anesthesia-settings/<missionId|org>` (`packages/shared/src/anesthesia/settingsPage.ts:33`) | page | nothing | no phone page. Open the web URL |
| `/notifications` (push fallback, `apps/web/lib/NotificationService.ts:209`) | page | Notifications tab | ✔ |

## 9. `category` column and API fields: `category` NOT RETURNED; `redirectTo` and `patientId` ARE returned

- Schema: `apps/web/db/schema/notifications.ts:47`, `category varchar(50)` (`'internal_message' | 'patient_message' | 'patient_action' | null`). It's written by `apps/web/lib/NotificationService.ts:161` and used for push delivery (`:203-204`).
- The phone list calls `GET /api/notifications/<userId>` (`viewModels/NotificationsViewModel.ts:100`) → `apps/web/app/api/notifications/[id]/route.ts:10-66` → `getUserNotifications` (`apps/web/utils/notifications.ts:223-276`). Fields returned per row (:257-271): `_id` (the notificationId), `id` (the user_notification id), `notificationId`, `message`, `type`, `read`, `readAt`, `dismissed`, `dismissedAt`, `createdAt`, **`patientId`**, **`redirectTo`**, `sourceId`. **No `category`, `subject` or `methods`** (the phone type declares `methods`, :38, but never gets it).
- Phone `Notification` type (`viewModels/NotificationsViewModel.ts:20-48`) has `redirectTo` and `patientId`, no `category` and no `sourceId`. Its `type` union lacks nothing the enum has (`apps/web/db/schema/notifications.ts:16-27`).
- Push data (`apps/web/lib/NotificationService.ts:196-202`) is `{type, notificationId, patientId, redirectTo, ...pushData}`. `pushData.type` overrides `type` (e.g. `mission_updated`, `case_list`, `notification`, `two_factor_reset_*`). The push handler reads `redirectTo` only for 2FA (`PushNotificationService.ts:439-441`). `patient_message` notices are push-only, with no row (`apps/web/lib/notifications/patientMessageNotices.ts:104-116`).
- To add `category`, select `notifications.category` in `apps/web/utils/notifications.ts:230-245` and map it at :257-271. Then add it to the phone type.
