# Staff bot: proposed CLAUDE.md updates (need your OK)

Edits to `CLAUDE.md` files need your approval, and the prompt timed out while you were away, so
these weren't applied. Approve them (or ask the agent to apply them) before merging. Delete this file
afterwards.

`apps/docs/CLAUDE.md` already has one small uncommitted change in the worktree: the "Numbers" rule no
longer names the staff bot as an unbuilt feature ("Don't document unbuilt features until they ship.").
Commit or revert it.

## Root `CLAUDE.md`, "Notifications System"

End-to-end flow, replace the "Out of app" lines with:

```
  → Out of app: lib/delivery deliverExternal() (each person's toggles + quiet hours,
                then routing by staff_bot_settings.mode)
      → Apple push: pushNotificationService → notifications-server (Go) → Gorush → APNs/FCM
      → Staff bot: notification_deliveries (outbox) → notifications-server outbox worker → Telegram
```

Database tables, add after `push_devices`:

| Table | Purpose |
|-------|---------|
| `staff_bot_settings` | Staff bot singleton (id=1): enabled, mode, detail level, quiet-hours behaviour, org name; bot status written by Go |
| `staff_bot_links` / `staff_bot_link_tokens` | A user's Telegram chat for the staff bot; one-time link tokens (hashed) |
| `notification_deliveries` | Staff bot outbox and 30-day delivery log. Text is cleared once sent |
| `patient_message_notices` | One out-of-app notice per patient thread per person until they open it |

and the line: "None of the staff bot tables are in PowerSync sync rules; clients use `/api/staff-bot/*`."

"Creating Notifications", add before "Push client":

- **Staff bot**: `apps/web/lib/delivery/staffBot.ts` renders notices from `@firstline/shared/staff-bot`
  templates (detail levels `minimal`/`standard`/`full`; below `full` no patient details, tested in
  `templates.test.ts`) and queues them with `lib/staff-bot/outbox.ts`. Buttons link to
  `/go/<deliveryId>`. Linking and admin logic: `apps/web/lib/staff-bot/`. Design:
  `docs/features/staff-bot-plan.md`.
- **Patient messages**: `apps/web/lib/notifications/patientMessageNotices.ts`, called from the
  save-message route, tells the care team (or Triage) out of app.

"Notifications Server" file list: `main.go` is now "HTTP server, health endpoints, patient Telegram
bot", plus:

- `staffbot.go` / `outbox.go` / `ratelimit.go`: staff bot linking replies, the outbox worker
  (priority, retries, per-chat gap, 429 handling)

## `apps/notifications-server/CLAUDE.md`

- Intro: "…and runs two optional Telegram bots: the patient bot and the staff bot."
- Architecture, add:

  ```
  Web lib/delivery → INSERT notification_deliveries (status pending)
    → outbox.go worker: claim due rows (priority, next_attempt_at), RateLimiter (ratelimit.go)
    → Telegram sendMessage → status sent/failed/dropped, text cleared
  ```

  The worker re-checks the account and link at send time, drops rows past `expires_at`, backs off on
  429 (`retry_after`) and marks links `blocked` on 403. Daily cleanup deletes rows older than 30 days.
  It also writes the bot's heartbeat and username to `staff_bot_settings`.
- Key files, add `staffbot.go` (`/start <token>`, typed 8-digit codes, 5 an hour per chat, `/stop`),
  `outbox.go` (`outbox_test.go` needs `TEST_DATABASE_URL`), `ratelimit.go` (25/s overall via
  `STAFF_BOT_MAX_PER_SECOND`, 1/s per chat, global pause after a 429).
- `/health` components: add `staff_bot`.
- Environment: `STAFF_BOT_TOKEN` (optional; must be a different bot from the patient bot),
  `STAFF_BOT_MAX_PER_SECOND` (optional, 1–30, default 25).
