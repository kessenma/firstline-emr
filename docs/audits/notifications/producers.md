# Notification producers — firstline-emr (origin/main 1dc37bee)

75 entries in producers.json (68 live code paths + 7 demo seed/copy). Line = the trigger call site; helper noted in `notes`. Push = via lib/delivery `deliverExternal` (approved accounts only, per-user toggles + quiet hours, may route to the staff Telegram bot instead; nothing on a demo). Default push data = `{type: rowType, notificationId, patientId?, redirectTo?}` merged with `pushData`.

## By rowType

### alert (9)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/admin/POST/update-mission/route.ts:205 | admin edits a mission |  | no | /missions/<missionId> | all mission members | mission_updated |
| app/api/feedback/route.ts:231 | user submits feedback |  | no | /admin/user-feedback | all admins | alert |
| app/api/telegram-intake-form/[token]/route.ts:401 | patient submits Telegram intake form | patient_action | yes | /patient/<patientId> | all triage users (fallback: all clinicians), authorizedOnly:false | alert |
| app/api/notifications/route.ts:128 | new case for a specialty (SpecialtyCell -> utils/client/notifyDoctorsOfSpecialty; also proxied by /api/user/send-specialty-notification) | patient_action | sometimes | /patient/<patientId> (only when patientId given) | clinicians of the specialty (client-supplied userSettings list) | notification |
| app/api/patient/care-team/route.ts:277 | care-team lead conflict detected |  | yes | /patient/<patientId> | conflicting clinicians | alert |
| app/api/patient/care-team/route.ts:295 | care-team lead conflict detected (admin copy) |  | yes | /patient/<patientId> | all admins | alert |
| app/api/patient/care-team/resolve-conflict/route.ts:130 | admin resolves lead conflict |  | yes | — | conflicting clinicians | alert |
| app/api/patient/care-team/lead-request/accept/route.ts:102 | lead request accepted |  | yes | — | one user (requester) | alert |
| app/api/patient/care-team/lead-request/decline/route.ts:80 | lead request declined |  | yes | — | one user (requester) | alert |

### any enum value (default message) (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/admin/POST/notifications/route.ts:56 | admin API creates an arbitrary notification |  | sometimes | any (request body) | notification_recipients only | — (no push) |

### message (2)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/telegram-thread/link-patient/route.ts:122 | patient redeems Telegram link code (Go bot -> web) |  | yes | /patient/<patientId> | one user (code creator) | — (no push) |
| app/api/internal-messages/[id]/route.ts:224 | staff chat message sent | internal_message | no | /messages/<threadId> | other thread participants | message |

### missed_call (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/calls/[id]/end/route.ts:184 | call ends while callees still ringing | missed_call | no | /messages | callees still ringing (minus caller) | missed_call |

### new_user_signup (2)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/auth/signup/route.ts:294 | new user signs up |  | no | /admin/new-signups | all admins | new_user_signup |
| lib/demo/seed.ts:1923 | demo seed: New sign-up waiting for approval: Nadia Fares (Doctor) |  | no | — | seeded staff: amira,omar | — (no push) |

### patient_update (31)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/patient/route.ts:325 | patient created (web/phone) | patient_action | yes | /patient/<patientId> | all triage users (authorizedOnly:false) | patient_update |
| lib/rx-cancellation.ts:201 | prescription cancelled (patient QR / pharmacy QR / clinician routes) | patient_action | yes | /patient/<patientId>?section=medications | care team minus canceller | patient_update |
| app/api/patient/care-team/route.ts:335 | someone adds a user to a patient's care team | case_list | yes | /my-cases | one user (added member) | case_list |
| lib/my-cases/cases.ts:280 | planner/clinician asks to be on a case (planCase) | case_list | yes | /my-cases | planners or admins | case_list |
| lib/my-cases/cases.ts:326 | case moved (patchCase) | case_list | yes | /my-cases | people on the case | case_list |
| lib/my-cases/cases.ts:374 | case cancelled | case_list | yes | /my-cases | people on the case | case_list |
| lib/my-cases/cases.ts:552 | assign: someone asks onto a case | case_list | yes | /my-cases | planners or admins | case_list |
| lib/my-cases/cases.ts:562 | assign: user put on a case | case_list | yes | /my-cases | one user | case_list |
| lib/my-cases/cases.ts:608 | removeAssignment: user taken off | case_list | yes | /my-cases | one user | case_list |
| lib/my-cases/cases.ts:618 | removeAssignment: user left a case | case_list | yes | /my-cases | planners or admins | case_list |
| lib/my-cases/roomTeams.ts:297 | user put on a room team (afterFill) | case_list | no | /my-cases | one user | case_list |
| lib/my-cases/settings.ts:142 | setting turned on puts user on cases (tellTurnedOn) | case_list | yes | /my-cases | one user | case_list |
| lib/my-cases/drafts.ts:504 | day list published | case_list | no | /my-cases | each person on the list | case_list |
| lib/my-cases/calls.ts:127 | call for cover sent ('Can you take this?') | case_list | yes | /my-cases | call recipients | case_list |
| lib/my-cases/calls.ts:234 | answering a call already filled | case_list | yes | /my-cases | one user (answerer) | case_list |
| lib/my-cases/calls.ts:246 | call answered/place taken | case_list | yes | /my-cases | one user (call sender) | case_list |
| lib/my-cases/calls.ts:256 | call answered -> planners told | case_list | yes | /my-cases | planners or admins | case_list |
| lib/my-cases/filledCalls.ts:72 | place filled -> tell callers | case_list | yes | /my-cases | call sender(s) | case_list |
| lib/my-cases/sweep.ts:41 | sweep: unpublished draft reminder | case_list | no | /my-cases | one user (last editor) | case_list |
| lib/my-cases/sweep.ts:87 | sweep: no list for tomorrow | case_list | no | /my-cases | mission planners | case_list |
| lib/my-cases/sweep.ts:124 | sweep: mission starts soon | case_list | no | /my-cases | mission planners | case_list |
| lib/anesthesia/leadNotice.ts:60 | user marked anesthesia lead (POST /api/my-cases/roles) | case_list | no | /anesthesia-settings/<missionId|org> | one user | case_list |
| lib/anesthesia/requests.ts:446 | anesthesia requested | case_list | yes | /my-cases | anesthesia staff / leads of the mission | case_list |
| lib/anesthesia/requests.ts:461 | 'now' anesthesia request reached nobody | case_list | yes | /my-cases | all admins (minus asker) | patient_update |
| lib/anesthesia/requests.ts:584 | request taken / given back / given to / withdrawn / closed (moveRequest) | case_list | yes | /my-cases | asker, taker or target (per action) | case_list |
| lib/anesthesia/requests.ts:673 | case closes an open anesthesia request | case_list | yes | /my-cases | one user (asker) | case_list |
| lib/anesthesia/requests.ts:722 | sweep: 'now' request still not taken -> told again | case_list | yes | /my-cases | mission roles standing 'told again' | case_list |
| lib/anesthesia/requests.ts:730 | sweep: request passed up / still open | case_list | yes | /my-cases | one user (asker) | case_list |
| lib/demo/seed.ts:1895 | demo seed: New patient registration: Yusuf Saad via Telegram |  | yes | /patient/<patientId> | seeded staff: huda,karim,amira | — (no push) |
| lib/demo/seed.ts:1902 | demo seed: New patient registration: Mariam Haddad via Telegram |  | yes | /patient/<patientId> | seeded staff: huda,karim,amira | — (no push) |
| lib/demo/seed.ts:1916 | demo seed: New <Trauma> patient assigned: Mahmoud Qasem |  | yes | /patient/<patientId> | seeded staff: omar | — (no push) |

### profile_update_approved | profile_update_denied (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/admin/profile-update-requests/[requestId]/route.ts:241 | admin approves/denies a profile change |  | no | /my-profile | one user (requester) | — (no push) |

### profile_update_request (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/profile-update-requests/route.ts:164 | user requests a profile field change |  | no | /admin-dashboard?section=profileUpdateRequests&requestId=<requestId> | all admins | — (no push) |

### specialty_no_doctors (2)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/notifications/specialty-no-doctors/route.ts:42 | specialty assigned that has no clinicians | patient_action | yes | /patient/<patientId> | authorized triage users | specialty_no_doctors |
| lib/demo/seed.ts:1909 | demo seed: New <Oncology> patient: Fatima Noori. No doctors with this specialty yet. |  | yes | /patient/<patientId> | seeded staff: amira,omar | — (no push) |

### system_notification (17)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/admin/POST/approve-users/route.ts:87 | admin approves account(s) |  | no | — | approved users | account_approved |
| app/api/admin/POST/review-mission-request/route.ts:146 | admin approves/denies a mission join request |  | no | /my-profile | one user (requester) | mission_request_review |
| app/api/admin/POST/assign-mission-members/route.ts:120 | admin adds/removes users to/from a mission |  | no | /my-profile | affected users | mission_member_added | mission_member_removed |
| app/api/admin/POST/delete-mission/route.ts:133 | admin deletes a mission |  | no | /my-profile | former mission members | mission_deleted |
| app/api/user/recovery-codes/route.ts:32 | backup-code window in its last day (on reading recovery-code status) |  | no | /my-profile?twoFactor=again | one user | system_notification |
| lib/twoFactorResetPolicy.ts:321 | admin asks for a 2FA reset (two_admins policy) |  | no | /admin?section=password-reset&email=<email> | other admins (not asker, not the person) | two_factor_reset_request |
| lib/twoFactorResetPolicy.ts:413 | second admin approves/declines a 2FA reset request |  | no | /admin?section=password-reset&email=<email> | one user (requesting admin) | two_factor_reset_decided |
| lib/twoFactorResetPolicy.ts:536 | admin changes 2FA reset policy |  | no | /admin?section=organization-profile | other admins | system_notification |
| lib/staff-bot/admin.ts:302 | admin runs staff-bot 'remind' action |  | no | /my-profile | selected users not linked to Telegram | — (no push) |
| lib/staff-bot/linking.ts:341 | Telegram connected to staff bot |  | no | /my-profile | one user | — (no push) |
| lib/staff-bot/linking.ts:399 | /stop sent in Telegram (unlinked) |  | no | /my-profile | one user | — (no push) |
| lib/confirmations/signIn.ts:311 | sign-in denied in Telegram ('Not me') |  | no | /my-profile | one user | — (no push) |
| lib/cli/notices.ts:116 | command-line key expires soon / expired |  | no | /admin | all admins | system_notification |
| lib/cli/notices.ts:208 | FHIR import/pull handed over for confirmation (CLI or 'leave for another admin') |  | no | /admin | all admins (minus handing-over admin) | system_notification |
| lib/fhir/jobs/service.ts:347 | FHIR file import finished |  | no | /admin | all admins | system_notification |
| lib/fhir/autosend/tick.ts:377 | OpenEMR auto-send stuck |  | no | /admin | all admins | system_notification |
| lib/anesthesia/round2Notices.ts:162 | anesthesia drug list / case templates changed (app/api/anesthesia/{drug-list,templates}) |  | no | /admin?section=beta-features | all admins (minus changer) | system_notification |

### (copies of seeded rows) (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| lib/demo/visitors.ts:447 | demo visitor copy created |  | same as original | original with patientId rewritten to the space copy | the visitor | — (no push) |

### (none) (5)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/telegram-thread/[telegramChatId]/save-message/route.ts:147 | patient sends a Telegram message | patient_message | sometimes (in push data) | (Telegram targetPath /patient/<id> or /patient-dashboard) | care team, else triage staff | patient_message |
| app/api/calls/route.ts:163 | staff call initiated | call | no | — | callees | (none: payload.call.event=invite) |
| app/api/calls/[id]/accept/route.ts:108 | call accepted elsewhere -> stop other rings |  | no | — | other ringing callees | (none: payload.call.event=cancel) |
| app/api/calls/[id]/end/route.ts:170 | call ended -> stop rings |  | no | — | still-ringing callees | (none: payload.call.event=cancel) |
| app/api/admin/push-devices/[id]/test/route.ts:79 | admin sends test push to a device |  | no | — | one device's user | test |

### (none: admin_notifications row) (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| lib/demo/seed.ts:1931 | demo seed: admin announcement 'Surgery lists for day 3 are final' |  | no | — | everyone (admin notifications list) | — (no push) |

### (none: admin_notifications row, route.ts:70) (1)

| file:line | trigger | cat | patientId | redirectTo | recipients | push data.type |
|---|---|---|---|---|---|---|
| app/api/notifications/admin/route.ts:88 | admin broadcasts announcement/alert/reminder |  | no | (Telegram targetPath /messages/admin-notifications) | authorized clinicians and/or triage users | admin_notification |

## Distinct redirectTo patterns (live code, excl. demo)

| redirectTo | count |
|---|---|
| `/my-cases` | 25 |
| `/my-profile` | 8 |
| `(none)` | 8 |
| `/patient/<patientId>` | 6 |
| `/admin` | 4 |
| `/admin?section=password-reset&email=<email>` | 2 |
| `/admin/new-signups` | 1 |
| `/admin-dashboard?section=profileUpdateRequests&requestId=<requestId>` | 1 |
| `/missions/<missionId>` | 1 |
| `/admin/user-feedback` | 1 |
| `/patient/<patientId> (only when patientId given)` | 1 |
| `/patient/<patientId>?section=medications` | 1 |
| `/messages/<threadId>` | 1 |
| `/messages` | 1 |
| `/my-profile?twoFactor=again` | 1 |
| `/admin?section=organization-profile` | 1 |
| `/anesthesia-settings/<missionId|org>` | 1 |
| `/admin?section=beta-features` | 1 |
| `(Telegram targetPath /messages/admin-notifications)` | 1 |
| `(Telegram targetPath /patient/<id> or /patient-dashboard)` | 1 |
| `any (request body)` | 1 |

Demo seed: `/patient/<id>` ×4, none ×2 (new_user_signup, admin announcement).

## Push data.type that differs from the row type
- `account_approved` (row system_notification) — approve-users
- `notification` (row alert) — /api/notifications specialty case alert → phone opens Notifications tab, not chart
- `case_list` (row patient_update) — all My cases + anesthesia round-2 notices (kind, missionId, day)
- `two_factor_reset_request` / `two_factor_reset_decided` (row system_notification)
- `mission_updated` (row alert), `mission_deleted`, `mission_request_review`, `mission_member_added|removed` (row system_notification) — phone tap switch has no case for these → Notifications tab
- Inconsistency: `tellAdminsNobodyWasTold` (round2Notices.ts:188) has category case_list but no pushData → data.type `patient_update`.

## Push with NO in-app `notifications` row
- `admin_notification` — admin announcements (admin_notifications table; notificationId is the admin_notifications id; ignores prefs/quiet hours)
- `patient_message` — patient Telegram message (patientMessageNotices.ts:104)
- VoIP/PushKit call invite/cancel — payload `{call:{callId,event,callerId,callerName,reason?}}`, no data.type (lib/voipPush.ts → Go voip.go)
- `test` — admin push-device test (direct to Go /api/push/send)
- `transcription_complete` and a local `case_list`/draft_unpublished reminder are phone-local notifications (apps/mobile TranscriptionJobsContext.tsx:230, myCasesReminder.ts:127) — no server producer.

## In-app rows with NO push
- profile_update_request / approved / denied (direct inserts in lib/notifications/profileUpdateNotifications.ts; also no unread-count bump)
- link-patient `message` row (utils/notifications.ts createNotificationForUser; no unread bump)
- staff-bot notices with `external:false` (remind, Telegram connected/disconnected, sign-in 'Not me')
- admin POST /api/admin/POST/notifications — writes notification_recipients but no user_notifications ⇒ invisible to recipients

## Other findings
- redirectTo targets with no web page (web NotificationsViewModel does router.push(redirectTo) → 404): `/admin-dashboard?...`, `/missions/<id>`, `/admin/user-feedback`, `/admin/new-signups`.
- Demo seed drift: Telegram registration seeded as patient_update (real: alert + patient_action); seeded new_user_signup has no redirectTo (real: /admin/new-signups); seed sets no category/subject/sourceId and no notification_recipients.
- Dead helpers (no production callers): createNotificationWithRecipients (lib/notification-helpers.ts:21), utils/notifications/createNotification.ts, createNotificationForUsers.ts, specialtyNotification.ts, utils/notifications.ts createNotificationForAccountType.
- No notification also sends email; only signup sends a welcome email to the new user, and 2FA reset sends the person an email + Telegram account notice (tellPersonOfReset, no row/push).
- Go notifications-server originates no Apple/FCM pushes: it only relays /api/push/send, /send-batch, /voip. cron.go sends Telegram follow-ups to patients (saved with sender 'bot' → no patient_message notice); outbox.go delivers web-queued staff-bot Telegram messages; autosend.go only POSTs the web auto-send tick (which may raise the 'stuck' and CLI-key-expiry admin notices); staffbot.go calls web /api/staff-bot/internal/* (link/unlink → recordInApp rows).
- Telegram-only senders (no row, no push): lib/staff-bot/calls.ts (call notices), lib/staff-bot/accountNotices.ts (password reset / 2FA reset), lib/confirmations/signIn.ts (sign-in approval), linking welcome/test.
