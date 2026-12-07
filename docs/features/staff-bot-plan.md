# Staff Bot Plan

Working plan and checklist for a **staff Telegram bot**: a second notification channel for staff
that does not depend on Firstline's Apple push key.

Status lives in [Tracking](#tracking) at the bottom. Kyle's answers are in
[Decisions from Kyle](#decisions-from-kyle); anything new and undecided goes in
[Open questions](#open-questions). Update all three as phases land.

## Goal

An organization can run Firstline on its own server and still have staff hear about things when the
app is closed, without sending anything through a push server that Firstline (the publisher)
controls.

Staff link their own Telegram account to their Firstline account once. After that, Firstline sends
short notices to that chat through a bot the organization owns. Telegram's app does the "wake the
phone" part.

## Why this is needed (what the code says today)

- Push is iOS only, sent by `apps/notifications-server` through Gorush to APNs.
- APNs only accepts pushes signed with the key of the team that published the app. A self-hosted
  server can't send push to the App Store app (`apps/docs/content/docs/services/telegram-bot.mdx`,
  `apps/docs/content/docs/self-hosting/mobile-app.mdx`).
- Self-hosted installs support the web app only today, so their staff get **no** out-of-app
  notifications at all. The bot is useful to web-only staff from day one, before any mobile work.
- Android builds exist but have no push (`GORUSH_ANDROID_ENABLED: "false"`).

## Outcome we want

- An admin creates a bot in BotFather, sets one env var, and turns the feature on in the admin
  dashboard.
- A staff member connects Telegram from their profile in under a minute, on web or in the app.
- Every notification that would have been a push arrives in Telegram instead (or as well),
  respecting the same per-person settings and quiet hours.
- When a patient writes in, their care team hears about it outside the app (it doesn't today).
- Telegram is only the doorbell. Linking, settings and everything else happen in Firstline.
- By default the Telegram message contains **no patient information**. The admin chooses how much
  detail leaves the server.
- An admin can see who is reachable, who isn't, and what failed.
- Nothing changes for installs that don't configure the bot.

## Non-goals

- Not a chat interface to the EMR. Staff can't read charts, reply to patients, or take clinical
  actions from Telegram. No bot menus. The only buttons that change anything are confirmations
  the web app creates, such as approving a sign-in (D12, and the organization sign-in plan, D6).
- Not a replacement for in-app notifications. The database rows (`notifications`,
  `user_notifications`) stay the source of truth.
- Not for patients. The patient bot is untouched.
- No codes or passwords through the bot, and no password resets. Since 7 Dec 2026 (Kyle) the bot
  may confirm a sign-in by number matching: see [organization sign-in plan](./organization-sign-in-plan.md), D6 and D7.
- No true call ringing. Telegram can't drive CallKit (see Phase 6 for what it can do).
- Other messengers (Signal, Matrix, WhatsApp, ntfy) are out of scope, but the delivery layer is
  built so one could be added as another channel.

---

## Findings that shape the plan

Read these before starting; file paths are from the repo root.

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The patient bot treats **every** incoming chat as a patient: any message creates a thread and a patient record. | `apps/notifications-server/main.go` (`messageHandler`) | Staff must never talk to the patient bot as staff. Use a **separate bot**. |
| F2 | Patient link codes are 6 chars from a fixed alphabet; `/start CODE` is already used for patients. | `main.go` (`linkCodeRegex`), `apps/web/lib/telegram-db-helpers.ts` | Staff codes must use a format that can't match that regex. |
| F3 | `NotificationService.send()` is the unified path: DB rows, then preference + quiet-hours filter, then push. | `apps/web/lib/NotificationService.ts` | One natural seam for a second channel. |
| F4 | Eight routes call `pushNotificationService` directly and skip that filter. Seven of them ignore the master toggle and quiet hours by accident; announcements do so on purpose. | See [the eight direct callers](#the-eight-direct-callers-f4) | Phase 0 routes them through `NotificationService`, which fixes the seven. |
| F5 | Push is fire-and-forget with no delivery record. `GET /api/push/stats` is a placeholder. | `apps/notifications-server/push.go`, `main.go` | The bot needs its own outbox and log; nothing to reuse. |
| F6 | The Go server refuses to start without `TELEGRAM_BOT_TOKEN`, and reports healthy only when a Gorush URL is set. | `apps/notifications-server/config.go`, `main.go` | Must become optional so a server can run the staff bot alone. |
| F7 | Service-to-service calls authenticate with `FIRSTLINE_SERVICE_KEY` (Go → web API, and `/api/push/voip`). | `api.go`, `main.go`, `apps/web/lib/voipPush.ts` | Every new endpoint uses the same key. Phase 0 makes all `/api/push/*` handlers consistent. |
| F8 | Notification text is free-form and can carry patient details ("Patient from X speaking Y", message previews). Docs already disclose that Apple push text "can include a patient's name". | `app/api/notifications/route.ts`, `app/api/internal-messages/[id]/route.ts` (`buildNotificationPreview`), `apps/docs/.../leadership/data-and-privacy.mdx` | Bot text can't just reuse the push body. It needs its own templates and an admin-set detail level. |
| F9 | Preferences live in `user_settings`, which is in the PowerSync sync rules and the mobile schema. | `apps/web/db/schema/userSettings.ts`, `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/db/powerSyncSchema.ts` | Don't add columns there. Keep bot state in new tables read over the API. |
| F10 | There is no organization-settings table. `patient_intakes` is the precedent for a single-row config table edited from the admin dashboard. | `apps/web/db/schema/patientIntake.ts` | Add a single-row `staff_bot_settings`. |
| F11 | The app's navigation lists `firstline://` as a link prefix, but no URL scheme is registered in `Info.plist` or `AndroidManifest.xml`. Associated domains are `webcredentials:firstline.care` only. | `apps/mobile/src/navigation/MainNavigator.tsx`, `apps/mobile/ios/FajrEMR/*.entitlements` | Links from Telegram can't open the app today. Universal links can never work for a self-hosted domain with the App Store binary; a custom scheme can. |
| F12 | Calls ring through PushKit directly (not Gorush). `evaluateCallees()` decides reachability from `ios_voip` devices. | `apps/web/lib/calls.ts`, `app/api/calls/route.ts`, `apps/notifications-server/voip.go` | Calls are a separate, later phase with different semantics ("notified", not "ringing"). |
| F13 | The `patient_message` category and the **Patient Messages** toggle exist, but nothing sends that category. A patient's message only raises the thread's unread count; nobody is told outside the app. | `NotificationService.ts`, `app/api/telegram-thread/[telegramChatId]/save-message/route.ts` | Phase 2B adds it, for push and the bot alike. |
| F14 | The web app has no unit-test runner (bun scripts only). Go has `go test`. Mobile has jest. | `apps/web/package.json`, `apps/notifications-server/Makefile` | Keep bot logic in pure functions testable with `bun test`; test the Go side against a fake Bot API. |
| F15 | The docs site must not describe unbuilt features, and names the staff bot as an example. | `apps/docs/CLAUDE.md` | No `apps/docs` changes until the phase that ships the feature. This file is the plan. |
| F16 | Pending accounts get no API session except on routes that opt in with `allowPending` (today only `user/device-token`), and can't sign in on the web at all. The app has a waiting room screen. | `apps/web/lib/dal.ts`, `apps/web/lib/auth.ts`, `apps/mobile/src/screens/WaitingRoomScreen.tsx` | A pending user can only link from the app's waiting room (Phase 4). The link routes opt in with `allowPending`. |
| F17 | `getCareTeamRecipients(patientId, null)` already answers "who to tell about this patient", from `patient_care_team`. | `apps/web/lib/server/careTeamRecipients.ts` | Phase 2B uses it; no new recipient logic. |

### The eight direct callers (F4)

All paths are under `apps/web/app/api/`. "Skips" means the master push toggle, category toggles and
quiet hours are all ignored today.

| Route | What it sends | In-app row today | Phase 0 |
| --- | --- | --- | --- |
| `notifications/route.ts` | "New case for *specialty*" to doctors | `createNotificationWithRecipients` | `notificationService.send`, category `patient_action`. Bug fix |
| `notifications/[id]/route.ts` (POST) | A notice to chosen users | `createNotificationForMultipleUsers` | `notificationService.send`. Bug fix. No caller of this POST was found in web or mobile: confirm, and delete it if dead |
| `admin/POST/approve-users` | "Account approved" | None | `notificationService.send`, type `system_notification`. Bug fix, and the user gains an in-app row |
| `admin/POST/assign-mission-members` | Added to / removed from a mission | Hand-written inserts into the three notification tables | `notificationService.send`; delete the hand-written inserts. Bug fix |
| `admin/POST/update-mission` | Mission updated | `createNotificationForUser` per member | Same. Bug fix |
| `admin/POST/delete-mission` | Mission deleted | Hand-written inserts | Same. Bug fix |
| `admin/POST/review-mission-request` | Request approved / denied | Hand-written inserts | Same. Bug fix |
| `notifications/admin` | Admin announcements | Its own `admin_notifications` table | Stays a bypass on purpose (the admin docs say so). Calls `deliverExternal({ respectPreferences: false })` |

When swapping a route over, check the unread count isn't raised twice: `NotificationService.send()`
increments it itself.

---

## Architecture decisions

**D1. A separate bot, in the same Go service.**
New env `STAFF_BOT_TOKEN` on `notifications-server`. A second `bot.Bot` instance with its own
handlers runs beside the patient bot. Each bot is optional; the service starts with either or both.
*Rejected:* one bot for both audiences. F1 makes it unsafe, and it mixes staff and patient privacy
postures in one chat identity.

**D2. One notification path in the web app.**
`apps/web/lib/NotificationService.ts` is the entry point for anything that leaves an in-app
notification. Routes don't call `pushNotificationService` or insert notification rows themselves.

Under it sits a new module, `apps/web/lib/delivery/`, with one function, `deliverExternal()`. It
applies preferences and quiet hours, picks channels, and hands off to APNs (existing
`pushNotificationService`) and/or the bot outbox.

Only these may call `deliverExternal()` directly, because they have no row in `notifications`:
admin announcements, patient messages (Phase 2B), calls (Phase 6), and bot test or link messages.
Nothing outside `lib/delivery/` imports `pushNotificationService`.

**D3. A Postgres outbox, drained by Go.**
The web app writes one row per recipient to `notification_deliveries`. A worker in
`notifications-server` claims rows (`FOR UPDATE SKIP LOCKED`), sends, and records the result. Woken
by `pg_notify`, with a short poll as a fallback. This gives retries, rate limiting, an audit log and
"notifications server was down" recovery, none of which the push path has.
The web app never holds the staff bot token.

**D4. Web renders, Go sends.**
The web app decides the final text, button URL and options, because the notification semantics and
the privacy policy live there. Go is a dumb, careful sender.

**D5. Privacy by default: three detail levels, set by the admin.**

| Level | Example | Uses free-form text? |
| --- | --- | --- |
| `minimal` (default) | "New internal message" | Never |
| `standard` | "New message from Dr. Amira Hassan" / "New patient needs triage" | Never. Staff names and notification type only |
| `full` | Same text the Apple push would carry | Yes |

In plain words: `minimal` says that something happened, `standard` adds what kind and which
colleague, `full` adds the details. A patient's message reads "New patient message" at `minimal` and
`standard`, and only names the patient at `full`.

`minimal` and `standard` are built from templates keyed by notification type, so no patient detail
can leak through a body string. Admin announcements are admin-written: `standard` and `full` include
the message, `minimal` says "New announcement from your admin team".
All messages are sent as plain text (no `parse_mode`, same choice as `lib/telegram-send.ts`) with
`protect_content: true` so they can't be forwarded or saved from the chat.

**D6. Linking starts in Firstline and is confirmed in Firstline.**
1. Signed-in user opens Profile → Notifications → **Connect Telegram**.
2. Web creates a one-time token (10 min, stored hashed) and shows a `https://t.me/<bot>?start=<token>`
   link, a QR code of it, and an 8-digit fallback code.
3. User presses **Start** in Telegram. The bot passes the token and the Telegram user's id and name
   to the web API (service key).
4. Web creates the link as `pending_confirm`. The profile page (polling) shows
   "Connect Telegram account *Kyle E (@kyle)*? **Confirm** / **Not me**".
5. On confirm the link becomes `active`, the bot says so, and an in-app notification records it.

Step 4 is the point: a leaked or forwarded link can't attach someone else's Telegram to an account,
because only the signed-in owner can confirm.
*Constraints (v1):* one Telegram account per staff user, and one staff user per Telegram account.
Someone with two Firstline accounts on one server (in practice, developers) needs a second Telegram
account or disconnects first.

*Pending accounts* may link, so they hear when they're approved. Until then the only thing sent to
them is the approval notice. They can only do this from the app's waiting room (F16).

**D7. Routing mode is an org setting.**

| Mode | Behaviour | Meant for |
| --- | --- | --- |
| `off` | Bot sends nothing | Default until an admin turns it on |
| `bot_only` | Bot for everyone linked; APNs not attempted | Self-hosted |
| `push_first` | APNs if the user has an active alert device, otherwise the bot | Firstline-hosted, bot as a fallback (Android, web-only staff) |
| `both` | APNs and the bot | Transition periods |

"Has an active device" can't decide this alone: on a self-hosted server the app still registers
tokens that will never deliver. Hence an explicit mode. Defaults when an admin first turns the bot
on: `push_first` if the notifications server has an Apple key (Firstline's own server), `bot_only`
if it doesn't.

**D8. Same personal settings as push.**
The existing master toggle, category toggles and quiet hours apply to the bot unchanged. No new
columns in `user_settings` (F9). "Pause Telegram" is a status on the link row.

**D9. Go owns the bot's runtime state; the admin owns the policy.**
On start and every 30 s, Go writes `bot_id`, `bot_username`, a token hint and a heartbeat to
`staff_bot_settings`. The web app and dashboard read the database, with no HTTP call to Go and no
build-time bot name.
The token itself is set in the env file only. The hint is its first two and last two characters
(`71…xQ`), so an admin can see which token is loaded. It can't be viewed in full or edited.
If `bot_id` changes (a different bot), all links become `needs_relink`: the new bot can't message
people who never started it. This also covers restoring a backup onto another server.

**D10. Buttons go to an opaque web URL.**
Each message carries one inline button to `{PUBLIC_URL}/go/<deliveryId>`. That page requires sign-in
and redirects to the notification's `redirectTo`. No patient id ever appears in a Telegram URL.
Opening the native app from that page is Phase 5.

**D11. Polling, not webhooks.**
Same as the patient bot: no public hostname needed. One poller per bot token, so every environment
needs its own bot.

**D12. As little Telegram as possible.**
The bot does two things: finishes a link that was started in Firstline, and delivers notices.
Linking, confirming, pausing, testing, settings and reading the notification all happen in
Firstline. The bot understands `/start` and `/stop` (people expect `/stop` to work) and answers
everything else with one short pointer back to the app. When a choice comes up later, pick the
version that keeps the work in the app.

*Changed 7 Dec 2026 (Kyle):* the bot also answers `/app` with the server's app setup page, and
relays taps on confirmation buttons (sign-in approval) to the web app, which decides. Rules for
those buttons: [organization sign-in plan](./organization-sign-in-plan.md), D6. Kyle wants the
bot to grow toward more agent-style features later; confirmations are the building block for
that.

---

## Data model

New Drizzle schema file `apps/web/db/schema/staffBot.ts`, exported from `schema/index.ts`.
Migrations are **generated** (`pnpm --filter web db:generate`), never hand-written.

**`staff_bot_settings`** (single row)

| Column | Notes |
| --- | --- |
| `enabled` bool, default false | Admin switch. The bot is live only when this is true **and** the token is set |
| `mode` varchar | `bot_only` \| `push_first` \| `both` |
| `detail_level` varchar, default `minimal` | D5 |
| `quiet_hours_behavior` varchar, default `drop` | `drop` \| `silent` (Q3) |
| `calls_enabled` bool, default false | Phase 6 |
| `org_display_name` varchar | Shown in bot messages ("…at Clinic Name"). Temporary home, see below |
| `bot_id` bigint, `bot_username`, `bot_token_hint`, `bot_heartbeat_at`, `bot_last_error` | Written by Go only (D9) |
| `updated_by`, `created_at`, `updated_at` | |

A separate admin section for the organization's name, legal documents and branding is planned.
Until it exists the name lives here. Read it through one function (`getOrgDisplayName()` in
`lib/delivery/`) so that when that section lands, the function changes and this column is dropped.

**`staff_bot_links`**

| Column | Notes |
| --- | --- |
| `user_id` FK users, cascade, **unique** | |
| `telegram_user_id` bigint, **unique**; `chat_id` bigint | Equal for private chats; store both |
| `telegram_username`, `telegram_first_name` | For the confirm screen and the admin table |
| `bot_id` bigint | The bot this link was made with (D9) |
| `status` | `pending_confirm` \| `active` \| `paused` \| `blocked` \| `needs_relink` |
| `linked_at`, `confirmed_at`, `last_delivery_at`, `last_error`, `last_error_at` | |

Unlinking deletes the row.

**`staff_bot_link_tokens`**

`user_id`, `token_hash` (sha256, unique), `code_hash`, `expires_at`, `used_at`, `created_at`.
Consumed atomically: `UPDATE … SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`.

**`notification_deliveries`** (outbox and log)

| Column | Notes |
| --- | --- |
| `channel` | `staff_bot` for now. Column exists so APNs could log here later |
| `user_id` FK cascade; `notification_id` FK set null | |
| `kind` | Notification type, or `admin_notification`, `patient_message`, `call_invite`, `test`, `link_event` |
| `dedupe_key` unique nullable | `<notificationId>:<userId>:<channel>`; stops double enqueue |
| `collapse_key` nullable | e.g. `thread:<id>`; used in Phase 2B (patient messages) and Phase 7 |
| `text`, `button_url`, `silent` | `text` is set to null once the row reaches a final state |
| `status` | `pending` \| `sending` \| `sent` \| `failed` \| `dropped` |
| `drop_reason` | `expired`, `unlinked`, `blocked`, `user_inactive`, `disabled` |
| `priority` smallint | `0` call invite, `1` ordinary, `2` bulk (see Rate limits) |
| `attempts`, `next_attempt_at`, `locked_at`, `expires_at` | Retry and TTL |
| `provider_message_id` | Telegram message id, for edits and deletes later |
| `last_error`, `created_at`, `sent_at` | |

Index on (`status`, `priority`, `next_attempt_at`). A daily job deletes rows older than 30 days.

Things to check when adding these tables:

- `pnpm --filter web db:baseline` / `db:baseline:check` (fresh-install baseline) and the
  `db-schema-check` workflow.
- Whether any of them belong in backups (`apps/web/lib/backup/`, and the list in
  `apps/docs/.../self-hosting/backups.mdx`). Recommendation: back up `staff_bot_settings` and
  `staff_bot_links`; never the tokens or the outbox.
- "Clear test data" and user deletion paths: cascades should cover them, verify.
- Do **not** add them to PowerSync sync rules.

---

## Flows

### Sending

```
trigger → NotificationService.send()   (or one of the four allowed direct callers, D2)
  → deliverExternal({ userIds, kind, title, body, data, category, respectPreferences, notificationId })
      1. filter users by preferences + quiet hours   (moved out of NotificationService)
      2. load staff_bot_settings + active links
      3. per user, choose channels by mode (D7)
      4. APNs users  → pushNotificationService (unchanged)
         bot users   → render text for detail_level → INSERT notification_deliveries → pg_notify
  → Go worker: claim → re-check link + user → sendMessage → mark sent / retry / dropped
```

At send time the worker re-checks that the link is `active`, the user is still `authorized`, and the
row hasn't expired. Anything else is `dropped` with a reason, never sent late.

Default TTLs: ordinary notifications 6 h, the approval notice 24 h, `call_invite` the ring timeout
(a comment in `app/api/calls/route.ts` says 45 s; confirm the real value in Phase 6).

### Telegram errors

| Response | Action |
| --- | --- |
| 429 with `retry_after` | Pause the whole worker for that long, then resume |
| 403 "bot was blocked by the user" | Link → `blocked`; row → `dropped`. User sees a banner in Profile |
| 403 "user is deactivated", 400 "chat not found" | Link → `needs_relink`; row → `dropped` |
| 5xx, network | Retry with backoff (5 s, 30 s, 2 min, 10 min), then `failed` |
| 409 on `getUpdates` | Another poller has this token. Log loudly, back off, write `bot_last_error` |

### Rate limits

Telegram's published limits (bots FAQ, checked 2026-12-06): about **30 messages per second** across
all chats, **1 per second in one chat** (short bursts tolerated), 20 per minute in a group. Beyond
that it answers 429 with `retry_after`.

The limiter lives in the Go outbox worker, not in `NotificationService` or `lib/delivery`:

- The limit is per bot token, and the worker is the only thing that sends with it. The web app may
  run more than one process; they couldn't share a count.
- The web side only inserts rows, which takes milliseconds for any number of recipients. Pacing
  there would hold an admin's request open for 12 s on a 300-person announcement.
- Apple push has no such limit, so it shouldn't be slowed.

How the worker paces:

| Rule | Value |
| --- | --- |
| Overall | Token bucket, 25 per second (headroom under 30). `STAFF_BOT_MAX_PER_SECOND` to change it |
| Same chat | At least 1 s apart. A second row for that chat waits; it isn't skipped |
| Order | By `priority`, then oldest first: `0` call invites, `1` ordinary notices and patient messages, `2` announcements and other bulk sends. A 300-person announcement can't hold a call or a new-case notice behind it |
| 429 | Pause all sending for `retry_after` plus a little jitter. The row goes back to `pending` and doesn't count as a failed attempt |
| Expiry | Rows still expire while they wait (a call invite after the ring timeout) |
| Groups | Not applicable: the bot leaves groups |

Tests (Go, fake clock): never more than 30 in any one-second window; 100 rows take about 3.8 s; two rows for one chat are 1 s apart; a call
invite enqueued behind 100 announcement rows goes out first; a 429 pauses everything.

### Inbound (staff bot)

Private chats only. Nothing a user types is stored.

| Input | Reply |
| --- | --- |
| `/start <token>` | Link flow (D6) |
| `/start` with no token, or an 8-digit code | Ask for / accept the fallback code. Max 5 wrong codes per chat per hour |
| `/stop` | Unlink and confirm |
| Anything else | Two lines: what this bot is, and where to manage it in Firstline (D12) |
| Message from an unlinked stranger | "This bot is for staff of an organization that uses Firstline." No org name, no patient-bot name |
| Added to a group | Leave. Also disable group joins in BotFather (`/setjoingroups`) |
| `my_chat_member`: user blocked / unblocked the bot | Link → `blocked` / back to `active` |

---

## Admin dashboard

A new **Staff Bot** section in the `notifications` category
(`apps/web/components/adminDashboard/sections/staff-bot/`, View + ViewModel, registered in
`sectionRegistry.ts`, id added to `AdminSectionId` in `packages/shared/src/admin/`).

1. **Status.** Not configured / waiting for bot / running as `@name`. Token hint (`71…xQ`, read
   only), last heartbeat, queue depth, sent and failed in the last 24 h, last error. When not configured: a short setup checklist
   (BotFather steps, the env var name, "one bot per server").
2. **Settings.** On/off, mode, detail level with a live preview of the same notification at each
   level, quiet-hours behaviour, organization name, calls on/off (Phase 6).
3. **Coverage.** Every staff member with how they can be reached: Apple push, Telegram, both,
   neither. A count at the top ("9 of 31 staff can't be reached outside the app"). Per person:
   **Send test**, **Disconnect**. In bulk: **Remind to connect** (an in-app notification).
4. **Delivery log.** Recent rows from `notification_deliveries`, filter by status and person, with
   the failure reason. No message text (it is already nulled).

What the dashboard deliberately can't do:

- Set, change or reveal the bot token. It lives in the env file (repo rule in `AGENTS.md`); the
  dashboard shows the four-character hint and nothing more.
- Link a staff member on their behalf. Telegram only lets a bot message someone who pressed Start.
- Read anyone's Telegram messages.

Existing panels that change:

- **Send Admin Notification**: the "who gets the push" copy becomes channel-neutral.
- **User Notifications** log already has a delivery-method filter; add the bot as a value if cheap.
- **Push Notifications Monitoring**: health should stop reading "unhealthy" on a server that has no
  Apple key by design.

API (admin session required, existing convention):
`GET /api/admin/GET/staff-bot`, `POST /api/admin/POST/staff-bot`,
`GET /api/admin/GET/staff-bot-deliveries`, `POST /api/admin/POST/staff-bot-action`.

Mobile admin dashboard parity (`apps/mobile/src/components/admin/sections/`) is optional and last.

## Staff experience

- **Web:** `apps/web/components/user-profile/NotificationSettings.tsx` gains a Telegram card:
  not available / Connect / waiting for confirm / connected as @name (Pause, Send test, Disconnect)
  / blocked or needs relink (Reconnect).
- **Mobile:** the same card in `apps/mobile/src/screens/settings/SettingsSheet.tsx`, opening the
  `t.me` link directly. Also offered on `WaitingRoomScreen.tsx` to people waiting for approval.
- **Profile** always shows which Telegram account is connected, and the password-reset email
  (`apps/web/utils/emails/forgot-password.ts`) mentions it, so a hijacked link is visible. A
  password reset does not disconnect Telegram.
- API (user session): `GET /api/staff-bot/me`, `POST /api/staff-bot/link-token`,
  `POST /api/staff-bot/confirm`, `PATCH /api/staff-bot/link` (pause), `DELETE /api/staff-bot/link`,
  `POST /api/staff-bot/test`. `me`, `link-token`, `confirm` and `DELETE link` opt in with
  `allowPending`.
- First message after linking tells staff: this bot only sends notices, it will never ask for a
  password or a code, and how to stop it.

---

## Edge cases

Each one names the phase that must handle it. Add to this list as new ones turn up.

### Identity and linking

| Case | Handling | Phase |
| --- | --- | --- |
| Link forwarded or shoulder-surfed | In-app confirm with the Telegram name (D6) | 1 |
| Token reused or expired | Hashed, single-use, 10 min; bot says "ask for a new link" | 1 |
| Code guessing | 8 digits, 5 tries per chat per hour, plus in-app confirm | 1 |
| Staff code sent to the **patient** bot | 8 digits can't match the 6-char patient regex; it would still be saved as a patient message. Optional: patient bot recognizes the shape and replies "wrong bot" without creating a patient | 1 |
| Telegram account already linked to another staff user | Refuse, say so | 1 |
| User relinks with a different Telegram account | Old link replaced after the new one is confirmed | 1 |
| Shared phone / shared Telegram account | Not supported in v1 (one-to-one). Document it | 1 |
| Pending (not yet approved) user wants to hear about approval | May link from the app's waiting room; only the approval notice is sent until approved (D6, F16) | 2, 4 |
| Pending user is denied instead | Link is deleted with the denial; nothing is sent | 2 |
| One person, two Firstline accounts on one server | Not supported. Second link is refused with a clear message | 1 |
| Same person at two organizations | Two bots, two chats. Messages name the organization | 1 |

### Delivery

| Case | Handling | Phase |
| --- | --- | --- |
| User blocks the bot | 403 → `blocked`, profile banner, shows in Coverage | 2 |
| User unblocks | `my_chat_member` → `active` | 2 |
| Telegram account deleted | → `needs_relink` | 2 |
| Notifications server down | Rows wait in the outbox; expired ones are dropped, not sent late | 2 |
| Worker dies mid-send | `sending` rows with an old `locked_at` are reclaimed. At-least-once: a rare duplicate is accepted | 2 |
| Same notification enqueued twice | `dedupe_key` unique | 2 |
| Announcement to hundreds of staff | Outbox + rate limit | 2 |
| Rate limited by Telegram | Pace under the limits and honour `retry_after` globally ([Rate limits](#rate-limits)) | 1 |
| Big announcement delays urgent notices | Priority order: calls, then ordinary, then bulk | 1 |
| Patient sends ten messages in a row | One notice per thread per person until that person opens the thread (Phase 2B) | 2B |
| Burst of internal messages in one thread | Phase 7 coalescing; until then one Telegram message each | 7 |
| Long text | Truncate well under 4096 chars | 2 |
| `PUBLIC_URL` is localhost in dev | Telegram may reject the URL button. Fall back to a text line with the URL. Verify against the Bot API | 2 |

### Privacy

| Case | Handling | Phase |
| --- | --- | --- |
| Patient detail in free-form bodies | Templates for `minimal` / `standard` (D5) | 2 |
| Patient's own words in a notice | Never below `full`; at `full` a short preview at most, and fixed text for photos and voice notes | 2B |
| Patient id in a URL | Opaque `/go/<deliveryId>` (D10) | 2 |
| Messages forwarded out of the chat | `protect_content: true` | 2 |
| Messages stay in Telegram forever | Default `minimal`; optional delete-on-read in Phase 7 (bots can delete their own messages for 48 h only) | 7 |
| Message text at rest in the outbox | Nulled on final state; rows purged after 30 days | 2 |
| Bot token leaked | Someone could message linked staff as the bot. Docs: treat as a password, `/revoke` in BotFather; links survive a token rotation | 3 |
| Phishing through a look-alike bot | Welcome message states what the bot never asks for; Profile shows the real bot's username | 1 |

### Routing

| Case | Handling | Phase |
| --- | --- | --- |
| User has both Apple push and Telegram | Mode decides (D7); `push_first` avoids doubles | 2 |
| Self-hosted server holds device tokens that can't deliver | `bot_only` ignores them | 2 |
| Quiet hours | Same rule as push (`drop`), or `silent` if the admin chooses (Q3) | 2 |
| Announcements skip personal settings today | Kept on purpose, as the only bypass | 0 |
| Seven other routes skip them by accident | Fixed by routing through `NotificationService` | 0 |
| Patient writes from a chat not linked to a patient yet | Tell Triage staff (`findOnlyTriageStaffIds`), same throttle | 2B |
| Patient has no care team | Same: Triage staff | 2B |
| Staff member is typing in that thread right now | Still notified in v1; the notice is harmless. Revisit if noisy | 2B |
| User turned off a category | Applies to both channels | 2 |

### Lifecycle and operations

| Case | Handling | Phase |
| --- | --- | --- |
| User denied, deauthorized or deleted | Worker checks `authorized` at send time; FK cascade removes the link | 2 |
| Admin swaps to a different bot | `bot_id` mismatch → all links `needs_relink`, Coverage shows it, in-app reminder | 1 |
| Backup restored on another server | Same as above | 1 |
| Two containers during a deploy | 409 on `getUpdates`; tolerate and retry | 1 |
| Dev, staging and prod sharing a token | Not allowed; documented, detected by 409 | 1 |
| Telegram unreachable from the server's country | `TELEGRAM_BOT_API_URL` override in Go (the web app already has it) for a proxy or self-hosted Bot API server | 1 |
| Feature turned off with rows in the queue | Dropped with `disabled` | 2 |

### App and links

| Case | Handling | Phase |
| --- | --- | --- |
| Button tapped while signed out | `/go/…` → sign in → continue | 2 |
| Button tapped by someone else | `/go/…` checks the delivery belongs to the signed-in user | 2 |
| Wanting the native app, not the browser | Phase 5: register the `firstline://` scheme; `/go` page offers "Open in app" | 5 |
| App is pointed at a different server than the link | App compares the link's server with the active one and says so instead of opening the wrong record | 5 |
| No app badge without Apple push | Can't fix. App refreshes counts when it comes to the foreground | 4 |
| App keeps asking for push permission on a server that can't push | `GET /api/server-info` tells the app; it offers Telegram instead | 4 |
| Call can't ring | Phase 6: a message, not a ring; caller is told | 6 |
| Call message arrives after the call ended | TTL equal to the ring timeout; edit the message to "Missed call" | 6 |

---

## Phases

Each phase is shippable on its own and leaves `main` working. The bot parts of Phases 1–2B ship
dark (nothing is sent to Telegram unless `enabled` is set in the database). Phase 0B and Phase 2B
also change push behaviour for everyone, on purpose.

### Phase 0: One notification path

Two parts, two PRs. 0A changes nothing a user can see; 0B fixes the bypasses.

**0A. The seam**

- [x] `apps/web/lib/delivery/index.ts`: `deliverExternal()` with the preference + quiet-hours filter
      moved out of `NotificationService.getUsersWithPushEnabled` into a pure, exported function.
      Only channel for now: APNs.
- [x] `NotificationService.send()` calls `deliverExternal()`.
- [x] Go: `TELEGRAM_BOT_TOKEN` optional; patient bot starts only if set. Health reports each part
      separately (`patient_bot`, `staff_bot`, `apns`) and is "healthy" when the configured parts are.
- [x] Go: one service-key check shared by every `/api/push/*` handler; the web client sends the key
      on each call (as `lib/voipPush.ts` does).
- [x] Go: honour `TELEGRAM_BOT_API_URL`.
- [x] Pure-function tests (`bun test`) for the preference filter: master toggle, each category,
      quiet hours across midnight, calls bypass, no settings row.

**0B. Fix the direct callers** (table under F4)

- [x] Move the seven accidental bypasses to `notificationService.send()`, one commit per route.
      Remove their hand-written inserts and direct push calls. (`notifications/[id]` POST had no
      caller and was removed instead.) `send()` gained `pushData`, so the app still gets the
      `type` it routes on (`account_approved`, `mission_updated`, …).
- [x] Give each a category where one fits (`patient_action` for new cases); mission and account
      notices have none and follow the master toggle and quiet hours only.
- [x] Announcements call `deliverExternal({ respectPreferences: false })`, with a comment pointing
      at the admin docs line that promises it.
- [x] Only `lib/delivery/` imports the push client, enforced by `lib/delivery/boundary.test.ts`.
- [x] `apps/docs/content/docs/admin/notifications.mdx`: check the page still matches what
      announcements and quiet hours now do.

**Done when:** types check; the Go server starts with no patient token; with quiet hours on for a
test user, a mission update and a new-case alert create the in-app row but send no push, and an
announcement still does.

### Phase 1: The bot and linking

- [x] Schema: the four tables. Generate migration, baseline, schema check.
- [x] Go `staffbot.go`: second bot instance, private-chat guard, `/start`, `/stop`, the one
      catch-all reply (D12), `my_chat_member`, leave groups, heartbeat + `getMe` + token hint into
      `staff_bot_settings`, `bot_id` change → `needs_relink`.
- [x] Go `staffbot_outbox.go`: claim, send, retry, error table above, TTL. LISTEN/NOTIFY plus poll.
- [x] Go `ratelimit.go`: the pacing in [Rate limits](#rate-limits), with an injectable clock and the
      tests listed there.
- [x] Web service-key routes for Go: `POST /api/staff-bot/internal/link` (token or code + Telegram
      user). Status flips (blocked, sent, heartbeat) are direct SQL from Go, like
      `deactivateDeviceToken` in `voip.go`.
- [x] Web user routes: `me`, `link-token`, `confirm`, `link` (PATCH, DELETE), `test`.
- [x] Web profile card with QR, fallback code, confirm step, connected state. The connected
      Telegram account is always visible on the profile.
- [x] Welcome and "disconnected" bot messages. Text lives in one module
      (`packages/shared/src/staff-bot/messages.ts`) keyed for later translation.
- [x] Go tests against a fake Bot API (`bot.WithServerURL` + `httptest`): link, wrong code limit,
      403 → blocked, 429 pause, expired row dropped, reclaim after crash.
- [x] Compose: `STAFF_BOT_TOKEN` in `docker-compose.notifications.yml` and the local one.

**Done when:** on a local stack with a real test bot, a demo user links from the web profile,
confirms, gets the test message, `/stop` unlinks, and blocking the bot shows "blocked" in the
profile.

### Phase 2: Real notifications

- [x] `deliverExternal()` gains the bot channel: settings + links lookup, mode routing (D7),
      enqueue with `dedupe_key`, `pg_notify`.
- [x] Templates per notification type for `minimal` and `standard`
      (`packages/shared/src/staff-bot/templates.ts`), with a test that fails when a
      `NotificationType` has no template.
- [x] `/go/[deliveryId]` page: sign-in, ownership check, redirect.
- [x] `quiet_hours_behavior`.
- [x] Approval notice reaches a linked pending user; a denial deletes their link.
- [x] Profile banner for `blocked` / `needs_relink`.
- [x] Outbox cleanup job (text nulling, 30-day purge).
- [x] Bun script `scripts/test-staff-bot.ts` that enqueues one of each kind for a user.

**Done when:** with `enabled = true` set by hand, every notification type reaches Telegram at each
detail level, `minimal` and `standard` output contains no patient field for a seeded patient (assert
it in a test), and quiet hours and category toggles behave as they do for push.

### Phase 2B: Patient messages reach the care team

Channel-neutral: this fixes F13 for Apple push too. It can start once Phase 0 is in; the Telegram
side comes for free after Phase 2.

- [x] In `app/api/telegram-thread/[telegramChatId]/save-message/route.ts`, after the message is
      saved and when `sender` is `patient`: work out recipients and call `deliverExternal()` with
      category `patient_message`. Fire-and-forget; a failure must not fail the save.
- [x] Recipients: `getCareTeamRecipients(thread.patientId, null)`. If the thread has no patient yet,
      or the patient has no care team: `findOnlyTriageStaffIds()`.
- [x] No row in `notifications`. The thread's unread count is the in-app signal already; a bell row
      per message would flood it.
- [x] Throttle: one notice per thread per person until that person opens the thread. A per-user
      marker (`patient_message_notices`), cleared when they load the thread on the web or reply.
      The existing reset-unread route has no callers, and the app reads threads through offline
      sync, so a person can also be told again after an hour.
- [x] Text: "New patient message" at `minimal` and `standard`; patient name and a short preview at
      `full` only. Photos and voice notes get fixed text. Reuse the idea in
      `buildNotificationPreview` (`app/api/internal-messages/[id]/route.ts`).
- [x] Button opens the patient's message thread through `/go/…`.
- [x] Check the other inbound paths (`new-patient`, `link-patient`, media uploads) so a first
      message or a photo isn't missed and a link code isn't announced as a message.
- [x] Docs when it ships: `clinicians/messaging.mdx`, and the **Patient Messages** toggle
      description in `admin/notifications.mdx`.

**Done when:** a patient on the demo data sends three messages; each care team member gets exactly
one notice; after one of them opens the thread, the next patient message notifies that person
again; a user with **Patient Messages** off gets none.

### Phase 3: Admin dashboard, docs, ship

- [x] Staff Bot section: Status, Settings, Coverage, Delivery log, actions.
- [x] Admin API routes.
- [x] Monitoring panel copy for servers without Apple push.
- [x] Password-reset email mentions the connected Telegram account.
- [x] Demo seeder (`apps/web/scripts/seed-demo.ts`): a few links and deliveries for screenshots.
- [x] Docs, now that it exists (F15): a "Staff bot" service page for IT; admin page for the section;
      a clinician how-to; a new row in "What leaves your server" in `data-and-privacy.mdx`; update
      `self-hosting/mobile-app.mdx`, `services/telegram-bot.mdx`, `about/roadmap.mdx`. Run
      `node apps/docs/scripts/code-refs.mjs`. Short, humble wording.
- [ ] Update root `CLAUDE.md` (Notifications System section) and
      `apps/notifications-server/CLAUDE.md`. Written out in
      [staff-bot-claude-md-changes.md](staff-bot-claude-md-changes.md): editing CLAUDE.md files needs
      Kyle's approval.

**Done when:** an admin with only BotFather and the docs can set it up end to end on a fresh
install, and staff can be reached with no Apple key configured.

### Phase 4: Mobile app

- [x] `GET /api/server-info` (public, minimal): `{ push: { apns }, staffBot: { enabled, botUsername } }`.
- [x] Settings sheet Telegram card (same states as web).
- [x] The same card on `WaitingRoomScreen.tsx` for pending accounts ("Get told on Telegram when
      you're approved").
- [x] When the server has no Apple push: don't prompt for push permission, hide APNs diagnostics,
      point to Telegram.
- [x] Refresh unread counts and the notification list on foreground.
- [x] Android gets the same card (its only out-of-app channel).

**Done when:** on the simulator against a server with no Apple key, the app offers Telegram, links,
and shows the connected state.

### Phase 5: Open in the app

- [x] Register the `firstline://` scheme (iOS `CFBundleURLTypes`, Android intent filter). Needs an
      app release.
- [x] `/go` page: on a phone, show **Open in app** (a tap; redirects from in-app browsers are
      unreliable) and **Continue in browser**.
- [x] App handles `firstline://go/<deliveryId>?server=<base>` (the id is the outbox row, like the web link): server mismatch check, then the
      existing `handleNotificationTap` routing.

**Done when:** tapping a Telegram button on a phone with the app installed lands on the right screen
in two taps.

### Phase 6: Calls

- [x] `evaluateCallees()` adds `hasBotLink`. `POST /api/calls` returns per-callee `ringing` /
      `notified` / `unreachable`; caller UI says "will be notified on Telegram, can't ring".
- [x] `call_invite` delivery: high priority, TTL equal to the ring timeout, sent ahead of ordinary
      rows in the queue.
- [x] On accept, decline, cancel or timeout: edit the message to "Missed call from …" or "Answered".
- [x] Respects `notifyCalls`; quiet hours follow the existing caller-confirms rule.

**Done when:** calling a Telegram-only user produces a message within a few seconds, and the message
is corrected when the call ends.

### Phase 7: Polish

- [x] Coalescing staff-thread notices: edit the earlier unread message ("3 new messages, the latest from …").
- [x] Optional delete-on-read within 48 h (admin setting, Go sweep every 30 s).
- [ ] Translated bot messages and templates. Blocked: the app has no translation setup or per-user
      language yet. Bot text is keyed in `packages/shared/src/staff-bot/`, ready for it.
- [x] Mobile admin dashboard section (same content as the web one; 5 jest tests for its wording).

Considered and dropped (D12): bot buttons such as Mark read or Mute, a `/status` command, and a
staff group chat for announcements.

---

## Decisions from Kyle

Answered 2026-12-06. These are settled; the sections above already reflect them. Q14 and Q15 were
agreed "for the prototype": fine to revisit once real teams use it.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Bot token in the dashboard, or env only? | Env only. Dashboard shows the first two and last two characters, read only (D9) |
| Q2 | Default detail level? | `minimal` |
| Q3 | Quiet hours: drop or deliver silently? | `drop`, with `silent` as an admin setting |
| Q4 | Default mode on Firstline's own server? | `push_first` for the prototype |
| Q5 | Can a pending user link? | Yes. Only the approval notice is sent until approved |
| Q6 | Keep the in-app confirm step? | Yes. More generally: as much as possible in the app, as little as possible in Telegram (D12) |
| Q7 | Does a password reset disconnect Telegram? | No. Show the linked account on the profile and in the reset email |
| Q8 | Direct push callers that skip settings and quiet hours? | Fix them. Route everything through the shared `NotificationService` (Phase 0B) |
| Q9 | Should a patient's message notify the care team? | Yes (Phase 2B) |
| Q10 | Where does the organization name come from? | A field in Staff Bot settings for now; moves to the planned organization section (name, legal docs, branding) when that exists |
| Q11 | One person with two accounts on one server? | Not supported |
| Q12 | Telegram only? | Yes for v1 |
| Q13 | Keep announcements skipping personal settings and quiet hours? | Yes, as the one exception |
| Q14 | Patient messages: one notice per thread until opened, or one per message? | One until opened, for the prototype |
| Q15 | No care team, or a chat not linked to a patient yet: tell all Triage staff? | Yes, for the prototype |
| Q16 | Account approval also leaves an in-app notification? | Yes |

## Open questions

None right now. Add new ones here with a recommended default, so work isn't blocked, and move them
to the table above once Kyle answers.

---

## Coordinating with the branding work

Kyle is moving the app away from Fajr-specific naming toward per-organization branding, with an
admin section for the organization's name, legal documents and logos. For this plan:

- Don't hard-code "Firstline" or an organization name in bot text, templates or the `/go` page.
  Read both through one function (`getOrgDisplayName()` and, if needed, a product-name
  equivalent) so the branding work can swap the source.
- `staff_bot_settings.org_display_name` is a stopgap (Q10). If the organization section lands
  first, skip the column and read from there.
- Bot copy in `packages/shared/src/staff-bot/messages.ts` should take the names as parameters.
- Before starting a phase, check `main` for the branding changes and rebase.

## Rules for agents working on this

- Read root `CLAUDE.md`, `AGENTS.md`, and the area guide for whatever you touch first.
- One phase per branch or PR (0A and 0B separately). Don't start a phase before the previous one's
  "Done when" is met.
- New notifications go through `notificationService`. Don't import `pushNotificationService` or
  insert into the notification tables from a route.
- Keep work in the app, not in Telegram (D12).
- pnpm only. Conventional Commits.
- Schema changes: edit `apps/web/db/schema/`, then `pnpm --filter web db:generate`. Check
  `_journal.json`, run `db:baseline:check`.
- Check types: `pnpm --filter web check-types`, `pnpm --filter mobile check-types`. Go:
  `cd apps/notifications-server && go vet ./... && go test ./...`.
- Mobile runs on Hermes: no `AbortSignal.timeout()`.
- No secrets in the repo. Test bot tokens go in gitignored env files.
- Never log a bot token, a link token, a URL that contains one, or a full chat id.
- Docs site pages only in Phase 3 or later (F15).
- Use a throwaway Telegram bot per environment. Never point a dev stack at a production token.
- When you find a new edge case, add it to the table above in the same PR.
- Tick the boxes here and update Tracking when a phase lands.

## Tracking

| Phase | Status | Notes |
| --- | --- | --- |
| 0A The seam | Done (branch `feat/staff-bot`) | `lib/delivery/`, Go runs without the patient bot, one service-key check, `TELEGRAM_BOT_API_URL`. 14 unit tests, 4 Go tests |
| 0B Fix the direct callers | Done (branch `feat/staff-bot`) | One commit per route. Checked against a scratch Postgres and the real Go server: quiet hours and Patient Actions now skip push, announcements don't, in-app rows unchanged |
| 1 Bot and linking | Done | Go: staff bot, outbox, rate limiter (27 Go tests incl. Postgres). Web: link API and profile card. End-to-end against a fake Telegram: 30/30. Real-Telegram checks are in [staff-bot-testing.md](staff-bot-testing.md) |
| 2 Real notifications | Done | Routing by mode, templates per detail level (privacy test for every kind), `/go` page with sign-in return. End-to-end: 27/27 |
| 2B Patient messages | Done | Care team or Triage; one notice per thread until opened/answered or an hour |
| 3 Admin dashboard, docs | Done, except CLAUDE.md (needs approval) | Admin section + API (20/20 end-to-end), reset email names the Telegram account, push monitor note, demo seed, three new docs pages; docs build passes |
| 4 Mobile app | Done | Telegram card in Settings and the waiting room, no push prompt without Apple push, patient_message taps, refresh on foreground. Types 0 errors, 16 jest tests |
| 5 Open in the app | Done (needs an app release) | `/go` offers Open in app / Continue in browser on phones; the app handles `firstline://go/<id>?server=…` and refuses other servers |
| 6 Calls | Done (web + server) | Telegram notice for callees the app can't ring, edited when the call ends; caller screen on the web says "Told on Telegram". End-to-end 18/18. Mobile caller screen updated too |
| 7 Polish | Done except translations | Delete-on-read, coalescing, mobile admin section. Translations blocked on app i18n |

**Next task:** testing (see [staff-bot-testing.md](staff-bot-testing.md)), then review and merge.
