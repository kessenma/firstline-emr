# Demo: the patient's side, with a real Telegram bot (plan)

Status: second draft, 15 Dec 2026, rewritten after Kyle's answers (Decisions from Kyle). Nothing is
built. Three new questions are on the board `demo-telegram`, round 2 (Open questions). Builds on
[the demo plan](./demo-mode-plan.md) and [its contract](./demo-mode-contract.md); it reverses four
lines there (F1). The bot's texts in eight languages are in
[demo-telegram-bot-texts.md](./demo-telegram-bot-texts.md).

Telegram facts are marked with where they were read. All four pages were read on 15 Dec 2026, when
the Bot API page showed version 10.5 (22 Nov 2026):

- **[API]** <https://core.telegram.org/bots/api>
- **[FAQ]** <https://core.telegram.org/bots/faq>
- **[Features]** <https://core.telegram.org/bots/features>
- **[Webhooks]** <https://core.telegram.org/bots/webhooks>

## Goal

Two things a demo visitor can do, both starting from a card on the patient dashboard:

- **A. Try the patient form.** Open the form a new patient fills in, fill it by hand or with one
  click of sample data, send it, and watch the patient arrive on the dashboard for triage. No
  Telegram needed.
- **B. Be the patient on Telegram.** Only after an explicit opt-in: write to a demo bot from their
  own Telegram, get the form link from the bot as a real patient does, and chat with the demo in
  real time. When it ends, the bot removes their Telegram id first and lets them choose: archive
  or delete.

Kyle, 15 Dec 2026: "make a demo first line telegram bot, and then use it so that demo users can
actually see their messages from the bot show up in real time", and "when the 24-hour cron job
[...] deletes their account, they get a message on telegram saying their information was deleted".

## Why this is needed

- Patient contact is the centre of the product, and in the demo it only pretends:
  `callTelegramBotApi()` in `apps/web/lib/telegram-send.ts` contacts nobody on a demo and answers
  a made-up success.
- A visitor never sees how a patient arrives. The form exists in the demo, but only for one seeded
  patient with a fixed address nobody is shown (F12).
- The seeded patients can't answer. 11 of the 17 have a made-up chat id
  (`apps/web/lib/demo/seed.ts`); the other 6 have no Telegram.
- The demo plan parked a real bot on purpose (its D9, D11). Kyle now wants it as an opt-in, so
  the rule gets a careful exception, not a quiet one.

## Options looked at

**1. Where the visitor's patient and chat live.** Kyle's rule to keep: "Don't want to enable people
to share content or talk with each other randomly" (demo plan D11).

| | Option | Real screens the visitor's patient can open | Cost in this repo | Verdict |
| --- | --- | --- | --- | --- |
| a | Patient and chat in separate tables read over the API, shown only to that visitor | None. A look-alike row on the dashboard and a look-alike chart. No notes, orders, status, care team, no triage notice | New dashboard merge and a new chart-like screen on web and on the phone | Rejected: it would not show the product |
| b | Real rows in `patients` and `telegram_threads` with an owner column, filtered everywhere | All, for the owner | 33 route files and 6 library files read `patients`; 13 tables point at it; the phone reads it in 16 files from its local database, and the sync rules send every patient to every user (2 queries). Sync can't filter per visitor: all visitors are one account. Breaks "Nothing about the demo goes into PowerSync sync rules or the mobile schema." | Rejected |
| c | Real rows under a made-up chat id, chat text in the product's own thread, shared like all demo data. Only the real chat id and delivery to Telegram stay private | All, including the chat by sync on the phone with no new chat code | Smallest. But what the person writes in Telegram is readable by every visitor and copied to every syncing phone, and replies typed by others look sent and are not | Not the default (Q16) |
| d | **The patient is a real, shared row under a made-up chat id. The chat is private: two tables read over the API** | Everything real: chart, notes, medications, status, care team, dashboard, phone sync, triage notice. The Messages section is the private chat for its owner and a short note for others. Not in unread counts or the Messages page | 2 tables, 3 visitor routes and 1 bot route, a switch in 3 web hooks, a chat reader on the phone | **Recommended** |

Why the patient can be shared: a visitor can already add a patient on the demo today (F11), and
Kyle accepted that visitors can read each other's text until the reset (demo plan Q11). The intake
answers are that kind of text. The Telegram id, the chat and the power to send to someone's
Telegram are not.

**2. Who "the visitor" is, when everyone is the same account**

| | Option | Cost | Verdict |
| --- | --- | --- | --- |
| e | A visitor id minted at `/api/demo/session`, carried in the session | Touches sign-in (`lib/auth.ts`, `lib/dal.ts`, `lib/mobileSession.ts`) while `fix-mobile-auth` (not merged) rewrites phone tokens. The reviewer account signs in by password and would get none | Rejected |
| f | **A link key minted at opt-in.** Web: a cookie only these routes receive. Phone: secure storage, sent in a header | No change to sign-in or to any token. Nothing is minted for visitors who stay private | **Recommended** |

**3. How the bot's messages reach the demo**

| | Option | Cost | Verdict |
| --- | --- | --- | --- |
| g | **The Go notifications server as its own app, reading by polling, as organizations run it** | It can't run unchanged (F13): it needs a demo mode, and the server gets one more app. The token lives in two apps, as in the product (F5) | **Chosen by Kyle** (Q2): "Closer to what organizations run; needs Go changes and a new app on the server" |
| h | Telegram calls the web app (a webhook) | One route, no new app, token in one place | Rejected by Kyle (Q2). It was the first draft's recommendation |

**4. What "archive" keeps.** Kyle: "keep in permeance but nullify out their telegram Id so others
can't text them. That may go against the architecture though and if that's the case that's ok."
Removing the id fits and is done first in every case (D13). "For good" collides with five things:

| Collides with | How |
| --- | --- |
| The nightly reset | It deletes every row of 70 tables and puts the seed back (F16). A visitor's patient goes with it. Keeping one means a second store that is put back after every reset |
| Who would still see it | Once the id and the link key are gone it belongs to nobody. "Kept" can only mean kept for every visitor |
| "Don't want to enable people to share content or talk with each other randomly" | A stranger's typed text would show to every later visitor, for good. Every visitor is an admin, so there is nobody to moderate and anybody to deface |
| The banner: "Resets every night" | No longer true for archived records |
| A small server | No natural limit: every reset would replay all archived patients and messages to every syncing phone |

| | Shape | Cost | Verdict |
| --- | --- | --- | --- |
| i | **Archive through the product's own feature, until the next reset.** Id removed; the conversation moves into the patient's ordinary chat; the patient moves to the Discharged view like any archived patient (F24). Every visitor can read it. Gone at the next reset (at most a day) | Small: one function on top of the ending flow. Stays inside what Kyle already accepted (text visible until the reset) | **Recommended** (Q14) |
| j | Archive for good, as typed, newest 20 kept | A keep table with a copy of each archived patient and chat, put back after every reset; a remove tool only Kyle can use; the banner and docs reworded | Not recommended: the five collisions above |
| k | Archive for good, but only made-up content: the patient is kept when the form held the sample data unchanged; messages are kept as "message, 42 characters" | Same keep table and put-back as j, no free text. Shows little | Possible |
| l | No archive of visitor data. The demo already has 2 seeded discharged patients that show the feature | None | Fallback |

**5. Matching the number (Q3)**

| | Option | Chance a blind tap connects | Verdict |
| --- | --- | --- | --- |
| m | The bot shows the number and asks "is this yours?" | Certain, for someone who taps Yes without looking | Rejected |
| n | **The demo shows a 2-digit number; the bot shows 8 numbers as buttons; a wrong pick ends the attempt** | 1 in 8 | **Recommended**: nothing about the chat has to be held while waiting, because the button carries the one-time token |
| o | The person types the number | 1 in 90 | Rejected: the server would have to remember the chat while it waits, and a typed number looks like a message |

No pairing stops someone who is told the number by the person who sent them the link. The bot's
first text says to continue only when the number is on their own screen.

## Outcome we want

- The patient dashboard of the demo shows a card, **Try the patient's side**, with **Open the
  patient form** and, when the bot is switched on, **Start from Telegram**.
- **Form only:** the form opens in a new tab. **Fill with sample data** fills every field. After
  sending, the patient appears on the dashboard within seconds and the bell shows "New patient
  registration". Nothing leaves the server.
- **Telegram:** a short opt-in, then a QR code, a button and a 2-digit number. In Telegram: Start,
  tap the number. The bot sends the form link. The patient appears on the dashboard, filled in
  once the form is sent. In that patient's chart the visitor chats with their own Telegram, both
  ways, within about two seconds.
- Nobody else can see that chat or send to that Telegram. Other visitors see the patient like any
  other patient in the demo.
- It ends on **Disconnect**, `/stop`, 30 minutes without a message, or any reset. The Telegram id
  is removed first. Then: archive (D14) or delete, chosen within 10 minutes; no choice means
  delete. `/stop` and a reset delete at once.
- The server keeps the chat's id number, the text and one of eight language names. No name,
  username, phone number or photo. Text only.
- A visitor who doesn't opt in gets exactly today's demo.
- With the token unset (the default) part B does not exist: the routes answer 404 and the button
  is not shown.

## Non-goals

- No staff bot in the demo (Q13 was not answered; "not now" stands).
- No photos, voice notes or files through the bot (demo plan D10 stays).
- No space or code of their own for researchers (Kyle, Q1). They opt in like anyone else.
- No typed 6-character link code and no `/url` command on the demo.
- No prescription links, call links or follow-up reminders sent to a visitor's Telegram.
- The visitor's private chat is not in the dashboard's unread counts or on the Messages page.
- No removing of messages from the visitor's own Telegram (Q5).
- Not a feature for organizations' servers. Their bot behaves as before.

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | This reverses four lines of the demo plan. Line 53: "Nothing leaves the demo server: no email, no Telegram, no push, no calls." Line 63: "No per-visitor data. Visitors share one dataset between resets." D9: "Patient chat is simulated. In demo, sending a Telegram message stores it as sent and contacts nobody." Table row: "Patient Telegram chat \| Simulated send (D9) \| No real bot, no real patients". D11 (Kyle: "Don't want to enable people to share content or talk with each other randomly.") is kept | `docs/features/demo-mode-plan.md` | Phase 5 rewrites the four lines and the two rows that lean on them ("A visitor types real patient data \| Banner; nightly reset; nothing leaves the server; ..." and "The notifications server (Go) ... \| The demo doesn't run it (F3) ...") |
| F2 | Two more places state the old rule. Contract, section 4: "The server accepts these and reports success, and nothing leaves it". Agent guide: "Email, Telegram, push and file storage each refuse or stay silent on a demo inside their sender." | `docs/features/demo-mode-contract.md`, `CLAUDE.md` | Phase 5 adds the exception to both. `CLAUDE.md` edits go into a changes file for Kyle |
| F3 | Nothing a visitor reads before opting in becomes untrue. The banner is "Demo. Made-up patients. Resets every night. Don't enter real data." The first-screen card says "No account needed. You come in as an admin of a made-up clinic and can open everything." No public docs page or legal text says "nothing leaves the demo"; the docs name the demo only as a settings row | `packages/shared/src/demo/types.ts`, `apps/web/components/demo/EnterDemoCard.tsx`, `apps/docs/content/docs/services/web.mdx`, `packages/shared/src/legal-content` | Banner and card stay as they are. What is processed is said at the opt-in and in the bot's first message. "Resets every night" stays true only with archive shape i |
| F4 | 27 route files touch Telegram: 20 under `app/api/telegram-thread`, 1 under `app/api/telegram`, 6 elsewhere. They are keyed by chat id and built for staff who share every chat. 30 route files name a patient's chat id, and the patient list sends it to every client | `apps/web/app/api` | A real chat id never goes into `patients`, `telegram_threads` or any product route on a demo (D4) |
| F5 | How a patient arrives in the product: the Go bot gets a message and calls `new-thread`; the **web app** creates the patient and the chat, mints a form token and sends the welcome text and the form link to Telegram itself; the patient sends the form; the web app sends the thank-you and notifies triage. Staff replies also go from the web app straight to Telegram. The Go server's send queue serves the staff bot only | `app/api/telegram-thread/new-thread/route.ts`, `app/api/telegram-intake-form/[token]/route.ts`, `lib/telegram-send.ts`, `apps/notifications-server/outbox.go` | In the product the bot token lives in two apps: the Go server reads with it, the web app sends with it. The demo does the same (D7) |
| F6 | The form asks for 12 things: first name, last name, date of birth, city, phone (code and number), country, gender preference, main complaint, current medicines, allergies, language, and whether the sender is the patient (with the relation if not). No file or photo field. It comes in eight languages with right-to-left layout, and ends with an agreement window. The page and its API need no sign-in; the token is the key | `components/telegram-patient/container/intake-form/`, `app/telegram-patient/[token]/page.tsx` | Nothing to switch off for demo plan D10. The page needs a demo note and a sample button |
| F7 | The form's API answers with the whole patient row, chat id included, and refuses when the patient's chat id differs from the token's. The token's chat id can't be empty | `app/api/telegram-intake-form/[token]/route.ts`, `db/schema/patientIntake.ts` | Every form patient needs a chat id, also without Telegram, and it must be a made-up one (D4) |
| F8 | A sent form notifies every account of type Triage (Doctors when there are none). The demo's admin, Amira, is a Triage account | `utils/notifications/triageNotification.ts`, `lib/demo/seed.ts` | The visitor gets the "New patient registration" notice as they are. The demo plan's Phase 4 (enter as doctor or triage nurse) is not needed for this |
| F9 | The web dashboard lists every patient who is not discharged and updates live from a database notification, with a 2-second highlight on a changed row. The phone gets patients by sync: every user syncs all of them. A new chat's patient shows before the form is sent, without a name | `components/patient-dashboard/CLAUDE.md`, `app/api/patient/route.ts`, `apps/powersync-server/config/sync-rules.yaml` | "Watch it arrive" is real on both clients with no new code. The patient notification's trigger is a hand-run file (`db/migrations/add_patient_realtime_trigger.sql`); whether the demo's database has it: check in Phase 2B |
| F10 | The welcome text the bot sends with the form link is typed by an admin (`patient_intakes.intake_message`), and saving it is allowed on the demo | `app/api/admin/POST/patient-intake/route.ts`, `lib/demo/policy.ts` | Every visitor is an admin. On a demo the bot never sends text a visitor can edit: all its texts are fixed (D10) |
| F11 | A visitor can already add a patient on the demo: `POST /api/patient` is allowed | `lib/demo/policy.ts` (everything outside `/api/admin` runs unless listed) | A patient made from the form is nothing new in the shared list |
| F12 | The seed holds one patient who hasn't filled the form, with a fixed form token used for the docs screenshots | `lib/demo/seed.ts`, `apps/docs/content/docs/patients/for-patients.mdx` | The form already runs on a demo. It needs an entry a visitor can find and a fresh patient per try |
| F13 | What the Go bot does with a message today: logs its kind, size and the chat id (no names or text since the last fix); for a 6-character code asks `link-patient`; for every message asks `new-thread`, then `save-message`. For a photo, video or voice note it downloads the file and writes it to object storage with its own storage client, under a path that holds the chat id, before the web app is asked. `/url` sends the form link. It ignores button taps and block notices | `apps/notifications-server/main.go`, `handlers.go`, `api.go`, `storage.go`, `logsafe.go` | It can't run on the demo unchanged. It gets a demo mode that does one thing: hand each update to the web app (D6) |
| F14 | The Go server reads 21 settings and needs two to start: `FIRSTLINE_SERVICE_KEY` and `API_BASE_URL`. Without a database, push keys or a staff bot token it runs and reports healthy; `/health` lists each part. Its image has its own health check. The follow-up reminder job (`cron.go`) is never started | `config.go`, `pusher.go`, `voip.go`, `main.go`, `Dockerfile` | The demo's bot app needs five settings and no database or storage (Running it) |
| F15 | `callTelegramBotApi()` is the one place in the web app that calls the Bot API, and a test keeps it so. Three more files use the Telegram package, each with its own demo guard (the test's title says four; its list has three) | `lib/telegram-send.ts`, `lib/telegramBoundary.test.ts` | Real sends on a demo go through the same function, behind a pass (D8) |
| F16 | A reset deletes every row of 70 tables and puts the seed back with the same ids; 3 tables are kept. It refuses to run when a kept table points at a wiped one. It is skipped when nothing was written, and requests under `/api/demo/` never count as a write | `lib/demo/resetPlan.ts`, `lib/demo/reset.ts` | The new tables are wiped ones. Ending links runs on every reset call, skipped or not. A demo route that adds a patient marks the write itself |
| F17 | The web app has no scheduler. The reset is called by a Coolify task at 03:00 UTC; the container's health check calls `/api/health` every 30 seconds | `docker-compose.web.yml`; account deletion plan | The 30-minute and 10-minute timers ride on the health check, as the account deletion plan does |
| F18 | The bot's own routes (`save-message`, `link-patient`, `get-intake-url`) answer the service key only. On a demo they still run; only `new-thread` refuses. A link code nobody issued is stored with the chat id for 7 days | `app/api/telegram-thread/`, `lib/telegram-db-helpers.ts` | Phase 0: on a demo all four refuse, so a bot started without demo mode can store nothing |
| F19 | On a demo, a patient without Telegram shows the product's link card. It builds a `t.me` link from a build-time name (empty on the demo, so a fixed name is used) or from a fixed name (phone) | `components/patient-chart/telegram-messages/TelegramLinkCodeCard.tsx`, `apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx` | It points at a bot that is not the demo's. Phase 2 replaces it on a demo with a line that points to the dashboard card |
| F20 | The seeded chat ids are plain numbers from 900000100 upward: a range real Telegram accounts can have | `lib/demo/seed.ts` | They must never become sendable. They can't: a real send needs a pass tied to a link row (D8) |
| F21 | On the demo's web app `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_NAME`, `NOTIFICATIONS_SERVER_URL`, `TELEGRAM_OPS_BOT_TOKEN` and `TELEGRAM_OPS_CHAT_ID` exist and are empty | Read on the server, 15 Dec 2026 | No old bot to worry about (Q10 falls away). The demo can use the product's own setting name |
| F22 | The live-update route for chats needs a chat id and sends two fields; the demo's database has its trigger | `app/api/telegram-thread/realtime/route.ts`; read on the server, 15 Dec 2026 | Fine for seeded and archived chats. The private chat doesn't use it (D16) |
| F23 | The phone reads patient chats only from its synced database. It has no API reader for messages | `apps/mobile/src/components/patient-chart/messaging/hooks/` | The private chat needs a small reader on the phone (Phase 4). An archived chat needs nothing: it syncs |
| F24 | The product's archive today. **Patients:** "Archive" in a dashboard row's menu on the web sets the status to "Post-Op / Discharged"; the patient moves to the Discharged view; changing the status brings it back. The phone has the Discharged view and the status picker, no item named Archive. **Chats:** `telegram_threads.status` can be `archived`; the Messages page dims such a chat and shows an "Archived" badge. Nothing in the app sets it (two helper pairs, no caller); only the seed does. An archived chat still accepts messages. The public docs say "Discharged", not "archive" | `components/patient-dashboard/viewModel/usePatientMutations.ts`, `components/patient-dashboard/cells/TakeCaseCell.tsx`, `app/api/patient/archived/route.ts`, `components/messages/MessagesView.tsx`, `lib/telegram-db-helpers.ts`, `lib/patient-messages-helpers.ts` | Archiving a patient works and is already in the demo (2 seeded discharged patients). Archiving a chat is half-built. D14 uses both and would be the first caller of the chat helper |
| F25 | The sync service's publication is `FOR ALL TABLES` | `apps/powersync-server/setup-database.sh` | Changes to the two new tables travel to the sync service, which has no rule for them. Check in Phase 1 that a phone's stream carries nothing new |
| F26 | The demo's server has no scheduled database backup, and Postgres has `log_statement = none` with the logging collector off. One hand-made dump from before the demo went live holds no visitor data | Read on the server, 15 Dec 2026 | "Removed from the demo server" can be true. Check again at switch-on |
| F27 | Telegram: a start link is `https://t.me/<bot>?start=<value>`; A-Z, a-z, 0-9, `_` and `-`, up to 64 characters; it arrives as `/start <value>` | [Features], Deep Linking | Room for a 22-character one-time token |
| F28 | Telegram: a button can carry 1 to 64 bytes back to the bot | [API], `InlineKeyboardButton` | Enough for the token and a 2-digit pick, so nothing about the chat is stored while waiting |
| F29 | Telegram's limits: about one message a second in one chat, about 30 a second overall, then error 429. Message text up to 4096 characters | [FAQ]; [API] `sendMessage` | Limits in D15, with headroom |
| F30 | Telegram: an update's sender has an optional `language_code` | [API], `User` | Picks the bot's first language (D17) |
| F31 | Telegram: in a private chat the bot is told when the user blocks or unblocks it (`my_chat_member`) | [API], `Update` | A block ends the link and deletes |
| F32 | Telegram: a bot can delete its own and the user's messages in a private chat within 48 hours | [API], `deleteMessage` | Possible; Kyle said no (Q5) |
| F33 | Reading by polling does not work while a webhook is set. What happens with two readers of one token is not on the pages read; the product's own docs say "A bot token can only be read by one running server at a time" | [API] `getUpdates`; `apps/docs/content/docs/services/telegram-bot.mdx` | One reader per token. Verify against the API docs what the second reader gets |

### The product's Telegram routes on a demo (F4)

| Route (under `app/api`) | Called by | On a demo today | After this plan |
| --- | --- | --- | --- |
| `telegram-thread/new-thread` | Go bot | Refuses | Same |
| `telegram-thread/[id]/save-message`, `link-patient`, `[id]/get-intake-url` | Go bot | Run | Refuse (Phase 0) |
| `telegram-thread/CRON/v1-chat-follow-up`, `save-follow-up` | Go reminder job (never started) | Run | Same |
| `telegram-thread/[id]/send-text` | Web, phone | Runs; contacts nobody | Same, also for a visitor's patient |
| `telegram-thread/[id]/send-photo`, `send-audio`, `upload-photo`, `upload-audio` | Web, phone | Blocked | Same |
| `telegram-thread/[id]/get`, `get-unread-count`, `update-translations`, `realtime`, `list-media`, `get-follow-ups` | Web, phone | Run | Same |
| `telegram-thread/[id]/reset-unread-count`, `[id]/delete`, `send-confirmation` | No caller found | Run | Same |
| `telegram/unread-messages/batch` | Web dashboard | Runs | Same |
| `patient/[id]/generate-telegram-link-code` | Web, phone | Runs: a code no bot will see | Same; the card that calls it is replaced on a demo |
| `patient/[id]/telegram-intake`, `patient/validate-telegram-access` | No caller found | Run | Same |
| `telegram-intake-form/[token]` | The form page | Runs; the thank-you contacts nobody | Runs; the thank-you is really sent only to a linked visitor (D10) |
| `auth/2fa/telegram/start`, `status` | Sign-in, second step by staff bot | Run; no staff bot on the demo | Same |

## Architecture decisions

**D1. Two parts, one card.**
A (the form) needs no bot, no token and no new app, and can ship on the web by itself (Phase 2B).
B (the bot) builds on it. Both start from the patient dashboard, because that is where a new
patient shows (Kyle, Q7: "attaching yourself to an existing patient card isn't the flow").

**D2. Private by default; the real bot is an opt-in.**
"Private" is the demo as it is today: simulated, nothing leaves. **Start from Telegram** opens two
lines on what is then processed and a **Continue** button. Researchers opt in like anyone else
(Kyle, Q1). The banner stays as it is (F3).

**D3. The patient is real and shared. The Telegram side is private.**
The patient made from the form is an ordinary demo patient: every visitor sees it, the reset
removes it (F11). The chat id, the chat text and delivery to Telegram belong to the visitor who
connected. The bot writes to a chat in three cases only: it is linked right now; it has just
ended (one message); or it wrote to the bot first and gets one short answer. Rejected: options a,
b and c above.

**D4. The real chat id lives in one column of one table.**
`patients`, `telegram_threads`, the form token and every product route get a made-up id minted by
the server. The form page, the patient list and every phone therefore only ever see the made-up
one (F4, F7). The made-up id is never a send target: sends go by the link row (D8).

**D5. "The visitor" is whoever holds the link key.**
Opt-in mints a random key. Web: a cookie only these routes receive, not readable by scripts.
Phone: secure storage, sent in a header. The server stores its hash. No visitor route carries a
chat id. Rejected: option e.

**D6. The Go server receives, in a demo mode that does one thing.**
With `DEMO_MODE=true` the Go server hands every update (message, button tap, block) to
`POST /api/demo/telegram/inbound` with the service key and does nothing else: no file download, no
storage, no `new-thread`, no link codes, no `/url`, and no chat id in its log. It sends nothing to
Telegram. In that mode it refuses to start when a database, storage or staff bot setting is
present. The web app decides everything. Without the setting the Go server is unchanged. Rejected:
a demo branch in each of the product's four bot routes and three media handlers (more places to
get wrong).

**D7. The token is in two apps, under the product's names.**
`TELEGRAM_BOT_TOKEN` on the Go app (to read) and on the web app (to send), as organizations set it
(F5). Both are empty today (F21). Part B is on when the server is a demo and the web app's token
is set. The bot's username is asked from Telegram at first use (`getMe`), so no build-time name
is needed. The first draft's own setting name is dropped.

**D8. Deny by default, inside the sender.**
`callTelegramBotApi()` keeps answering the made-up success on a demo unless the caller hands it a
pass. Only the link module can make one, and a pass names one chat. Kinds, matching D3: a linked
row; a row whose id was just removed (the one ending message); the chat an update just came from;
and set-up calls that address no chat. A send to a seeded or made-up chat id never has a pass.

**D9. Connect with a one-time link, then a number (Kyle, Q3).**
- The card shows `https://t.me/<bot>?start=<token>` as a QR code and a button, and a 2-digit
  number. The token is random, 22 characters, used once, good for 10 minutes.
- On Start the bot says what will be kept and shows 8 numbers as buttons, plus Cancel. Each
  button carries the token and its number (F28). Nothing about the chat is stored.
- The right number connects. A wrong one ends the attempt. Chance for a blind tap: 1 in 8. After
  3 wrong picks an address can't start a link for an hour.

**D10. After connecting, the product's own path, with fixed texts.**
The web app does what `new-thread` does: a patient (not yet registered), a chat row and a form
token, all under the made-up id; then it sends the bot's welcome and the form link. The form, the
agreement window and the triage notice are the product's own code. The thank-you after the form is
the product's text; on a demo it is really sent only when the made-up id belongs to a live link.
The welcome text comes from the texts file, never from the admin's setting (F10).

**D11. Keep the least.**
Stored: the chat id (until the link ends), each message's text, direction, time and Telegram's
message number, and one of eight language names. Not stored and not logged: name, username, phone
number, photo, Telegram's raw language tag. New code never logs a chat id or text; a test runs
the handlers and checks the log.

**D12. Text only.**
A photo, voice note, sticker, file, location or contact is not downloaded and not kept; the bot
says so. In the demo, a photo or voice note the visitor tries stays on their device as today.

**D13. Ending: the id goes first, then the choice (Kyle, Q8).**
Every ending starts the same way: read the chat id into memory, and in one transaction remove it
from the row. From that commit on the server can't address the person. Then, from memory, one
last message:
- **30 quiet minutes, Disconnect without a choice, Leave the demo:** the message offers **Archive**
  and **Delete** and gives 10 minutes. The buttons carry a one-time token, so a tap is recognized
  without a stored id. The same choice shows in the demo. No choice: delete.
- **`/stop`, a reset, Disconnect with Delete chosen in the demo:** delete at once, one notice.
- **A block:** delete, no notice.
A failed send changes nothing and is not queued: a queue would have to keep the id.

**D14. Archive is the product's archive, until the next reset (default; Q14).**
On Archive: the conversation is copied into the patient's ordinary chat (under the made-up id),
that chat is marked archived, the patient's status becomes "Post-Op / Discharged" (what the
product's Archive does, F24), and the link and the private messages are deleted. From then on it
is an ordinary demo record in the Discharged view, readable by every visitor, with nothing that
points to a Telegram account, and the next reset removes it. Rejected for now: shapes j, k, l.

**D15. Limits (proposed; all in one file).**

| Limit | Value | Why |
| --- | --- | --- |
| Links alive at once (waiting or connected) | 20 (Q6) | Small server; bounds the notices at a reset |
| Starting a link, or a form-only patient | 5 per 10 minutes per address | Scripted starts |
| Time to connect | 10 minutes | Short life for the token |
| Wrong number | Ends the attempt; 3 per hour per address | Guessing |
| Ends by itself | 30 minutes after the last message either way (Q4) | The demo's own "quiet" |
| Time to choose archive or delete | 10 minutes | Kyle: "n time/minutes" |
| Message length, both ways | 1000 characters | Telegram allows 4096 (F29) |
| From Telegram, per link | 20 per 5 minutes; then one "wait" reply a minute | Hammering |
| To Telegram, per link | 1 per 1.5 seconds, 20 per 5 minutes | Under one a second (F29) |
| To Telegram, all links | 10 a second | Under about 30 (F29) |
| Messages kept per link | The newest 200 | Bounded storage |
| Answer to a chat that isn't linked | 1 per chat per 10 minutes, 60 a minute overall | `/start` hammering |
| Unfinished form-only patients | 20; the oldest goes when a new one starts | A tidy dashboard |

The counters sit in the web process's memory (one web container today). A send over the limit is
refused with a short message, never held open.

**D16. Real time by asking every 2 seconds.**
While the visitor's chat is open and visible, the page asks for new messages every 2 seconds; the
phone does the same. One mechanism for both clients. An event stream can replace it later.
Dropped: the first draft's stream route.

**D17. Eight languages (Kyle, Q9).**
English, Arabic, Farsi, Pashto, Turkish, Urdu, Spanish, French: the product's own list
(`packages/shared/src/constants/languages.ts`). Texts are in
[demo-telegram-bot-texts.md](./demo-telegram-bot-texts.md), machine-translated and not checked by
a speaker. The first language comes from Telegram's language of the sender, mapped to one of the
eight, English otherwise (F30); the form's language takes over once the form is sent, as in the
product. Four of the eight read right to left; Telegram lays text out by itself, so each message
stays in one language and commands and links sit on their own line.

**D18. One switch-on for web and phone (Kyle, Q12).**
Server, Go and web are built and deployed dark; the phone follows; the token goes in once the app
build is out. Part A needs no token and no app release, so it can go live on the web earlier (Q15).

**D19. What this rewrite dropped, and why.**

| Dropped | Why |
| --- | --- |
| Telegram calling the web app | Kyle, Q2 |
| The demo's own token setting name | The product's name is free (F21) and Kyle wants what organizations run |
| The entry in an existing patient's chart, and the banner link | Kyle, Q7 |
| One Connect tap | Kyle, Q3 |
| The long "deleted" text | Kyle, Q8: the shorter text |
| Removing messages from Telegram (old Phase 3) | Kyle, Q5 |
| A kept chat that outlives the reset, with a key that lasts days | Kyle's archive means the id goes at once; D14 |
| The event stream | D16 |

## Data model

Two new tables, web only, both wiped at a reset.

| Table | Columns | Notes |
| --- | --- | --- |
| `demo_telegram_links` | `id`; `key_hash` (unique); `state` (`waiting`, `linked`, `ended`); `start_token_hash`, `start_expires_at`, `pair_number`; `chat_id` (empty until the number matches, emptied when it ends; unique when set); `made_up_chat_id`; `patient_id` (plain id, no foreign key); `language`; `choice_token_hash`, `choice_expires_at`; `created_at`, `linked_at`, `last_message_at`, `ended_at` | One row per opted-in visitor. `ended` rows hold no chat id and wait for the choice |
| `demo_telegram_messages` | `id`; `link_id` (foreign key, deleted with the link); `direction` (`in`, `out`); `text`; `telegram_message_id`; `created_at` | Unique on (`link_id`, `direction`, `telegram_message_id`): a repeated delivery is stored once |

Part A adds no table: a form-only patient is a `patients` row, a chat row and a form token, as in
the product.

Checklist for the new tables:

- [ ] Drizzle schema in `apps/web/db/schema/`, migration by `pnpm db:generate`, listed in
      `_journal.json`. No migration number here: other branches hold the next ones
- [ ] Baseline: `pnpm db:baseline`, `pnpm db:baseline:check`
- [ ] `WIPE_TABLES` in `lib/demo/resetPlan.ts` (`resetPlan.test.ts` fails otherwise)
- [ ] Not in the sync rules, not in the phone's schema
- [ ] Not in the backup lists (`packages/shared/src/admin/types.ts`), with a test
- [ ] No reference to a user: say so in the account deletion plan's table list when the two meet
- [ ] "Clear Test Data" doesn't touch them

New routes, all under `apps/web/app/api/demo/`, all 404 unless the server is a demo:

| Route file | Methods | Who | What |
| --- | --- | --- | --- |
| `intake/route.ts` | `POST` | Signed-in demo session | Part A. Makes a not-yet-registered patient under a made-up id and answers the form's address. Marks the write (F16) |
| `telegram/link/route.ts` | `POST` start, `GET` state, `DELETE` end (with `archive` or `delete`, or neither) | Session; `GET` and `DELETE` also need the key | Start answers the `t.me` address, the number and the expiry, and sets the key. 404 without the token |
| `telegram/messages/route.ts` | `GET` list, `POST` send | Session and key | The message shape the chat screen reads today |
| `telegram/inbound/route.ts` | `POST` | The Go server, by service key | One update, already reduced by the Go server. Never logs the body |

One optional field on the public profile says part B is on: `demo.ownTelegram` (`true` or absent).
Older phones ignore it. Types go in `packages/shared/src/demo/`.

Settings. No new name on the web app. One addition for the Go server:

| Setting | App | Note |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Web and bot app | Exists. The same value in both. Kyle sets it last |
| `DEMO_MODE` | Bot app (new there) | `true`. Registry entry gains the notifications server |
| `FIRSTLINE_SERVICE_KEY` | Bot app | The web app's value |
| `API_BASE_URL` | Bot app | The web app's address |
| `NODE_ENV`, `NOTIFICATIONS_PORT` | Bot app | `production`; the port is optional |

## Flows

**A. Form only**

```
Dashboard card → Open the patient form        POST /api/demo/intake
  → new tab: /telegram-patient/<token>        patient (not registered), chat row, token
  → Fill with sample data (or by hand) → Submit → agreement window → Agree
       product route: patient filled in, token used, triage notice
       thank-you: contacts nobody (made-up id, no link)
Dashboard: the row appears, then fills in     bell: "New patient registration: ..."
```

**B. Connect**

```
Dashboard card → Start from Telegram → opt-in → Continue
                                              POST link → key set, state waiting
  card: QR, Open Telegram, number 47          t.me/<bot>?start=<token>
Telegram: Start        Go → inbound: /start <token> → valid → nothing stored
  ← bot: what will be kept + 8 number buttons + Cancel
Telegram: taps 47      Go → inbound: button(token, 47) → match
       chat id stored, state linked; patient, chat row and form token under a made-up id
  ← bot: "Connected. ..." and the form link
(form as in A; the thank-you is really sent)
Chart of that patient → Messages: the private chat
```

**A message from Telegram**

```
Go → inbound {kind text, chat, text, number, date, language}
  → chat id has a linked row → within limits → insert, last_message_at = now → 200
page asks every 2 s → the bubble appears as the patient's
```

**A message from the demo**

```
POST messages {text} → session + key → linked → within limits
  → pass for this chat → callTelegramBotApi("sendMessage", previews off)
  → ok → insert, last_message_at = now → 200
  → "blocked" → end the link, delete, no notice → 409 with a plain message
```

**Ending**

```
1 read the chat id (make the pass)   2 one transaction: chat id removed, state ended
3 one message from memory            4 archive, delete, or wait for the choice
```

| What ends it | Choice | What the bot sends |
| --- | --- | --- |
| 30 minutes without a message | Offered in Telegram and in the demo, 10 minutes | "ended" with Archive and Delete |
| **Disconnect** in the demo | Asked in the demo: Archive, Delete | "archived" or "deleted" |
| **Leave the demo**, sign-out | The client ends the link without a choice | "ended" with Archive and Delete |
| Closing the tab or the app | Nothing at once: the 30-minute rule | As above |
| `/stop` | Delete at once | "deleted" |
| The nightly call, or any reset | Delete at once; runs before the reset and before a "clean" skip | "reset" |
| The visitor blocks the bot | Delete at once | Nothing: it can't |
| Never connected within 10 minutes | The waiting row goes (it holds no chat id) | Nothing |
| The choice runs out, or a reset comes first | Delete | Nothing: the id is gone. The "ended" message said so |
| The token is removed while links exist | Delete at the next tick | Nothing. So run the nightly call first (Phase 5, Turning it off) |

Delete removes the link, its messages, and the patient made for it with what hangs on that
patient (through the product's own patient delete). Archive is D14.

**What the bot says** (English; all eight languages in the texts file). `{minutes}` is 10.

| Key | When | Text |
| --- | --- | --- |
| `start` | `/start <token>` | "Firstline demo bot. A demo session wants to connect to this chat. If you connect, the demo server keeps this chat's id number and the text you send here. No name, no username, no phone number, no photo. Text only. Tap the number you see in the demo. No number on your own screen? Tap Cancel." |
| `connected` | The number matched | "Connected. Here you are a made-up patient of the demo clinic. Don't send real medical or personal details. Send /stop to end and delete. Next step: fill in the short patient form. Made-up details are fine, and the form has a sample button." Then the link by itself |
| `wrong` | A wrong number | "Wrong number. Not connected, nothing was kept. Start again from the demo." |
| `cancel` | Cancel | "Not connected. Nothing was kept." |
| `stranger` | A chat that isn't linked writes | "This is the Firstline demo bot. To try it, open the demo, go to the patient dashboard and choose Start from Telegram. Nothing you send here is kept." Then the demo's address |
| `expired` | A used or old link | "This link has expired or was already used. Get a new one in the demo." |
| `already` | Start from a chat that is linked | "This Telegram chat is already connected to a demo session. Send /stop to end it first." |
| `media` | A photo, voice note, file | "Text only in the demo. This was not downloaded or kept." |
| `slow`, `long` | Limits | "Too many messages. Wait a minute." / "Too long for the demo (1000 characters). Not kept." |
| `nothing` | `/stop` with no link | "Nothing to stop: the demo server holds nothing about this chat." |
| `ended` | Ended, choice open | "This demo connection has ended. Your Telegram id was removed from the demo server just now, so this bot can't write to you again. Choose within {minutes} minutes: Archive: the patient and this conversation stay in the demo until its next reset. Any visitor can read them. Nothing points to your Telegram. Delete: they are removed now. No choice: deleted." |
| `archived` | Archive | "Archived until the demo's next reset. Nothing there points to your Telegram." |
| `deleted` | Delete, `/stop` | "Deleted from the demo server: the patient and this conversation. Your Telegram id is removed too. The messages still show in this chat until you delete the chat in Telegram." |
| `reset` | A reset | "The demo was reset. Your Telegram id, the patient and this conversation were deleted from the demo server. The messages still show in this chat until you delete the chat in Telegram." |
| `late` | A tap after the time | "Too late: it was already deleted." |

The thank-you after the form is the product's own text, already in eight languages
(`utils/telegram/postRegistrationConfirmation.ts`).

These texts have to stay true. "Removed" and "deleted" hold because the id sits in one column
(D4), the Go server logs no chat id in demo mode (D6), and the server keeps no other copy (F26).
One limit is said in the docs page, not in the bot: a phone that synced the patient while offline
keeps its copy until it syncs again.

## Admin and user experience

**The card on the patient dashboard** (`components/patient-dashboard/DashboardView.tsx`; phone:
`apps/mobile/src/screens/patient-dashboard/PatientDashboardScreenView.tsx`). Demo only. Can be
closed.

| State | What the visitor sees |
| --- | --- |
| Start | Title "Try the patient's side". "A new patient reaches the clinic through a short form. Fill it in yourself and watch the patient arrive here." Buttons **Open the patient form** and, when part B is on, **Start from Telegram** |
| Opt-in | "This part is real. The demo bot will message your own Telegram. The demo server keeps your chat's id number and the text you send until the connection ends. No name, username, phone number or photo. Not for real medical details." **Continue**, **Not now** |
| Waiting | QR code, **Open Telegram**, the number in large digits, "In Telegram, tap this number", a 10-minute countdown, **Cancel** |
| Connected | "Connected to your Telegram." **Open the patient's chart**, **Disconnect** (asks Archive or Delete) |
| Ended, choice open | "Ended. Your Telegram id is removed. Archive or delete? 9:12 left." **Archive**, **Delete** |
| After | "Archived: look under Discharged." or "Deleted." and the start state again |
| Full (Q6) | "The demo's Telegram is busy. Try again in a few minutes." The form button still works |

**The form page on a demo** (`components/telegram-patient/`): a line above the form, "Demo: use
made-up details. Other visitors can see this patient until the next reset.", and **Fill with
sample data** (one of a few made-up people, in the form's language). Three clicks to the end:
fill, Submit, Agree. After sending: "Back in the demo, look at the patient dashboard and the
bell." The agreement window shows the made-up clinic's terms; on a demo it says so.

**The chart of a visitor's patient.** Everything works as for any patient. Messages section:

| Who | Sees |
| --- | --- |
| The visitor who connected | The private chat, with "Only you see this chat." Text only; a photo or voice note stays on the device as elsewhere in the demo |
| Any other visitor | "This patient is connected to another visitor's Telegram. Their chat is private." |
| Everyone, after Archive | The conversation in the product's ordinary chat; the patient under Discharged |
| A form-only patient | The ordinary simulated chat, as for seeded patients |

A patient without Telegram no longer shows the product's link card on a demo (F19), but one line:
"To try Telegram in the demo, use the card on the patient dashboard."

**Phone (Phase 4):** the same card and states. **Open the patient form** opens the browser.
**Open Telegram** is the main button; the QR code is for a second device. The patient arrives by
sync. The private chat uses the new reader.

**What it deliberately can't do**

- Show the private chat to anyone else, in any list, count or search.
- Send a file, a photo or a voice note to Telegram.
- Write first to anyone, or to a chat id typed in by hand.
- Send text that another visitor wrote or edited to someone's Telegram.
- Keep a Telegram id past the end of a connection.

**Admin dashboard:** nothing new. Patient Intake settings still save, and don't change what the
demo bot says (F10).

**The product bot's features on the demo**

| Feature | On the demo |
| --- | --- |
| A new chat gets a patient and the form link | Real, after opt-in and the number. Fixed welcome text |
| The form, the agreement, the triage notice | Real (the product's code), with or without Telegram |
| The patient's chat, text both ways | Real and private, for a connected visitor |
| Staff replies to seeded patients; prescription and call links | Simulated, as today |
| Photos, videos and voice notes saved to storage | Off. Never downloaded (D12) |
| `/url`, linking by 6-character code | Off. The bot answers with the `stranger` text |
| Follow-up reminders | Off (nothing starts them, F14) |
| Staff bot, push, call ringing | Off: no token, no database and no push keys on the bot app |

## Running it

The bot app on the demo server (Phase 1B creates it dark; Phase 5 switches it on):

- **What:** the image from `apps/notifications-server/Dockerfile`, as its own Coolify app next to
  web, sync, docs, site and object storage. No domain, no public port.
- **Settings by name:** `DEMO_MODE`, `TELEGRAM_BOT_TOKEN`, `FIRSTLINE_SERVICE_KEY`,
  `API_BASE_URL`, `NODE_ENV`. Not set: `DATABASE_URL`, `STAFF_BOT_TOKEN`, every
  `OBJECT_STORAGE_*`, the push keys, `PUBLIC_URL`. With a forbidden one set, demo mode refuses to
  start (D6).
- **What it needs from the web app:** its address and the service key. The public address works
  with no network set-up; an internal one needs both apps on one Docker network. Decide at deploy.
- **Without a token** it idles and reports healthy: `/health` shows `patient_bot` as
  `not_configured` (F14). The image's own health check calls `/health`.
- **Memory:** the docs page says about 45 MB. Measure before and after the deploy and write the
  number here. The server had about 2.2 GiB available on 15 Dec 2026.
- **One reader per token (F33).** Never give the demo bot's token to a second server or a local
  run: updates would be split or refused. A redeploy that overlaps two containers for a moment
  logs errors and recovers.
- **If the web app is down:** the Go server tries an update three times, then drops it. The
  product behaves the same way.

## Edge cases

**Identity and linking**

| Case | Handling | Phase |
| --- | --- | --- |
| A visitor sends their link to someone else | That person reads what will be kept and must tap the right one of 8 numbers, which only the sender sees: 1 in 8, one try. If they are told the number, they connect knowingly; `/stop` or a block ends it | 1 |
| Someone guesses a token | 22 random characters, 10 minutes, one use | 1 |
| Someone sends the bot a seeded patient's 6-character code | The `stranger` text. The product's link routes refuse on a demo (F18) | 0 |
| The same Telegram account starts again while linked | The `already` text | 1 |
| The same visitor starts again while linked | The card asks to disconnect first | 2 |
| The visitor clears cookies or reinstalls | The key is gone; the demo can't show or end the chat. `/stop` or the 30-minute rule ends it | 1 |
| The reviewer account | Works like any visitor. Never required | 2 |
| A Telegram account whose id equals a seeded chat id (F20) | No effect: sends go by the link row only | 0 |
| The bot is added to a group | Joining groups is off in BotFather; anything not from a private chat is ignored | 1 |
| A group of researchers wants to work one case together | Not possible while the chat is private: one plays the patient, only that person sees the chat. Q16 | later |

**Delivery and limits**

| Case | Handling | Phase |
| --- | --- | --- |
| Telegram delivers an update twice | The message number makes the second insert a no-op | 1 |
| Updates arrive out of order | Shown by Telegram's date and number | 1 |
| Someone hammers `/start` or sends junk | One answer per chat per 10 minutes, then silence | 1 |
| Telegram answers 429 | Demo sends pause for the time it names; the visitor sees "Telegram is busy, try again in N seconds" | 1 |
| A visitor makes the bot say rude things | Only to their own Telegram. Low risk. Link previews off | 1 |
| Another visitor edits the Patient Intake welcome text | The demo bot never sends it (F10) | 1 |
| Another visitor types in the patient's ordinary chat | Stored as for seeded patients; contacts nobody. New clients show the note instead of the box | 2 |
| The 21st visitor | "Busy"; nothing stored | 1 |
| The last message can't be sent (blocked, network) | Dropped. The id is already gone. The choice still shows in the demo | 1 |
| The server stops between removing the id and the message | No message. The choice shows in the demo; without a choice: deleted | 1 |

**Privacy and data leaving the server**

| Case | Handling | Phase |
| --- | --- | --- |
| The update carries name, username and language tag | The Go server passes on only chat id, kind, text, number, date and the language tag; the web app keeps one of eight language names | 1B |
| A visitor types real details into the form or the chat | The form's demo line, the opt-in and the `connected` text say not to. Deleted at the end or at the reset at the latest | 2B, 1 |
| A person archives a conversation that names them | Their choice; the `ended` text says any visitor can read it. Gone at the next reset | 1 |
| Media sent to the bot | Never downloaded, never kept | 1B |
| Copies outside the two tables | No backups; no database dumps or statement logs (F26); the sync service carries nothing (F25); the Go log holds no chat id | 1, 1B, 5 |
| A phone that synced the visitor's patient while offline | Keeps the made-up form answers until it syncs again. No chat, no id. Said on the docs page | 5 |
| Telegram's own copy | Stays in the person's Telegram. Said in `deleted` and `reset` | 1 |
| The token leaks | Whoever has it can read new messages and write as the bot. Kyle makes a new one in BotFather (`/token`, [Features]) and sets it in both apps | 5 |

**Reset and operations**

| Case | Handling | Phase |
| --- | --- | --- |
| A reset is skipped as "clean" while links exist | Links are ended anyway, before the skip | 0 |
| A reset fails halfway | Ending the links is its own step before the reset: it removes the ids, deletes each link, its messages and its patient, then tells. So the "reset" message is true even when the reset itself then fails | 0 |
| An archived patient at the reset | Removed with all other visitor data | 1 |
| Another visitor deletes the patient of a live chat | The chat keeps working from the card. Archive then answers "nothing left to archive" and deletes | 1 |
| The Go server runs without `DEMO_MODE` on the demo | The product's four bot routes refuse (F18); nothing is stored | 0 |
| `DEMO_MODE` on a Go server of a real organization | Its updates go to a route that answers 404 there: patients' messages are dropped. The Server setup check and the start-up log say so loudly | 1B |
| The same token on a second reader | F33 | 5 |
| The web app later runs as more than one container | Limits count per container. Move them into the database first | later |

**Clients and App Review**

| Case | Handling | Phase |
| --- | --- | --- |
| A reviewer has no Telegram | Part A needs none. The card says the Telegram part is optional. Review notes say so | 4, 5 |
| Telegram is not installed | The button opens `t.me` in the browser, which offers the app | 2 |
| An older phone build on the demo | It doesn't know the card. A visitor's patient shows like any patient, with an empty simulated chat | 4 |
| The form opened inside Telegram's own browser | It is a public page; no session needed | 2B |
| The phone is offline | The card says it needs a connection | 4 |
| App Store privacy answers | Recheck when the phone side ships: a chat id is collected through Telegram, on the visitor's own choice | 4 |

## Phases

One phase per branch. Commands seen in `apps/web/package.json`: `pnpm check-types`, `pnpm test`,
`pnpm db:generate`, `pnpm db:baseline`, `pnpm db:baseline:check`. Phone: `pnpm check-types`,
`pnpm test` in `apps/mobile`. Go: `go vet ./... && go test ./...`, built with Go 1.23. Docs:
`node apps/docs/scripts/code-refs.mjs`, `pnpm build` in `apps/docs`.

**Testing without Telegram.** A small local program stands in for the Bot API (`getMe`,
`getUpdates`, `sendMessage`, `editMessageText`, `answerCallbackQuery`) and records what it gets.
`TELEGRAM_BOT_API_URL` points both the Go server and the web sender at it. Made-up updates are
queued in it for the Go server to read. Two existing senders ignore that setting (the send-photo
route, by its own option, and the three files that use the Telegram package); the new code uses
neither. Scratch database, never the shared dev one.

| Phase | Size (rough) | New tables | New screens |
| --- | --- | --- | --- |
| 0 Groundwork | About 14 files: web 10, shared 2, docs 2 | 2 | 0 |
| 2B The form | About 9 web files | 0 | 1 card, 1 button on the form |
| 1 Bot, web side | About 16 web files | 0 | 0 |
| 1B Go server | About 6 Go files, 1 new app on the server | 0 | 0 |
| 2 Web screens | About 12 web files | 0 | Opt-in, waiting, connected, ended; the chat switch |
| 4 Phone | About 12 phone files; an app release | 0 | The card and its states; a chat reader |
| 5 Switch on | Docs and plan files; Kyle's steps | 0 | 0 |

### Phase 0: groundwork, no behaviour change

- [ ] The two tables, migration, baseline, `WIPE_TABLES`, the backup-list test
- [ ] `lib/telegram-send.ts`: the pass (D8). Without one a demo answers exactly as today. Extend
      `lib/telegramBoundary.test.ts`: no pass, no fetch; still one `fetch` in the file. Correct
      the test title that says four files (F15)
- [ ] On a demo, `save-message`, `link-patient` and `get-intake-url` refuse as `new-thread` does
      (F18). Nothing calls them there today
- [ ] `lib/demo/telegram/`: pure rules with unit tests: tokens and keys, states, limits (D15),
      the number buttons, the language mapping, and `texts.ts` with all eight languages from the
      texts file
- [ ] `lib/demo/telegram/end.ts`: the ending (D13) with a fake sender: the id is gone before any
      send; a failed send changes nothing
- [ ] `lib/demo/reset.ts`: end every link before a reset and before a "clean" skip
- [ ] `packages/shared/src/demo/`: types and `demo.ownTelegram`; draft section 9 of the contract

**Done when:** `pnpm test` and `pnpm check-types` pass in `apps/web` with the same failures as
before; a local demo answers as before for `send-text`, `/api/org/profile` and `/api/demo/reset`;
`pnpm db:baseline:check` passes.

### Phase 2B: try the patient form (web; needs no bot)

Can ship first (Q15). Depends on nothing in Phase 0.

- [x] `app/api/demo/intake/route.ts`: a patient, a chat row and a form token under a made-up id,
      using the product's helpers in `lib/telegram-db-helpers.ts`; limits (D15); marks the write
- [x] `components/demo/DemoPatientSideCard.tsx` on `components/patient-dashboard/DashboardView.tsx`
- [x] The form page on a demo: the note, **Fill with sample data**
      (`lib/demo/intakeSamples.ts`, a few made-up people per language), the after-sending line
- [x] The agreement window says "demo" on a demo
- [x] Check on the live demo's database that the patient list's notification trigger exists (F9):
  it does (`patients_notify_trigger`, read on the server 15 Dec 2026)
- [x] Browser pass, light and dark, phone width, one right-to-left language
- [x] `docs/features/demo-telegram-testing.md` started

Built 15 Dec 2026 on branch `feat/demo-intake-form`, on a local demo; not merged, not deployed.
What was settled while building:

- The agreement window has four required boxes. After **Fill with sample data** they start
  ticked and the window says why, so the count stays at three clicks. Filled by hand, each box is
  ticked by hand as in the product.
- The form link of a form-only patient works for one day (the product's links: 100 years).
- The card remembers the form it opened ("Open it again", **Open another patient form**) and
  stays closed for the browser tab once closed.
- The contract has a section 9 for the route (`demo-mode-contract.md`); Phase 0 adds the
  Telegram part to it.
- The demo's own routes are listed in `DEMO_ONLY_ROUTES` (`lib/demo/policy.ts`), with a test that
  each answers 404 off a demo first. Phase 1's routes join that list.

**Done when:** on a demo, three clicks after **Open the patient form** a new patient with sample
data is on the dashboard without a reload, and the bell shows "New patient registration". On a
server that is not a demo the form page and the dashboard look exactly as before.

### Phase 1: the bot, web side, dark

- [ ] `telegram/link`, `telegram/messages`, `telegram/inbound` route files (Data model)
- [ ] `lib/demo/telegram/inbound.ts`: every decision for an update (Flows)
- [ ] `lib/demo/telegram/patient.ts`: the patient, chat row and form token for a linked visitor;
      the thank-you through the pass (D10)
- [ ] `lib/demo/telegram/archive.ts` (D14): the first caller of the chat's archive helper
- [ ] The timers: a once-a-minute check from `app/api/health/route.ts` on a demo only
- [ ] The log test (D11), and a test that each visitor route answers 404 with another key
- [ ] End-to-end script against the stand-in, posting to `inbound` as the Go server would
- [ ] Read a phone's sync stream before and after a link: no new operations (F25)

**Done when:** on a local demo, the script connects, chats both ways, and runs every ending in
the table; after each, `chat_id` is empty before the stand-in receives the last message; two
keys never see each other's rows.

### Phase 1B: the Go server's demo mode, and its app (dark)

- [ ] `apps/notifications-server/demo.go`: the one handler (D6), the reduced body, three tries,
      one log line without chat id; `demo_test.go`
- [ ] `config.go`, `main.go`: `DEMO_MODE`; refuse forbidden settings; allow button taps and
      block notices in the update list
- [ ] Registry entry and the starter `docker-compose.yaml` comment; proposed `CLAUDE.md` text in
      the changes file
- [ ] `go vet ./... && go test ./...`; the whole path against the stand-in with the real Go binary
- [ ] With Kyle's word: create the app on the demo server without a token; read `/health`;
      measure memory

**Done when:** the Go binary with `DEMO_MODE=true` and the stand-in drives the Phase 1 script end
to end, its log holds no chat id, and it never calls storage or a product route. On the server
the new app reports healthy with `patient_bot: not_configured`.

### Phase 2: web screens (dark until the token is set)

- [ ] The card's part B states, the opt-in, the QR code (`qrcode` is already in the app)
- [ ] `components/patient-chart/PatientViewModel.tsx`: Messages section for a visitor's patient
      (owner, others), and the line that replaces `TelegramLinkCodeCard` on a demo (F19)
- [ ] One function for the chat screen's addresses, used by `useMessageLoading.ts` and
      `useMessageHandling.ts`; asking every 2 seconds in place of `useRealtimeMessages.ts` for
      the private chat
- [ ] Disconnect asks Archive or Delete; sign-out ends the link first
- [ ] Browser pass, light and dark, every state, two browsers side by side

**Done when:** on a local demo with the stand-in, two browsers each connect a made-up chat; each
sees only its own chat; Archive puts the patient under Discharged with the conversation readable
in both browsers.

### Phase 4: phone (needs an app release)

- [ ] The card on `PatientDashboardScreenView.tsx`, driven by `demo.ownTelegram`; the form opens
      in the browser
- [ ] The key in secure storage; a reader hook beside `useTelegramMessageLoading.ts` that asks
      the API every 2 seconds; sending through the new route
- [ ] `TelegramMessagingContainer.tsx`: owner's chat, others' note; `TelegramLinkCode.tsx`
      replaced by the one line on a demo
- [ ] `services/DemoService.ts` (`leaveDemo`) and sign-out end the link first
- [ ] `pnpm check-types`, `pnpm test`; simulator and a real iPhone; the review-notes template

**Done when:** on a real iPhone against a test demo, **Open Telegram** leads to a connected
patient on the dashboard and a chat that shows a Telegram message within about five seconds.

### Phase 5: switch on, together

- [ ] Rewrite the reversed lines (F1, F2): `demo-mode-plan.md`, `demo-mode-contract.md` (section 4
      and a new section 9), and `docs/features/demo-telegram-claude-md-changes.md` for Kyle
- [ ] Public docs, only now: a page on the demo's patient side and its bot (what is kept, when
      the id is removed, what archive does, the offline-phone limit) under
      `apps/docs/content/docs/about/`; a line in `services/web.mdx` and `services/telegram-bot.mdx`
      on `DEMO_MODE` for the bot app; a line in `publishing/store-review.mdx` that Telegram is
      optional
- [ ] The testing doc finished: automatic checks, then the list for a person with Telegram
- [ ] Kyle's steps, then the checks

**Kyle's steps (about ten minutes):**

1. In Telegram, open @BotFather, send `/newbot`. Name: "Firstline Demo Bot". Username: any free
   one ending in `bot`.
2. `/setjoingroups`, pick the bot, **Disable**.
3. `/setdescription`: "The bot of the Firstline demo. Connect only from the demo. Text only."
4. `/setabouttext`: "Firstline demo bot. Not for real medical questions."
5. `/setcommands`: `stop - End the connection and delete my data from the demo`.
6. In Coolify, paste the token into `TELEGRAM_BOT_TOKEN` of the **web** app and of the **bot**
   app. Not into chat, not into the repository, not into a note.
7. Restart both apps, or say go and it is done for you (Q11).

**Checks after:** `/api/health` answers 200; `/api/org/profile` has `"ownTelegram":true`; the bot
app's `/health` shows `patient_bot: ok`; the nightly task run by hand answers 200; still no
scheduled dumps and no statement logging (F26).

**Turning it off:** run the nightly call by hand (it ends every link and tells them), then empty
the token in both apps and restart.

**Only a person with a real Telegram account can check:** the QR code and button open the bot
with Start; the number buttons; the form link opening from Telegram; a message each way and how
long it takes; a photo sent to the bot; `/stop`; a block; waiting out the 30 minutes and the 10;
Archive and Delete from Telegram; the notice after the nightly call; the eight languages as they
look in Telegram, above all the right-to-left ones; that the bot can't be added to a group.

**Done when:** on the live demo, from a browser and from the store build of the app, each with
its own Telegram account: each visitor sees only their own chat; a message shows within about two
seconds on the web; after **Delete** `chat_id` is empty and both tables hold no row for that
visitor; after **Archive** the patient is under Discharged.

### Later

- A code the connected person can give a colleague, so a group can work one case (Q16).
- An event stream in place of asking every 2 seconds.
- The staff bot in the demo.
- Prescription and call links delivered to a connected visitor.
- Canned replies in the seeded chats (demo plan, Phase 4) are separate and still wanted.

## Decisions from Kyle

All dated 15 Dec 2026.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | A real bot changes "nothing leaves the demo". Go ahead? | Yes, as an opt-in: "private by default if possible would be good with an opt in to get the 'real bot' experience". Researchers: "No separate space; researchers use the public demo and opt in like anyone else" (D2) |
| Q2 | Which program receives the bot's messages? | "The Go notifications server as its own app. Closer to what organizations run" (D6, D7) |
| Q3 | A Connect tap before anything is kept? | "The tap, plus a 2-digit number that must match in Telegram and in the demo" (D9) |
| Q4 | When does a connection end by itself? | 30 minutes after the last message |
| Q5 | Remove the messages from the visitor's Telegram too? | No. Tell them how to delete the chat |
| Q6 | How many connected at once? | 20 |
| Q7 | Where does the entry sit? | On the patient dashboard, through the real form: "A patient is created after they complete the intake form." With one-click sample data, or filled by hand (D1, Phase 2B) |
| Q8 | The "deleted" message | The shorter text, and a choice with a time limit: "gives them n time/minutes to archive their text, and if they don't then the text is deleted". Archive means: "keep in permeance but nullify out their telegram Id so others can't text them. That may go against the architecture though and if that's the case that's ok." (D13; how long is Q14) |
| Q9 | Languages of the bot's texts | The eight the patient messages use. "It can be rough as this is just a prototype" (D17) |
| Q10 | The old `TELEGRAM_BOT_TOKEN` value on the demo | Void: the setting is empty (F21). The new bot is named "Firstline Demo Bot" |
| Q11 | The redeploy | Ask right before. "You can get everything going and then I can go in coolify and get it working" |
| Q12 | Phone now or later? | "Web and phone together. One announcement" (D18) |
| Q13 | The staff bot in the demo too? | Not now. "The staff bot is mainly for orgs that are not comfortable with a centrally hosted push notifications setup. Since this is mine I am fine with that." And a wish: "Everyone whom uses the demo app should not get push notifications from randoms messaging the patient telegram bot", while still showing that push works (Q17) |

## Open questions

Board: `demo-telegram`, round 2. Every question has a default, so work is not blocked.

| # | Question | Recommended default |
| --- | --- | --- |
| Q14 | What does Archive keep, and for how long? | The patient and conversation through the product's own archive, readable by every visitor, until the next reset (shape i). Not for good |
| Q15 | May a visitor try the patient form without Telegram, and may that part go live first? | Yes to both: on the web as soon as it is built |
| Q16 | Who can see what a connected visitor creates? | The patient: everyone, like any demo patient. The chat: only that visitor |
| Q17 | How does the demo show that push notifications work? | Only the phone that connected its own Telegram gets a push, for its own chat. Nobody gets one for anyone else's messages. Not designed yet: today the demo app asks for no push permission at all, and the demo server has no push keys. It becomes its own phase after the phone's chat reader, with its own recon |

## Rules for agents working on this

- pnpm only. Conventional Commits, body lines at most 100 characters. One phase per branch. Rebase
  on `main` before each phase.
- Every demo check goes through `isDemo()`. No hostname checks.
- A real chat id exists in `demo_telegram_links.chat_id` and in memory, nowhere else: not in
  `patients`, `telegram_threads`, a form token, a route address, a query string, a log line or an
  error message.
- Real sends go through `callTelegramBotApi()` with a pass. Nothing else names the Bot API.
- The Go server in demo mode sends nothing and decides nothing.
- The demo bot sends only texts from `lib/demo/telegram/texts.ts` and the product's fixed
  thank-you. Never text from a setting or from another visitor.
- Remove the id first, then tell. Never store a message to send later.
- A text that says what was removed or kept changes only together with the code that does it,
  in all eight languages.
- Nothing about this goes into the sync rules or the phone's schema.
- Migrations are generated; don't hard-code a number.
- No token, no real chat id and no real username in the repository, in tests or in screenshots.
  Use short, obviously made-up values.
- Public docs only in Phase 5. After moving or renaming a file the docs quote, run
  `node apps/docs/scripts/code-refs.mjs`.
- `CLAUDE.md` edits go into `docs/features/demo-telegram-claude-md-changes.md` for Kyle.
- Add new edge cases to the tables above in the same PR.

## Coordinating with

- **Demo plan** (`demo-mode-plan.md`): its lines in F1 are rewritten in Phase 5, not before. Its
  rule on sync rules and the phone's schema stays. Its Phase 4 role entry is not needed here (F8).
  Its Q15 (send-photo and `TELEGRAM_BOT_API_URL`) is not touched.
- **Account deletion** (`origin/docs/account-deletion-plan`): the same order of work (read into
  memory, erase, then tell) and the same timer on the health check; whichever lands first adds
  the hook. Its table list gains the two new tables ("no reference to a user").
- **Sign-in hardening** (`fix-mobile-auth`, not merged): this plan changes no token and no
  sign-in code (D5).
- **`fix-proxy-static-files`** (not merged): the new routes take JSON and need no entry there;
  run its `proxy.uploads.test.ts` after the merge.
- **Staff bot** (on `main`): untouched. Demo mode refuses to start with a staff bot token.
- **Docs screenshots** use the seeded form token (F12); Phase 2B leaves it alone.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Groundwork | Not started |
| 2B The patient form | Built on `feat/demo-intake-form` (15 Dec 2026), checked on a local demo; waits for review, merge and a look on the deployed demo ([testing](./demo-telegram-testing.md)) |
| 1 Bot, web side | Not started |
| 1B Go server and its app | Not started; the app needs Kyle's word |
| 2 Web screens | Not started |
| 3 Remove from Telegram too | Dropped (Q5) |
| 4 Phone | Not started; needs an app release |
| 5 Switch on | Needs Kyle's bot and his go |

Next task: Kyle answers Q14 to Q16, and looks at Phase 2B (the three clicks on the form; the
"only a person can check" list in the testing file). Phase 0 can start meanwhile; only Phase 1's
archive step waits for Q14.
