# Demo: a real Telegram chat (plan)

Status: draft for Kyle, 15 Dec 2026. Nothing is built. Questions are on the board `demo-telegram`
(Open questions). Builds on [the demo plan](./demo-mode-plan.md) and
[its contract](./demo-mode-contract.md); it reverses four lines there (F1).

Telegram facts are marked with where they were read. All four pages were read on 15 Dec 2026, when
the Bot API page showed version 10.5 (22 Nov 2026):

- **[API]** <https://core.telegram.org/bots/api>
- **[FAQ]** <https://core.telegram.org/bots/faq>
- **[Features]** <https://core.telegram.org/bots/features>
- **[Webhooks]** <https://core.telegram.org/bots/webhooks>

## Goal

A demo visitor connects their own Telegram to the demo, writes to a demo bot as if they were a
patient, and sees the message arrive in a patient chat in real time. A reply typed in the demo
arrives in their Telegram. When the demo deletes what it held about them, the bot tells them so.

Kyle, 15 Dec 2026: "make a demo first line telegram bot, and then use it so that demo users can
actually see their messages from the bot show up in real time", and "when the 24-hour cron job
[...] deletes their account, they get a message on telegram saying their information was deleted".

## Why this is needed

- Patient chat is the centre of the product, and in the demo it is the one part that only
  pretends: `callTelegramBotApi()` in `apps/web/lib/telegram-send.ts` contacts nobody on a demo and
  answers a made-up success.
- The seeded patients can't answer. 11 of the 17 seeded patients have a made-up chat id
  (`apps/web/lib/demo/seed.ts`); the other 6 have no Telegram.
- A visitor can't see the thing an evaluator asks about first: "what does the patient see, and how
  fast does it reach the doctor?"
- The demo plan parked this on purpose (its D9, D11). Kyle now wants it, so the rule needs a
  careful exception, not a quiet one.

## Options looked at

The question was how to do this without breaking Kyle's own rule ("Don't want to enable
people to share content or talk with each other randomly", demo plan D11).

**Where the visitor's chat lives**

| | Option | Cost in this repo | Verdict |
| --- | --- | --- | --- |
| A | In the existing `telegram_threads` / `telegram_messages`, with filters | The product has no notion of one staff member owning a chat: 20 route files under `app/api/telegram-thread` are keyed by chat id, live updates use one channel for all staff, and the admin's sync bucket carries both tables and `patients` to every phone (F4, F5, F6). Each would need a per-visitor filter | Rejected: one missed filter shows a stranger's chat, or lets a visitor write to a stranger's Telegram |
| B | Same tables, per-visitor sync bucket from a claim in the sync token | A sync-rules change (every phone downloads everything again, `apps/mobile/src/services/powersync/CLAUDE.md`), a new column on synced tables, and it breaks the demo plan's rule "Nothing about the demo goes into PowerSync sync rules or the mobile schema." Whether a bucket can be keyed on a token claim: verify against the PowerSync docs | Rejected |
| C | **Two new tables read over the API, never synced.** The existing chat screen is fed from them | 2 tables, 4 route files, one small switch in 3 web hooks. The phone needs its own reader later (F6) | **Recommended** |

**Who "the visitor" is, when everyone is the same account**

| | Option | Cost | Verdict |
| --- | --- | --- | --- |
| D | A visitor id minted at `/api/demo/session` and carried in the session (web token and phone token) | Touches `lib/auth.ts` (two callbacks), `lib/dal.ts`, `lib/mobileSession.ts` and the contract's section 2. `fix-mobile-auth` (16 commits, not merged) rewrites how phone tokens are signed and read. The reviewer account signs in by password and would get no id. Every visitor gets an id, though few will link | Rejected |
| E | **A link key minted when the visitor starts a link.** Web: a cookie only these routes receive. Phone: kept in secure storage, sent in a header | No change to sign-in or to any token. Works for the reviewer account. Nothing is minted for visitors who never link. Needs an explicit disconnect on sign-out, with the idle limit as the backstop | **Recommended** |

**How the bot's messages reach the demo**

| | Option | Cost | Verdict |
| --- | --- | --- | --- |
| G | The Go notifications server as its own Coolify app (long polling) | It can't run unchanged (F7): it writes the sender's name and message text to its log, downloads media and stores it before asking the web app, and asks the web app to create a patient for every unknown chat. `docker-compose.notifications.yml` also starts three Gorush containers. Needs Go changes, a new compose file, demo branches in three product routes, and a second copy of the token. About 45 MB of memory per the docs page, not measured here | Possible, more parts (see "If Q2 goes the other way") |
| W | **Telegram calls the web app (a webhook).** The web app already sends to Telegram itself and already has one webhook route (`app/api/video-call/webhook`) | 1 public route. No Go change, no new container, the token lives in one place. Easy to test: a made-up update is one POST | **Recommended** (Q2) |

Short answer: yes, it can be done without breaking the rule, if a Telegram chat belongs to the
visitor who linked it and to nobody else (D2), and if everything else stays simulated as today.

## Outcome we want

- In the chart of a seeded patient with no Telegram, the Messages section shows **Try it with your
  own Telegram**: a QR code and an **Open Telegram** button.
- The visitor taps **Start** in Telegram, reads what will be kept, taps **Connect**.
- The chart turns into that patient's chat, for this visitor only. What they type in Telegram
  appears within a second or two. What they type in the demo arrives in their Telegram.
- Nobody else in the demo can see that chat or send to it. On another visitor's screen the same
  patient still shows the card.
- It ends when they disconnect, send `/stop`, go 30 minutes without a message, or at any reset.
  Every time, the server deletes first and then the bot says what was deleted and what was not.
- The demo server keeps the chat's id number and the text. No name, username, phone number or
  photo. Text only.
- Everything else in the demo is unchanged: seeded chats stay simulated, email, push and files stay
  off.
- With the setting unset (the default), nothing here exists: the routes answer 404 and the card is
  not shown.

## Non-goals

- No staff bot in the demo (Q13, default "not now").
- No photos, voice notes or files through the bot (demo plan D10 stays).
- No intake form link (`/url`), no patient created from a chat, no follow-up reminders.
- The visitor's chat is not in the patient dashboard's unread counts, the Messages page or the
  dashboard's chat window. It shows in the chart only.
- No per-visitor copy of anything else. Patients, notes and orders stay shared (demo plan D4).
- No typed link code. The demo links by QR code or button only (D8).
- No translation of the bot's own texts at first: English (Q9).
- Not a feature for organizations' servers. Their patient bot is untouched.

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | This feature reverses four lines of the demo plan. Line 53: "Nothing leaves the demo server: no email, no Telegram, no push, no calls." Line 63: "No per-visitor data. Visitors share one dataset between resets." D9: "Patient chat is simulated. In demo, sending a Telegram message stores it as sent and contacts nobody." Table row: "Patient Telegram chat \| Simulated send (D9) \| No real bot, no real patients". D11 (Kyle, Q3: "Don't want to enable people to share content or talk with each other randomly.") is kept, and is the reason for D2 | `docs/features/demo-mode-plan.md` | Kyle confirms the reversal first (Q1). Phase 2 rewrites the four lines, plus the two rows that lean on them ("A visitor types real patient data \| Banner; nightly reset; nothing leaves the server; ..." and "The notifications server (Go) ... has no demo check \| The demo doesn't run it (F3) ...") |
| F2 | Two more places state the old rule. Contract, section 4: "The server accepts these and reports success, and nothing leaves it", with the row "Message to a patient (Telegram) \| Stored and shown as sent". Agent guide: "Email, Telegram, push and file storage each refuse or stay silent on a demo inside their sender." | `docs/features/demo-mode-contract.md`, `CLAUDE.md` (Demo server) | Phase 2 adds the exception to both. `CLAUDE.md` edits need Kyle: they go into a changes file first |
| F3 | No public page or legal text says "nothing leaves the demo". `apps/docs/content` and `apps/site` don't mention the public demo at all, and `packages/shared/src/legal-content` has no demo wording. The banner text (`DEMO_NOTICE`) is "Demo. Made-up patients. Resets every night. Don't enter real data." | grep of the three folders; `packages/shared/src/demo/types.ts` | Nothing public to retract. The banner stays true and unchanged. The new wording goes where the visitor opts in (the card and the bot's first message) and on a new docs page |
| F4 | 27 route files touch Telegram: 20 under `app/api/telegram-thread`, 1 under `app/api/telegram`, 6 elsewhere (table below). They are keyed by chat id and built for staff who share every chat | `apps/web/app/api` | A real chat id must never be a key in these routes on a demo. New routes carry no chat id at all (D3) |
| F5 | Live updates on the web come from `GET /api/telegram-thread/realtime`, fed by a database trigger on `telegram_threads`. It is one channel for all staff, and its events carry the chat id. The trigger lives in a hand-run file (`db/migrations/add_telegram_realtime_trigger.sql`, script `db:realtime`); it is not in the generated migrations or the baseline | `app/api/telegram-thread/realtime/route.ts`, `apps/web/db` | Not reusable for a private chat. The new feature sends its own notification from code, carrying only a random link id (D13). The demo's database has the trigger (`telegram_threads_notify_trigger`, read on the server 15 Dec 2026) |
| F6 | The phone reads patient chats only from its synced database (`telegram_threads`, `telegram_messages`); "real time" there is sync. It has no API reader for messages and no event stream. Admins sync both tables whole (the `global` bucket) | `apps/mobile/src/components/patient-chart/messaging/hooks/`, `apps/powersync-server/config/sync-rules.yaml` | The phone needs a new API reader with polling, and an app release. Web first (Phase 2), phone in Phase 4 |
| F7 | What the Go bot does with a message from a chat it doesn't know: logs the sender's first name, username, id and the text (`logIncomingMessage`); if the text is 6 characters from the code alphabet, asks `link-patient`; then asks `new-thread` (which creates a patient and sends the intake link) and `save-message`. For a photo, video or voice note it downloads the file and writes it to object storage with its own storage client, before the web app is asked | `apps/notifications-server/main.go`, `handlers.go`, `storage.go` | It can't run on a public demo unchanged. With D5 it isn't deployed there, and stays exactly as it is |
| F8 | The Go server reads 21 settings. Two are required to start: `FIRSTLINE_SERVICE_KEY` and `API_BASE_URL`. `TELEGRAM_BOT_TOKEN` and `STAFF_BOT_TOKEN` are each optional. The follow-up reminder job (`cron.go`) is never started by any code | `config.go`, `pusher.go`, `voip.go`; grep for `NewFollowUpCron` | Only matters if Q2 goes the other way |
| F9 | The web app is already a Telegram sender: `callTelegramBotApi()` is the one place that calls the Bot API, and a test keeps it so (`lib/telegramBoundary.test.ts`). Three more files use the Telegram package, each with its own demo guard (the test's title says four; its list has three) | `apps/web/lib/telegram-send.ts`, `lib/telegramBoundary.test.ts` | Real sends on a demo go through the same function, behind a pass only the link code can make (D7). The three package users stay off |
| F10 | A reset empties 70 tables and keeps 3. It refuses to run when a table it doesn't empty points at one it does. A reset is skipped when nothing was written (`reason: "clean"`), and requests under `/api/demo/` never count as a write (`NEVER_A_WRITE`) | `lib/demo/resetPlan.ts`, `lib/demo/reset.ts` | The new tables go into `WIPE_TABLES`. Deleting links must not hang on "was something written": it runs on every reset call, skipped or not (D11) |
| F11 | The web app has no scheduler. The demo's reset is called by a Coolify task at 03:00 UTC, and the container's health check calls `/api/health` every 30 seconds | `docker-compose.web.yml`; account deletion plan, F14 | "30 minutes without a message" needs a timer. Use the health check's tick, as the account deletion plan does (Coordinating with) |
| F12 | The product's link is a 6-character code, valid 7 days, sent as `/start CODE` or typed. A code nobody issued is stored with the chat id as a pending attempt (`pending_link_attempts`) | `lib/telegram-db-helpers.ts`, `app/api/telegram-thread/link-patient/route.ts` | Wrong for the demo twice: it stores something for an unknown chat, and a short code is made for a clinic handing it to a patient it knows, not for a public bot. The demo uses a long one-time token in the link and stores nothing until the visitor confirms (D8) |
| F13 | On a demo today, the chart of a patient with no Telegram still shows the product's link card: `generate-telegram-link-code` is allowed, and the card builds a `t.me` link from `NEXT_PUBLIC_TELEGRAM_BOT_NAME` (web, set at build time) or from a fixed name (phone, `TelegramLinkCode.tsx`) | `components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx`, `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` | On a demo the card points at a bot that is not the demo's. Phase 2 replaces it there with the new card; the bot's name comes from the server, never from the build |
| F14 | The seeded patients' chat ids are plain numbers from 900000100 upward: a range real Telegram accounts can have | `lib/demo/seed.ts` | They must never become sendable. They don't: a real send needs a pass tied to a row in the new table (D7) |
| F15 | The demo's web app has a `TELEGRAM_BOT_TOKEN` setting with some value. Which bot it belongs to is unknown | Settings of the demo's web app, names only, 15 Dec 2026 | Never used for this. The demo bot gets its own setting name (D6); Q10 asks what to do with the old value |
| F16 | Telegram: a bot can delete its own messages and the user's messages in a private chat, each within 48 hours of sending; up to 100 per call | [API] `deleteMessage`, `deleteMessages` | Possible, since no link lives past the nightly reset. Whether to do it is Q5 (default: no) |
| F17 | Telegram: a start link is `https://t.me/<bot>?start=<value>`; the value may use A-Z, a-z, 0-9, `_` and `-`, up to 64 characters, and arrives as `/start <value>` | [Features], Deep Linking | Room for a 22-character one-time token |
| F18 | Telegram's limits: in one chat, no more than about one message a second; about 30 messages a second overall; beyond that, error 429 | [FAQ], "My bot is hitting limits" | Limits in D12, with headroom |
| F19 | Telegram: with a webhook set, reading updates by polling does not work. The webhook request can carry a secret header (1 to 256 characters). Ports 443, 80, 88 and 8443. Simultaneous connections 1 to 100, default 40 | [API] `getUpdates` notes, `setWebhook`; [FAQ] | One receiver per bot, by Telegram's own rule. The demo's address (port 443) qualifies |
| F20 | Telegram: in a private chat the bot is told when the user blocks or unblocks it (`my_chat_member`) | [API] `Update` | A block ends the link and deletes its data. No notice is possible |
| F21 | The sync service's publication is `FOR ALL TABLES` | `apps/powersync-server/setup-database.sh` | Changes to the new tables travel to the sync service, which has no rule for them. Verify in Phase 1 that a phone's stream carries nothing new |

### The Telegram routes today (F4)

"Demo today" is what a demo server does with the route now. Only the last row group changes.

| Route (under `app/api`) | Called by | Demo today |
| --- | --- | --- |
| `telegram-thread/new-thread` | Go bot | Blocked (policy and the route) |
| `telegram-thread/[id]/save-message` | Go bot | Runs; a message naming a file is refused |
| `telegram-thread/link-patient` | Go bot | Runs |
| `telegram-thread/[id]/get-intake-url` | Go bot | Runs |
| `telegram-thread/CRON/v1-chat-follow-up`, `telegram-thread/save-follow-up` | Go reminder job (never started, F8) | Runs |
| `telegram-thread/[id]/send-text` | Web, phone | Runs; the sender contacts nobody |
| `telegram-thread/[id]/send-photo`, `send-audio`, `upload-photo`, `upload-audio` | Web, phone | Blocked (policy) |
| `telegram-thread/[id]/get`, `get-unread-count` | Web | Runs on seeded chats |
| `telegram-thread/[id]/update-translations` | Web, phone | Runs on seeded chats |
| `telegram-thread/[id]/reset-unread-count`, `[id]/delete`, `send-confirmation` | No caller found in web or phone | Runs |
| `telegram-thread/realtime`, `get-follow-ups` | Web | Runs |
| `telegram-thread/list-media` | Web, phone | Runs |
| `telegram/unread-messages/batch` | Web dashboard | Runs; listed as a POST that only reads |
| `patient/[id]/generate-telegram-link-code` | Web, phone | Runs: issues a code no bot will ever see (F13) |
| `patient/[id]/telegram-intake`, `patient/validate-telegram-access`, `telegram-intake-form/[token]` | The patient's intake page | Runs; the thank-you message contacts nobody |
| `auth/2fa/telegram/start`, `status` | Password sign-in, second step through the staff bot | Runs. Staff-bot messages need the Go server, which the demo doesn't run |

None of these 27 files changes behaviour for seeded chats. The visitor's own chat uses 4 new route
files (Data model).

## Architecture decisions

**D1. The bot plays the patient's side.**
The visitor is "the patient"; the demo is the clinic. That is the half of the product a visitor
can't see today. The staff bot (notices to staff) stays out (Q13).

**D2. A Telegram chat belongs to the visitor who linked it.**
Only that visitor sees it and can send to it. The bot writes to a chat in three cases only: it is
linked right now; it has just ended (one notice); or it wrote to the bot first and gets one short
pointer back. Rejected: the visitor's chat in the shared patient list. Any other visitor could then
read it and type a reply that the bot delivers to a stranger's Telegram.

**D3. "The visitor" is whoever holds the link key.**
Starting a link mints a random key. The web keeps it in a cookie that only these routes receive
(not readable by scripts). The phone keeps it in secure storage and sends it in a header. The
server stores only its hash. Every visitor route needs a signed-in demo session and the key. No
route carries a chat id: the key picks the row. Rejected: an id in the session (option D above).

**D4. Two new tables, read over the API, never synced.**
Nothing is added to `telegram_threads`, `telegram_messages`, `patients`, the sync rules or the
phone's schema. Rejected: options A and B above.

**D5. Telegram calls the web app; the Go server is not deployed on the demo.**
One route, `POST /api/demo/telegram/webhook`, checked by Telegram's secret header. The web app
makes every decision and sends every message. The Go bot stays exactly as it is (F7). The first
sketch had the Go server as its own app on the demo; Q2 lets Kyle choose that instead.

**D6. Its own bot, its own setting, off by default.**
`DEMO_TELEGRAM_BOT_TOKEN` on the web app. The feature needs three things: `DEMO_MODE=true`, the
`demo_state` row, and this token. `TELEGRAM_BOT_TOKEN` is never read for a real send on a demo, so
an organization's bot can't be used by mistake. The bot's username is asked from Telegram at first
use (`getMe`) and cached, so there is no build-time name to get wrong (F13). The webhook's secret
is worked out from the token, so there is no second secret to keep.

**D7. Deny by default, inside the sender.**
`callTelegramBotApi()` keeps answering the made-up success on a demo unless the caller hands it a
pass. Only the link module can make a pass, and a pass names one chat: the sender refuses a
payload for any other. There are four kinds, matching D2: for a linked row; for a row just before
it is deleted (the one notice); for answering the chat an update just came from; and one for the
set-up calls that address no chat (`getMe`, the webhook). A test proves: no pass, no network call;
the demo token is used only with a pass.

**D8. Link by QR code or button, then a Connect tap in Telegram.**
- The card shows `https://t.me/<bot>?start=<token>`. The token is random, 22 characters, used once,
  good for 10 minutes; the server stores its hash.
- `/start <token>` stores nothing yet. The bot answers with what will be kept and two buttons.
  **Connect** carries the token back; only then is the chat id stored.
- Why the extra tap: a visitor could send their link to someone else. That person then reads, in
  the bot's own words, that a stranger's demo session will see what they write, before anything is
  kept (Q3).
- Rejected: the product's 6-character code (F12).

**D9. Keep the least.**
Stored: the chat id, each message's text, direction, time and Telegram's message number (to drop
repeats). Not stored and not logged: name, username, language, phone number, profile photo. The
new code never writes a chat id or message text to the log; a test runs the handlers and checks
the log output. In the demo the chat is titled with the seeded patient's name.

**D10. Text only.**
A photo, voice note, sticker, file, location or contact sent to the bot is not downloaded and not
kept; the bot says so (at most once a minute). In the demo, a photo or voice note the visitor
tries stays on their device, as today, and is not sent to Telegram.

**D11. Delete first, then tell, once.**
Ending a link: read the chat id into memory, delete the link and its messages in one transaction,
and after the commit send one notice. A failed notice changes nothing and is not kept for later:
there is no queue, because a queue would keep the chat id after "deleted". One retry, only when
Telegram asks to wait 5 seconds or less. Every reset call ends every link first, also when the
data reset itself is skipped as "clean" (F10).

**D12. Limits (proposed numbers; all in one file).**

| Limit | Value | Why |
| --- | --- | --- |
| Links alive at once (waiting or connected) | 20 (Q6) | Small server; bounds the nightly notices |
| Starting a link | 5 per 10 minutes per address | Stops scripted starts |
| Time to connect after starting | 10 minutes | Short life for the token |
| Ends by itself | 30 minutes after the last message either way (Q4) | Matches the demo's own "30 quiet minutes" |
| Message length, both ways | 1000 characters (Telegram allows 4096, [API] `sendMessage`) | Plenty for a demo |
| From Telegram, per link | 20 messages per 5 minutes; more are dropped with one "slow down" reply a minute | Hammering |
| To Telegram, per link | 1 per 1.5 seconds and 20 per 5 minutes | Under one a second per chat (F18) |
| To Telegram, all links | 10 a second | Under about 30 a second (F18) |
| Messages kept per link | The newest 200 | Bounded storage |
| Pointer reply to a chat that isn't linked | 1 per chat per 10 minutes, 60 a minute overall, then silence | `/start` hammering |
| Webhook connections | 5 (default is 40, F19) | Bounds load |

The send limits sit in the web process's memory. The demo runs one web container; with more, each
would count on its own. A send over the limit is refused with a short message, never held open.

**D13. Real time: a notification with a random id, nothing else.**
After storing a message the code calls `pg_notify` on a new channel with the link's id.
`GET /api/demo/telegram/events` (an event stream on the existing `pgNotificationHub`) passes
"changed" to the one caller whose key matches; the page then reloads the messages. If the stream
fails, the page asks every 3 seconds while it is visible. No database trigger (F5).

**D14. The chat shows in the chart where the visitor started it.**
The link remembers the patient it was started from. For that visitor, that patient's Messages
section shows the chat; for everyone else it still shows the card. The existing chat screen is
reused: its three hooks ask one small function for their addresses, which answers the demo's
routes for the visitor's own chat. Patients who have a seeded chat keep the simulated one.

**D15. The phone comes later, over the API.**
Same routes, the key in secure storage, a poll every 3 seconds while the chat is open. Needs an app
release, so it follows the web (Phase 4).

## Data model

Two new tables, web only.

| Table | Columns | Notes |
| --- | --- | --- |
| `demo_telegram_links` | `id`; `key_hash` (unique); `patient_id` (plain id, no foreign key); `state` (`waiting`, `linked`); `start_token_hash`, `start_expires_at`; `chat_id` (empty until Connect; unique when set); `created_at`, `linked_at`, `last_message_at` | One row per visitor who started a link. "Ended" is not a state: the row is gone |
| `demo_telegram_messages` | `id`; `link_id` (foreign key, deleted with the link); `direction` (`in`, `out`); `text`; `telegram_message_id`; `created_at` | Unique on (`link_id`, `direction`, `telegram_message_id`), so a repeated delivery is stored once |

`patient_id` has no foreign key on purpose: deleting that patient must end the link with a notice,
not remove the row silently (Edge cases).

Checklist for the new tables:

- [ ] Drizzle schema in `apps/web/db/schema/`, migration by `pnpm db:generate`, listed in
      `_journal.json`. No migration number here: `fix-mobile-auth` and `openemr` hold the next ones
- [ ] Baseline: `pnpm db:baseline`, `pnpm db:baseline:check`
- [ ] `WIPE_TABLES` in `lib/demo/resetPlan.ts` (`resetPlan.test.ts` fails otherwise)
- [ ] Not in the sync rules, not in the phone's schema
- [ ] Not in the backup lists (`packages/shared/src/admin/types.ts`); a test fails if either name
      appears there, as for `demo_state`
- [ ] No reference to a user: say so in the account deletion plan's table list when the two meet
- [ ] "Clear Test Data" doesn't touch them

New routes, all under `apps/web/app/api/demo/telegram/`, all 404 unless the server is a demo and
the token is set:

| Route file | Methods | Who | What |
| --- | --- | --- | --- |
| `link/route.ts` | `POST` start, `GET` state, `DELETE` disconnect | Signed-in demo session; `GET` and `DELETE` also need the key | Start answers the `t.me` address and when it expires, and sets the key |
| `messages/route.ts` | `GET` list, `POST` send | Session and key | Same message shape the chat screen reads today |
| `events/route.ts` | `GET` | Session and key | Event stream: "changed", "ended" |
| `webhook/route.ts` | `POST` | Telegram's secret header | Always answers 200 at once; never logs the body |

One optional field on the public profile tells clients the feature is on: `demo.ownTelegram`
(`true` or absent). Older phones ignore it. Types go in `packages/shared/src/demo/`.

New setting: `DEMO_TELEGRAM_BOT_TOKEN` (web app; secret; optional). Three places, as for any server
setting: `packages/shared/src/server-config/registry.ts`, a literal read in `lib/demo/config.ts`,
and the web service's list in the starter `docker-compose.yaml`.

## Flows

**Connect**

```
Chart, patient with no Telegram, Messages section
  → card "Try it with your own Telegram"            POST link → key set, state waiting
  → QR code / Open Telegram                          t.me/<bot>?start=<token>
Telegram: Start                                      webhook: /start <token> → nothing stored
  ← bot: what will be kept + [Connect] [Cancel]
Telegram: Connect                                    webhook: token matches a waiting link
                                                     → chat id stored, state linked, notify
  ← bot: "Connected. ..."
Chart: the card becomes the chat                     events: "changed"
```

**A message from Telegram**

```
webhook → secret ok → private chat, text → chat id has a linked row → within limits
  → insert message, last_message_at = now, notify(link id) → 200
events → "changed" → page loads messages → bubble appears as the patient's
```

**A message from the demo**

```
POST messages {text} → session + key → linked → within limits
  → pass for this chat → callTelegramBotApi("sendMessage", link previews off)
  → Telegram says ok → insert message, last_message_at = now → 200
  → Telegram says "blocked" → end the link without a notice → 409 with a plain message
```

**Ending (every case in the table below)**

```
1 read chat id (and make the pass) → 2 one transaction: delete link + messages → commit
3 send the notice once → 4 log a count, no ids
```

| What ends a link | Noticed how | Deleted | The bot says |
| --- | --- | --- | --- |
| **Disconnect** in the demo | `DELETE link` | That link and its messages | Ended, reason "you disconnected in the demo" |
| `/stop` in Telegram | Webhook | Same | Ended, reason "you sent /stop" |
| Signing out, **Leave the demo** | The client calls disconnect first. If that call is lost: the 30-minute rule | Same | As Disconnect, or as the 30-minute rule |
| Closing the tab or the app | Nothing at once: the 30-minute rule | Same | Ended, reason "30 minutes without messages" |
| 30 minutes without a message | The timer (F11), and a check on every request that touches the link | Same | Same |
| Not connected within 10 minutes | Same timer | The waiting row (it holds no chat id) | Nothing: no chat was ever stored |
| Nightly call, 03:00 UTC | `POST /api/demo/reset`, before anything else, also when the data reset is skipped | Every link and message | Ended, reason "the demo's nightly reset" |
| A reset when someone enters after 30 quiet minutes, or after a deploy that changed the seed | Inside that reset | Every link and message | Ended, reason "the demo's data was reset" |
| The visitor blocks the bot | `my_chat_member` (F20), or a send answers "blocked" | That link and its messages | Nothing: it can't |
| The same Telegram account connects from another session | Connect | The older link and its messages | Said inside the new "Connected" message |
| The same visitor starts a new link | `POST link` | Their older link and its messages | Ended, reason "a new connection was started" |
| The patient the chat sits in is deleted | Checked when the link is next touched | That link and its messages | Ended, reason "the demo's data was reset" |
| The token setting is removed while links exist | Next request finds the feature off | Every link and message, at the next timer tick | Nothing: there is no token to send with. So end them first (Phase 2, Turning it off) |

**What the bot says.** Proposed texts, English, in one file (`lib/demo/telegram/texts.ts`). Q8.

| When | Text |
| --- | --- |
| `/start <token>` | "This is the Firstline demo bot. A demo session asked to connect to this Telegram chat. If you connect, the demo server keeps this chat's id number and the text you send here, and shows it in that one session. It keeps no name, username, phone number or photo. Text only. It is deleted when you send /stop, when you disconnect in the demo, after 30 minutes without messages, or at a reset, and you get a message here. Only connect if you opened the demo yourself." Buttons: **Connect**, **Cancel** |
| Connect | "Connected. Write here and it appears in the demo as a message from a made-up patient. Replies from the demo arrive here. Don't send real medical or personal information. Send /stop to end it." |
| Cancel | "Not connected. Nothing was kept." |
| Ended | "This demo connection has ended: {reason}. Deleted from the demo server: this chat's id number and every message of this conversation. It kept nothing else. Not in our hands: the messages still show in this Telegram chat. To remove them, delete the chat in Telegram." |
| A chat that isn't linked writes | "This is the Firstline demo bot. To try it, open {demo address}, enter the demo, and choose Try it with your own Telegram in a patient's chart. Nothing you send here is kept." |
| A link that is used or too old | "That link has expired or was already used. Get a new one in the demo." |
| `/stop` with no link | "Nothing to stop: the demo server holds nothing about this chat." |
| A photo, voice note, file | "Text only in the demo. This was not downloaded or kept." |
| Too many, or too long | "Too many messages at once. Wait a minute." / "Too long for the demo (1000 characters). Not kept." |

The Ended text has to stay true. Phase 2 therefore checks, on the server, that nothing else keeps a
copy: no scheduled database dumps of the demo's database, and no statement logging in Postgres.
If either is on, it is switched off for the demo or the sentence changes. Read on the server on
15 Dec 2026: Coolify has no scheduled database backup, and Postgres has `log_statement = none`
with the logging collector off. Check again at deploy; one hand-made dump from before the demo
went live sits on the server and holds no visitor data.

## Admin and user experience

**Web (Phase 2)**

| State | Where | What the visitor sees |
| --- | --- | --- |
| Feature off, or the patient has a seeded chat | Chart, Messages | Exactly today's screen |
| Not linked | Chart of a patient with no Telegram, Messages. Replaces the product's link card on a demo (F13) | Title "Try it with your own Telegram". "Optional. Connect your own Telegram and write to the demo bot as this patient would. The demo keeps your Telegram chat's id number and the text you send, shows them only to you, and deletes them when you disconnect, after 30 minutes without messages, or at a reset. No name or phone number is kept. Text only." Button **Show the link** |
| Waiting | Same card | QR code, **Open Telegram**, "Waiting for you to tap Connect in Telegram", a 10-minute countdown, **Cancel** |
| Linked | Same place | The usual chat screen with the patient's name, a line "Connected to your Telegram. Only you see this chat.", and **Disconnect**. The photo and voice buttons work as elsewhere in the demo: kept on the device, not sent |
| Ended | Same place | "This connection has ended. The demo server deleted the chat's id number and the messages. The bot sent the details to your Telegram." and the card again |
| Full (Q6) | Same card | "The demo's Telegram is busy. Try again in a few minutes." |

Also: a small **Try Telegram** link in the demo banner (`components/demo/DemoBanner.tsx`), shown
only when the feature is on, opening the chart of one seeded patient without Telegram.

**Phone (Phase 4):** the same card and states in `TelegramMessagingContainer.tsx`, with **Open
Telegram** as the main button (the QR code is for a second device). **Leave the demo** and
sign-out call disconnect first.

**What it deliberately can't do**

- Show the visitor's chat to anyone else, in any list, count or search.
- Send a file, a photo or a voice note to Telegram.
- Write first to anyone, or to a chat id typed in by hand.
- Keep going past a reset.
- Start the intake form or create a patient.

**Admin dashboard:** nothing new. "Telegram bot and staff bot settings" stay blocked in the demo.

**The product bot's other features, on the demo**

| Feature | On the demo |
| --- | --- |
| The patient's chat, text both ways | Real, for the visitor's own chat only: this plan |
| Staff replies to seeded patients, prescription and call links sent by Telegram | Simulated, as today |
| Intake link (`/url`, and the link a new chat gets by itself) | Off. The bot answers with the pointer text |
| A patient created for a chat the server doesn't know | Off. Nothing is stored for such a chat |
| Photos, videos and voice notes saved to storage | Off. Never downloaded (D10) |
| Linking by 6-character code | Off. The card is replaced on a demo (F13) |
| Follow-up reminders | Off (no code starts them today, F8) |
| Staff bot, push, call ringing | Off, as today: the Go server and its push relays are not deployed |

## Edge cases

**Identity and linking**

| Case | Handling | Phase |
| --- | --- | --- |
| A visitor sends their link to someone else | That person sees the bot's explanation and must tap **Connect**; nothing is kept before. They can `/stop` or block at any time. What remains: two people who both agreed can exchange text through the bot until the link ends (Q3) | 1 |
| Someone guesses a token | 22 random characters, 10 minutes, one use. Not practical | 1 |
| Someone sends the bot a 6-character code from a seeded patient's card | Treated like any chat that isn't linked: the pointer text. The product's link routes are never called | 1 |
| Two devices, one Telegram account | One link per Telegram chat. The newer wins; the older is deleted and the bot says so | 1 |
| One device links twice | One link per key. Starting again ends the old one first | 1 |
| The visitor clears cookies or reinstalls | The key is gone, so the demo can't show or end the chat. `/stop` or the 30-minute rule ends it | 1 |
| Two tabs in one browser | Same cookie, same chat, both update | 2 |
| The reviewer account | Works like any visitor (the key doesn't depend on how they signed in). Never required | 2 |
| A Telegram account whose id equals a seeded patient's made-up chat id (F14) | No effect: seeded chats are in other tables and are never sendable | 0 |
| The bot is added to a group | Group joining is switched off in BotFather; anything not from a private chat is ignored | 2 |

**Delivery and limits**

| Case | Handling | Phase |
| --- | --- | --- |
| Telegram delivers an update twice | The message number makes the second insert a no-op | 1 |
| The web app is down or redeploying | Telegram repeats the request for a while ([API] `setWebhook`). Links live in the database and survive a restart; the in-memory limits start again | 1 |
| Someone hammers `/start` or sends junk | Pointer reply at most once per chat per 10 minutes, then silence. The route always answers 200 at once | 1 |
| Someone posts made-up updates to the webhook | No valid secret header: 404, nothing read | 1 |
| Telegram answers 429 | All demo sends pause for the time it names; the visitor sees "Telegram is busy, try again in N seconds" | 1 |
| A visitor makes the bot say rude things | Only to their own Telegram chat, which they could type themselves. Low risk. Link previews are off | 1 |
| A link in a message | Stored and shown as plain text, to its own visitor only | 1 |
| The 21st visitor | "Busy" on the card; nothing stored | 1 |
| The notice can't be sent (blocked, network) | Dropped. The delete already happened. The log gets a count, no ids | 1 |
| The server stops between the delete and the notice | No notice. If the visitor writes again they get "holds nothing about this chat" | 1 |

**Privacy and data leaving the server**

| Case | Handling | Phase |
| --- | --- | --- |
| The update carries the sender's name, username and language | Read past, never stored, never logged (D9) | 1 |
| A visitor sends real medical information | The Connect text and the card both say not to. It is gone within 30 quiet minutes and at the latest at 03:00 UTC | 1 |
| Media sent to the bot | Never downloaded (the file call is never made), never kept; the bot says so | 1 |
| Copies outside the two tables | No backups (blocked on a demo, and the tables are not in the lists). Database dumps and statement logs: checked at deploy. The sync service: verified to carry nothing (F21) | 1, 2 |
| Telegram's own copy | Stays in the visitor's Telegram and on Telegram's servers. Said in the Ended text. Removing it from the chat is Q5 | 2 |
| The demo token leaks | Whoever has it can read new messages and write as the bot. Kyle makes a new token in BotFather (`/token`, [Features]) and puts it in Coolify. The nightly call compares the webhook's address with ours and logs a warning when it differs | 2 |

**Reset and operations**

| Case | Handling | Phase |
| --- | --- | --- |
| A reset is skipped as "clean" while links exist | Links are ended anyway, before the skip (D11) | 0 |
| A reset fails halfway | The data transaction rolls back and no notice is sent: nothing was deleted, nothing is claimed | 0 |
| A reset runs while a visitor is typing | Their link ends with a notice; the page shows Ended | 2 |
| `DEMO_TELEGRAM_BOT_TOKEN` set on a real server | Nothing: without `DEMO_MODE` and the marker no code path reads it. The Server setup check notes it, as it does for `DEMO_MODE` | 0 |
| The same token is also given to a notifications server | That server's polling stops working while the webhook is set (F19). One bot, one server, as the docs already say | 2 |
| The web app later runs as more than one container | Send limits count per container (D12). Move them into the database before scaling | later |
| The demo address changes | The webhook address is rebuilt from the server's own address at the next nightly call | 2 |
| A visitor's open chat keeps the demo "active" | The event stream counts as activity only when it opens; the 3-second fallback stops while the tab is hidden | 2 |

**Clients and App Review**

| Case | Handling | Phase |
| --- | --- | --- |
| A reviewer has no Telegram | The card says "Optional". The simulated chats stay. Review notes say Telegram is not needed | 2, 4 |
| Telegram is not installed | The button opens `t.me` in the browser, which offers the app. The QR code works from another device | 2 |
| An older phone build on the demo | It doesn't know `demo.ownTelegram`: it shows today's link card and never calls the new routes | 4 |
| The phone is offline | The card says it needs a connection. Nothing is queued | 4 |
| App Store privacy answers | Recheck them when the phone side ships: the chat id is collected through Telegram, on a visitor's own choice | 4 |

## Phases

One phase per branch. Web commands seen in `apps/web/package.json`: `pnpm check-types`,
`pnpm test`, `pnpm db:generate`, `pnpm db:baseline`, `pnpm db:baseline:check`. Phone:
`pnpm check-types`, `pnpm test` in `apps/mobile`. Docs: `node apps/docs/scripts/code-refs.mjs`,
`pnpm build` in `apps/docs`.

**Testing without Telegram (all phases).** A small local program stands in for the Bot API: it
answers `getMe`, `setWebhook`, `getWebhookInfo`, `sendMessage`, `answerCallbackQuery` and records
what it was sent. `TELEGRAM_BOT_API_URL` points the sender at it. Updates are made-up JSON posted
to the webhook route with the secret header. Two existing senders ignore `TELEGRAM_BOT_API_URL`
(the send-photo route, by its own option, and the three files that use the Telegram package); the
new code uses neither, and on a demo both stop before any network call. Scratch database, never
the shared dev one.

### Phase 0: groundwork, no behaviour change

- [ ] `DEMO_TELEGRAM_BOT_TOKEN`: registry, `lib/demo/config.ts` (`demoTelegramOn()`), starter
      `docker-compose.yaml`; a note in `lib/demo/switchCheck.ts` when it is set on a server that
      is not a demo
- [ ] The two tables, migration, baseline, `WIPE_TABLES`, the backup-list test (Data model
      checklist)
- [ ] `lib/telegram-send.ts`: the pass (D7). Without a pass a demo answers exactly as today. Extend
      `lib/telegramBoundary.test.ts`: no pass, no fetch; the demo token only with a pass; still one
      `fetch` in the file. Correct the test title that says four files (F9)
- [ ] `lib/demo/telegram/`: pure rules with unit tests: token and key minting and hashing, the
      state rules, the limits (D12), the texts, and a reader that takes only chat id, chat type,
      text, date and message number from an update
- [ ] `lib/demo/telegram/end.ts`: end links (read, delete, notify once), tested with a fake
      sender: a failed notice changes nothing; a failed delete sends nothing
- [ ] `lib/demo/reset.ts`: end every link before a reset and before a "clean" skip. With no rows
      this does nothing
- [ ] `packages/shared/src/demo/`: the types and `demo.ownTelegram`; draft section 9 of the
      contract

**Done when:** `pnpm test` and `pnpm check-types` pass in `apps/web` with the same pre-existing
failures as before; a local demo without the token answers the same as before for `send-text`,
`/api/org/profile` and `/api/demo/reset`; `pnpm db:baseline:check` passes.

### Phase 1: the server side, dark

- [ ] The four route files (Data model), 404 without the token
- [ ] `lib/demo/telegram/inbound.ts`: the webhook's decisions (Flows), including Connect, Cancel,
      `/stop`, media, a block, repeats
- [ ] `lib/demo/telegram/botSetup.ts`: `getMe` (username; refuse to start if the bot may join
      groups), set the webhook with the secret, 5 connections, and only the three update kinds
      needed (messages, button taps, blocks). Run by the nightly call and at first use
- [ ] The timer: a once-a-minute check from `app/api/health/route.ts` on a demo only, plus the
      check on every request that touches a link. Share the hook with the account deletion plan
      if it has landed
- [ ] `pg_notify` and the event stream (D13)
- [ ] The log test (D9), and a test that each visitor route answers 404 with another visitor's key
- [ ] End-to-end script against the stand-in: connect, both directions, each ending in the table,
      the limits, two visitors who never see each other's rows
- [ ] Read a phone's sync stream with the demo's sync token before and after a link: no new
      operations (F21)

**Done when:** on a local demo with the stand-in, the script passes; with two link keys, every
route answers only for its own key; after each ending the two tables hold no row for that link and
the stand-in received exactly one notice. The live demo is untouched: the token is not set there.

### Phase 2: the web screen, the docs, and switching it on

- [ ] `components/demo/DemoTelegramCard.tsx` and `useDemoTelegramLink.ts` (states in Admin and
      user experience); QR with the `qrcode` package already in the app
- [ ] `components/patient-chart/PatientViewModel.tsx`: on a demo with the feature on, the Messages
      section shows the card or the visitor's chat instead of `TelegramLinkCodeCard`
- [ ] One function for the chat screen's addresses, used by `useMessageLoading.ts`,
      `useMessageHandling.ts` and `useRealtimeMessages.ts`; translations and unread counts are
      skipped for the visitor's own chat
- [ ] Sign-out calls disconnect first; the banner link
- [ ] Browser pass, light and dark, every state, two browsers side by side
- [ ] Rewrite the reversed lines (F1, F2): `demo-mode-plan.md`, `demo-mode-contract.md` (section 4
      and a new section 9), and `docs/features/demo-telegram-claude-md-changes.md` with the exact
      edits for `CLAUDE.md` (Kyle pastes them)
- [ ] Public docs, only now: a short page on what the public demo's Telegram bot keeps and deletes
      (`apps/docs/content/docs/about/`, added to that folder's `meta.json`), and a line in
      `publishing/store-review.mdx` that Telegram is optional for reviewers
- [ ] `docs/features/demo-telegram-testing.md`: what was checked automatically, then the list for
      a person with Telegram (below)
- [ ] Deploy (after Q11): Kyle's steps, then the checks

**Kyle's steps (about ten minutes, in Telegram and Coolify):**

1. In Telegram, open @BotFather and send `/newbot`. Name: "Firstline Demo". Username: any free one
   ending in `bot`.
2. `/setjoingroups`, pick the bot, **Disable**.
3. `/setdescription`: "The bot of the Firstline demo. Connect only from the demo. Text only.
   What you send is deleted when you disconnect or at the next reset."
4. `/setabouttext`: "Firstline demo bot. Not for real medical questions."
5. `/setcommands`: `stop - End the connection and delete my data from the demo`.
6. Copy the token from BotFather straight into Coolify: web app, a new variable
   `DEMO_TELEGRAM_BOT_TOKEN`. Not into chat, not into the repository, not into a note.
7. Say go for the redeploy of the web app (Q11).

**Checks after the deploy** (settings by name, never shown): `/api/health` answers 200;
`/api/org/profile` has `"ownTelegram":true` inside `demo`; the nightly task run by hand still
answers `200`; no scheduled dumps of the demo's database and no statement logging in its Postgres.

**Turning it off:** run the nightly call by hand (it ends every link and tells them), then remove
the variable and redeploy.

**Only a person with a real Telegram account can check:** the QR code and the button open the bot
with Start; the Connect and Cancel buttons; a message each way and how long it takes; a photo sent
to the bot; `/stop`; blocking the bot; waiting out the 30 minutes; the notice after the nightly
call; the wording as it looks in Telegram; that the bot can't be added to a group.

**Done when:** in two private browser windows on the live demo, each with its own Telegram
account, each visitor sees only their own chat; a message appears in the chart within about two
seconds of sending it in Telegram; after **Disconnect** the bot's notice arrives and both tables
hold no row for that visitor.

### Phase 3: remove the messages from Telegram too (only if Q5 says yes)

- [ ] Keep the bot's own message numbers as well; on ending, call `deleteMessages` (up to 100 per
      call, F16) before the notice; change the Ended text to say what was removed

**Done when:** after **Disconnect** the chat in Telegram shows only the bot's last notice.

### Phase 4: phone (needs an app release)

- [ ] `TelegramMessagingContainer.tsx`: the card and the states, driven by `demo.ownTelegram`
- [ ] The key in secure storage; a reader hook beside `useTelegramMessageLoading.ts` that polls
      the API every 3 seconds while the chat is open; sending through the new route
- [ ] `services/DemoService.ts` (`leaveDemo`) and sign-out call disconnect first
- [ ] `pnpm check-types` and `pnpm test` in `apps/mobile`; simulator and a real iPhone; update the
      review-notes template

**Done when:** on a real iPhone, **Open Telegram** leads to a connected chat in the chart, a
message from Telegram shows within about five seconds, and **Leave the demo** brings the bot's
notice.

### Later

- The staff bot in the demo (Q13).
- The bot's texts in more languages (Q9).
- The visitor's chat in the Messages page and the unread counts.
- Canned replies in the seeded chats (demo plan, Phase 4) are separate and still wanted.

### If Q2 goes the other way (the Go server receives)

Added to Phase 0 and 1, replacing the webhook route:

- Go: a setting that turns off the sender's name, username and text in the log; a text-only mode
  that never downloads a file; no `new-thread` call and no `/url` in that mode; start tokens longer
  than 6 characters; button taps. `go vet ./... && go test ./...`, built with Go 1.23.
- A compose file for the bot alone (no Gorush, no database address, no storage settings, no staff
  bot token), deployed as its own Coolify app. Settings by name: `TELEGRAM_BOT_TOKEN` (the demo
  bot), `FIRSTLINE_SERVICE_KEY`, `API_BASE_URL`, `PUBLIC_URL`, `NODE_ENV`.
- The web side keeps every decision: one service-key route the bot hands each update to.
- Measure memory after deploying. One reader per token: never run a second copy.

## Open questions

Board: `demo-telegram`. Every question has a default, so work is not blocked.

| # | Question | Recommended default |
| --- | --- | --- |
| Q1 | This reverses "Nothing leaves the demo server" for one case: a visitor who connects their own Telegram. Go ahead? | Yes, with the rule that a chat belongs to the visitor who linked it (D2) |
| Q2 | Which program receives the bot's messages on the demo? | The web app, called by Telegram (D5). No new service |
| Q3 | Ask for a **Connect** tap in Telegram before anything is kept? | Yes |
| Q4 | When does a connection end by itself? | 30 minutes after the last message |
| Q5 | When it ends, also remove the messages from the visitor's Telegram chat? | No. Tell them how to delete the chat themselves |
| Q6 | How many people can be connected at once? | 20 |
| Q7 | Where does **Try it with your own Telegram** sit? | In the Messages section of any patient without Telegram, plus a link in the banner |
| Q8 | The bot's texts, above all the "deleted" message | As proposed in Flows |
| Q9 | Languages of the bot's texts | English only at first |
| Q10 | The demo's web app already has a `TELEGRAM_BOT_TOKEN` value for some bot. What to do with it? | Leave it until you say. Nothing on a demo sends with it |
| Q11 | Switching it on needs a redeploy of the demo's web app (seconds of downtime) | Ask me right before |
| Q12 | Phone: now, or after the web? | After the web, in the next app release |
| Q13 | The staff bot in the demo as well? | Not now |

## Rules for agents working on this

- pnpm only. Conventional Commits, body lines at most 100 characters. One phase per branch. Rebase
  on `main` before each phase.
- Every demo check goes through `isDemo()`; the feature check through `demoTelegramOn()`. No
  hostname checks.
- A real chat id never enters `patients`, `telegram_threads`, `telegram_messages`, a route address,
  a query string, a log line or an error message.
- Real sends go through `callTelegramBotApi()` with a pass. Nothing else names the Bot API. Never
  read `TELEGRAM_BOT_TOKEN` for this feature.
- Nothing about this goes into the sync rules or the phone's schema.
- Delete first, then tell. Never store a notice to send later.
- The bot's texts live in one file. A text that states what was deleted changes only together with
  the code that does the deleting.
- Migrations are generated; don't hard-code a number.
- No token, no real chat id and no real username in the repository, in tests or in screenshots.
  Use short, obviously made-up values.
- Public docs only in Phase 2. After moving or renaming a file the docs quote, run
  `node apps/docs/scripts/code-refs.mjs`.
- `CLAUDE.md` edits go into `docs/features/demo-telegram-claude-md-changes.md` for Kyle.
- Add new edge cases to the tables above in the same PR.

## Coordinating with

- **Demo plan** (`demo-mode-plan.md`): its lines in F1 are rewritten in Phase 2, not before. Its
  rule about sync rules and the phone's schema stays. Its Phase 4 "canned patient replies" is
  separate. Its Q15 (send-photo and `TELEGRAM_BOT_API_URL`) is not touched.
- **Account deletion** (`origin/docs/account-deletion-plan`): same order of work (read the chat
  into memory, erase, then tell). It plans a timer on the health check; whichever lands first adds
  the hook and the other reuses it. Its list of tables gains the two new ones ("no reference to a
  user").
- **Sign-in hardening** (`fix-mobile-auth`, not merged): this plan changes no token and no sign-in
  code (D3), so there is nothing to rebase. Its "end other sessions" actions stay blocked on the
  demo as that plan already says.
- **`fix-proxy-static-files`** (not merged): its matcher covers every `/api` address except upload
  routes. The new routes take JSON, so they need no entry; run its `proxy.uploads.test.ts` after
  the merge.
- **Staff bot** (on `main`): untouched. Its limiter (`apps/notifications-server/ratelimit.go`)
  uses the same Telegram numbers as D12.
- **Organization sign-in / app invite links**: no overlap.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Not started |
| 1 Server side, dark | Not started |
| 2 Web, docs, switch on | Not started; needs Kyle's bot and Q11 |
| 3 Remove from Telegram too | Only if Q5 says yes |
| 4 Phone | Not started; needs an app release |

Next task: Kyle answers Q1 to Q6 on the board. Then Phase 0.
