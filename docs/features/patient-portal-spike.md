# Patient portal: spike

Status: spike only. Nothing here is built into the apps. Experiments are in
[`spikes/patient-portal/`](../../spikes/patient-portal/README.md); prototype screens are on branch
`patient-portal-prototype` (route `/portal-prototype`, made-up data). Questions for Kyle are on the
survey board `patient-portal`.

Read on `main` at c7caf1dd. Paths are from `apps/web/` unless they start with `apps/`, `packages/`
or `docs/`.

## Goal

Patients and their care team can talk on a web page served by the organization's own server (the
portal), instead of in a Telegram chat. Telegram stays as the patient's proof of identity when
signing in and as a doorbell ("there's something new"). An admin turns this on per mission;
missions that keep Telegram work as today.

## Why

- Many health regulators and data-protection authorities don't accept consumer messengers for
  patient data. Germany's data-protection authorities ask messengers used in hospitals for
  end-to-end encryption and no use of metadata by the platform, and say popular private
  messengers largely fail that (DSK statement of 29 April 2021, *Technische
  Datenschutzanforderungen an Messenger-Dienste im Krankenhausbereich*); NHS England asks staff
  to use only apps their organization approved and to keep the record outside the messenger
  (NHS England Digital, *Texting, emailing and messaging patients and service users*).
- Our own docs already say what this means for Firstline: "Telegram keeps the chats on its
  servers; bot chats aren't end-to-end encrypted" and "Telegram is the only way to reach patients
  remotely" (`apps/docs/content/docs/leadership/data-and-privacy.mdx`, `status-and-limits.mdx`).
- The staff bot already uses Telegram as "only the doorbell" with no patient information by
  default (`docs/features/staff-bot-plan.md`). The portal applies the same idea to patients.
- The portal is not end-to-end encrypted either. What changes is that no outside company carries
  or stores the messages: they go over HTTPS between the patient and the organization's server.
  Whether that is enough is for each organization's data-protection officer to judge; the docs
  should say exactly that and claim nothing more.

## Findings

| # | Finding | Where | Consequence |
|---|---|---|---|
| F1 | Every web send of patient content goes through `lib/telegram-send.ts` (`callTelegramBotApi`, `sendTelegramText`); callers: `send-text`, `send-photo`, `send-audio`, the prescription send and `lib/rx-cancellation.ts`. Three older senders call Telegram directly: `telegram-thread/new-thread`, `utils/telegram/signupConfirmation.ts`, `utils/telegram/sendPatientDeletionMessage.ts`. The Go bot sends the follow-up cron, the `/url` intake link and link-code replies. | `lib/telegram-send.ts`, `apps/notifications-server/cron.go`, `handlers.go`, `main.go` | One seam ("deliver to patient") can pick Telegram or portal. The three direct senders and the Go senders must be moved onto it or taught the mode. |
| F2 | Messages are saved by `addMessageToThread` into `telegram_messages` **and** the thread's JSON list; a trigger on `telegram_threads` drives the web chart's live updates. The web chart reads the JSON list; the phone reads `telegram_messages` through sync. | `lib/telegram-db-helpers.ts`, `db/migrations/add_telegram_realtime_trigger.sql`, `GET /api/telegram-thread/{id}/get` | Portal messages can live in the same tables: the chart, the phone, live updates, translation and staff notices work with no client change (spike 003). |
| F3 | The JSON list was appended by read-then-write, so messages saved at the same moment were lost from what the web chart shows (11 rows vs 3-4 list entries in spike 003). | `addMessageToThread` | Fixed on branch `fix-telegram-json-append`. The portal makes simultaneous writes more common, so it depends on that fix. |
| F4 | The phone sends patient messages through the same web routes (`useTelegramMessageSending`). | `apps/mobile/src/components/patient-chart/messaging/` | Choosing the channel on the server needs no app release. Only the phone's labels ("Telegram") would be out of date. |
| F5 | `missions` and `telegram_messages` sync to phones. | `apps/powersync-server/config/sync-rules.yaml` | Keep portal settings and per-message portal facts (read receipts, sent from) in new tables read through the API, not new columns on synced tables. |
| F6 | A patient belongs to at most one mission (`patients.mission_id`, nullable). | `db/schema/patients.ts` | The mode follows the patient's mission; patients with no mission need an organization default. Moving a patient moves them between modes. |
| F7 | One Telegram chat links to one patient today; the family plan (one chat, several children) is written but not built. | `docs/features/telegram-family-rollout-plan.md`, `multi-patient-one-telegram.md` | v1 portal: one patient per sign-in. Guardians wait for that plan. |
| F8 | Staff already approve sign-ins in Telegram (number shown on screen, Yes/No in the bot). | `lib/confirmations/signIn.ts`, `app/api/auth/2fa/telegram/*` | The portal's "another device" sign-in can reuse that pattern and its texts. |
| F9 | Patient-facing pages exist (`/telegram-patient/{token}`, intake form) with org colors, 8 languages, 4 of them right-to-left. | `app/telegram-patient/`, `components/telegram-patient/` | The portal reuses their layout (`OrgBrandStyle`, `PatientFooter`) and translation approach, and must work right-to-left. |
| F10 | Beta features are switched in the admin dashboard (`org_feature_flags`). A `patient_consents` table exists. | `lib/betaFeatures.ts`, `db/schema/organization.ts` | The portal starts as a beta feature; agreeing to the portal's terms can be a consent row. |
| F11 | A demo server refuses or simulates every outside send in its sender, and new tables must be listed for the nightly reset. | root `CLAUDE.md`, `lib/demo/` | Portal routes and tables need demo rules from the first phase. |

## Spike results

| # | Question | Verdict |
|---|---|---|
| 001 | Sign in with only the Telegram chat as proof: a one-time link from the bot, or a 6-digit code on another device approved in the bot | Validated (17 checks: single use under a 20-way race, expiry, revocation, hashes only, idle and absolute session limits, sign out everywhere, code guessing paused) |
| 002 | Trust Telegram's signed hand-offs (Mini App, Login URL button) | Validated, not recommended for v1: the Mini App runs inside Telegram's app; the others need BotFather setup per install. The spike caught a wrong field rule in our first check. |
| 003 | Portal messages in the existing chat storage, without Telegram | Validated; found F3 |

Not verified: anything against a real Telegram bot (link previews, button rendering), and how the
pages behave on a slow mission network.

## Proposed shape

| # | Decision | Why |
|---|---|---|
| D1 | **Three modes per mission**: Telegram chat (today), Portal (Telegram only rings the bell), Patient chooses. Patients without a mission follow an organization default (Telegram). | Admins who prefer Telegram keep it; nothing changes until someone switches. |
| D2 | **Sign-in without passwords**: (A) a one-time link in a bot button (10 min, once, landing page needs a tap); (B) on another device, a code on screen typed to the bot, then Yes/No. | Patients already have the bot chat; nothing to remember; works on low-literacy phones. |
| D3 | **The doorbell carries no content**: "New message from your clinic. Open the portal." No names, no text, no links that sign in by themselves. | What leaves the server is only that something happened. |
| D4 | **One message store**: portal messages go into `telegram_threads` / `telegram_messages` through one `deliverToPatient()` seam that picks the channel. | Charts, phone, live updates, translation and staff notices keep working (F2, F4). |
| D5 | **New tables only for portal facts**: `portal_sessions`, `portal_signin_links`, `portal_pairings`, `mission_patient_channel` (mode per mission), `portal_message_meta` (sent from portal, seen at). | Synced tables stay as they are (F5). |
| D6 | **Telegram messages from a portal patient are kept** in the chart and answered with "This clinic now uses the portal" and a button. | The message already went through Telegram; dropping it could lose something clinical. |
| D7 | **Behind a beta switch first**, then per mission. | Same path as other new areas (F10). |
| D8 | **Not in v1**: guardians with several children (F7), patients without Telegram, Mini App, web push. | Each needs its own decision; web push could later replace the doorbell. |

Rejected for now: Telegram's Mini App (the portal would run inside Telegram's app), "Log in with
Telegram" (OpenID setup per install), passwords for patients (forgotten, shared, reset by staff).

## What changes for whom

- **Patient** (portal mode): opens the portal from a button in the bot chat, or with a code on a
  laptop. Sees messages, documents (prescriptions with access code, care plan), video-call Join
  buttons, their details. Telegram only says when something is new.
- **Staff**: no new screen. The chart's message panel shows a "Portal" badge and says where the
  message goes. Prescriptions and call invites land in the portal instead of Telegram.
- **Admin**: a mission setting "How this mission talks with patients", the notice wording choice,
  and a button to invite the mission's current Telegram patients to the portal.

## Edge cases (first list)

| Case | Handling |
|---|---|
| Patient moves to a mission with another mode | Next message uses the new mode; portal sessions end when leaving portal mode; the chart keeps both histories. |
| Link opened by Telegram's preview or a forwarded link | Button links aren't previewed; landing needs a tap; a link works once and only for 10 minutes. |
| Phishing for the "another device" code | Bot shows the device name and "only say Yes if you are in front of that screen now"; 5-minute codes; one pending pairing per chat. |
| Shared or clinic tablet | 30-minute idle sign-out, a big Sign out button, "sign out everywhere" from the phone. |
| Patient blocked the bot or lost Telegram | No doorbell; the portal still works while signed in; staff see "notice not delivered" and can relink with a link code. |
| Patient deleted | Sessions end, links revoked, the farewell message follows the mode. |
| Demo server | Portal pages work with made-up patients; the doorbell is simulated like every other send. |
| Right-to-left languages | Every portal screen mirrored; prototype includes Arabic. |

## Rough phases (to be planned properly after the questions)

0. Merge `fix-telegram-json-append`. Add `deliverToPatient()` and move every patient sender onto
   it, Telegram only (no behaviour change).
1. Tables, beta switch, mission setting, sign-in (link + code), sessions. Portal pages: messages.
2. Documents, prescriptions, call invites in the portal; staff badge; bot "use the portal" reply.
3. Invite existing patients; docs (data-and-privacy table, admin guide, patient help page).
4. Later: guardians, web push, patients without Telegram.

## Open questions

On the survey board `patient-portal`, each with a default so work isn't blocked.

| # | Question | Default |
|---|---|---|
| Q1 | Ways to sign in | Link from the bot + code for another device |
| Q2 | A second check besides Telegram | None; short sessions instead |
| Q3 | Mission modes offered | Telegram / Portal / Patient chooses |
| Q4 | What the Telegram notice says | Only that something is new, no names |
| Q5 | Telegram messages from a portal patient | Keep in chart and reply with a portal button |
| Q6 | Home screen design | See prototype pictures |
| Q7 | What v1 includes | Messages, documents and prescriptions, call Join |
| Q8 | Patients without Telegram | Not in v1 |
| Q9 | Session length | 30 min idle, 12 h at most |
| Q10 | Portal address | `/portal` on the same server |
| Q11 | Next step | Full phased plan, then build |

## Tracking

| Step | Status |
|---|---|
| Spike experiments 001-003 | Done |
| Prototype screens | Branch `patient-portal-prototype` |
| Kyle's answers | Answered 2026-12-23 |
| Plan and work order | `docs/features/patient-portal/` |

Next task: the plan folder `docs/features/patient-portal/` (README → Work order).
