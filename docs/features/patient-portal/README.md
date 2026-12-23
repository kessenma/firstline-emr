# Patient portal: plan

Status: planned, nothing built. Spike: `docs/features/patient-portal-spike.md` (findings F1-F11,
experiments in `spikes/patient-portal/README.md`). Prototype screens: branch
`patient-portal-prototype` (route `/portal-prototype`, made-up data, not merged). Kyle answered the
spike's questions on 2026-12-23; round 2 is in `questions.md` and on the survey board
`patient-portal-round2`.

Read on branch `patient-portal` at 1f533567 (= `main` fe64de1e plus the spike). Paths are from the
repository root.

How to use this folder:

| File | For |
|---|---|
| `README.md` (this) | The design: findings, decisions, data model, flows, screens, edge cases, work order, tracking |
| `agents.md` | How the lead and workers split the work, single-writer files, checks, stop rules, the package brief |
| `contract.md` | What packages must agree on: routes and types, tables, the `deliverToPatient()` seam, the cookie, texts |
| `docs.md` | The docs site work: rules, which package writes which page, every existing page that mentions Telegram, in-app help links |
| `phases/` | One file per phase, sized for one worker run each |
| `questions.md` | Kyle's round-1 answers word for word, round-2 questions with defaults |
| `testing.md` | Where to test, automatic checks per phase, what only a person can check |
| `log.md` | Handoff notes, newest at the bottom |
| `claude-md-changes.md` | Proposed edits to the root `CLAUDE.md` (agents never edit it) |

## Goal

Patients and their care team talk on a page served by the organization's own server (`/portal`)
instead of in a Telegram chat. Telegram stays only as the patient's proof of identity and as a
doorbell ("there's something new"). Patients can also read their chart and fix parts of it; every
change they make is recorded the same way as a staff member's. An admin turns the portal on per
mission; missions that keep Telegram work as today.

## Why this is needed

- Many regulators don't accept consumer messengers for patient data (spike, "Why"). Firstline's own
  docs say Telegram keeps the chats on its servers and bot chats aren't end-to-end encrypted
  (`apps/docs/content/docs/leadership/data-and-privacy.mdx`).
- Telegram is the only way to reach patients remotely today
  (`apps/docs/content/docs/leadership/status-and-limits.mdx`,
  `apps/docs/content/docs/leadership/how-patients-reach-you.mdx`).
- Kyle: "this is the impetus for building out this feature" (Q3 note), and "I know I need this"
  (Q11 note).

## Outcome we want

- A mission set to **Portal**: staff write in the chart as today; the patient reads and answers at
  `/portal`; Telegram gets only a short notice, and only when the patient isn't already looking.
- A patient signs in with Telegram alone: a one-time link from the bot, or a 6-digit code shown on
  another device and approved in the bot. No passwords, no PIN, no date of birth.
- The portal opens in the patient's language, can switch language, and works right to left.
- The patient sees messages, prescriptions, visit summaries, the intake form, their details,
  allergies, medicines and problems, and can change their details, allergies and medicines.
- Nothing changes on a server until an admin switches a mission (D19); on `main` within the
  36-hour window.

## Non-goals (v1)

- Patients without Telegram, SMS or e-mail codes, other messengers (Q8).
- Guardians with several children on one sign-in (spike F7).
- Telegram's Mini App, "Log in with Telegram", web push (spike D8).
- A second sign-in factor (Q2).
- Sending PDFs or other files to patients (no such send exists today, F26).
- A separate subdomain for the portal (Q10: "for now, just a route works").
- The chart change record on phones (web chart only in v1).

## Findings that shape the plan

F1-F11 come from the spike; F1 is corrected by F12. New findings start at F12.

| # | Finding | Where | Consequence |
|---|---|---|---|
| F1 | Web sends of patient content go through `apps/web/lib/telegram-send.ts` (`callTelegramBotApi`, `sendTelegramText`). Five call sites: `send-text`, `send-photo`, `send-audio`, the prescription send and `apps/web/lib/rx-cancellation.ts`. Three older senders use the `node-telegram-bot-api` package (new-thread, signup confirmation, deletion message). The Go bot sends `/url` and link-code replies | `apps/web/lib/telegram-send.ts`, `apps/web/lib/telegramBoundary.test.ts`, `apps/notifications-server/handlers.go`, `apps/notifications-server/main.go` | One seam, `deliverToPatient()`, for the five content senders. The other senders send fixed texts, not patient content (F27) |
| F2 | `addMessageToThread` writes `telegram_messages` and the thread's JSON list; a trigger drives the web chart's live updates | `apps/web/lib/telegram-db-helpers.ts` | Portal messages use the same store: chart, phone, live updates, translation and staff notices keep working (D5) |
| F3 | Lost-message race in the JSON list | `addMessageToThread` | Fixed on `main` (fe64de1e). `update-translations` still rewrites the whole list (F28) |
| F4 | The phone sends patient messages through the same web routes | `apps/mobile/src/components/patient-chart/messaging/` | The server picks the channel; no app release needed for sending |
| F5 | `missions`, `patients` and `telegram_messages` sync to phones | `apps/powersync-server/config/sync-rules.yaml` | New facts go in new tables read through the API (D6) |
| F6 | A patient belongs to at most one mission (`patients.mission_id`) | `apps/web/db/schema/patients.ts` | Mode follows the mission; patients without one follow an organization default |
| F7 | One Telegram chat links to one patient | `docs/features/multi-patient-one-telegram.md` | One patient per sign-in in v1 |
| F8 | Staff approve sign-ins in their bot (number shown, Yes/No) | `apps/web/lib/confirmations/signIn.ts`, `apps/web/lib/confirmations/rules.ts` | Pairing reuses the pattern and `deviceLabel`-style wording |
| F9 | Patient pages exist with org colors, 8 languages, 4 right to left | `apps/web/components/telegram-patient/`, `apps/web/components/org/OrgBrandStyle.tsx`, `apps/web/components/org/PatientFooter.tsx` | The portal reuses that frame |
| F10 | Beta switches live in `org_feature_flags`; registry in shared | `apps/web/lib/betaFeatures.ts`, `packages/shared/src/beta-features/index.ts` | Not used: Kyle wants no beta switch for the portal; the mission setting is the switch (D19) |
| F11 | Demo servers refuse or simulate outside sends in the sender; new tables must be in the reset lists | root `CLAUDE.md`, `apps/web/lib/demo/resetPlan.ts` | Demo rules from the first table on |
| F12 | The Go follow-up cron is built but never started: `NewFollowUpCron` has no caller | `apps/notifications-server/cron.go`, `apps/notifications-server/main.go` | Nothing to move today. If someone starts it later it must ask the channel first (edge case table) |
| F13 | The patient bot ignores button taps: `messageHandler` returns when `update.Message` is nil. The staff bot relays taps to the web (`handleCallback` → `/api/staff-bot/internal/confirm`) | `apps/notifications-server/main.go`, `apps/notifications-server/staffbot.go` | The patient bot needs the same relay for Yes/No and "Open my portal" (Phase 3) |
| F14 | Link codes are 6 characters from an alphabet that includes the digits 2-9 (`linkCodeRegex`); a 6-digit pairing code can match it | `apps/notifications-server/main.go`, `apps/web/lib/telegram-db-helpers.ts` | The bot checks pairing codes first, then link codes (D23) |
| F15 | How chart edits are recorded today: notes keep a full edit trail (`note_edits`: editor, role, snapshot; shown by `NoteContributors`); list rows (problems, allergies, medicines…) keep who first recorded them (`source`, `recorded_by_id`, `recorded_by_name`) and `updated_at`, and are never deleted (`entered_in_error`), but an edit records neither who nor what changed (`updateListItem`); edits to patient details (`PATCH /api/patient/{id}`) leave no record; `chart_access_log` records opens and exports, not edits | `apps/web/db/schema/notes.ts`, `apps/web/db/schema/patientListItems.ts`, `apps/web/lib/clinical/listItems.ts`, `apps/web/app/api/patient/[id]/route.ts`, `apps/web/db/schema/chartAccess.ts`, `apps/web/components/patient-chart/PatientNotes/NoteContributors.tsx` | "Logged the same way as staff" has no single mechanism to reuse for details and lists. Plan: one change record written by the shared write helpers for staff and patients alike (D13, round-2 R2-Q2) |
| F16 | `list_item_source` already has `patient` (the intake form writes it) | `apps/web/db/schema/patientListItems.ts` | Patient-added allergies and medicines use it; no enum change |
| F17 | A prescription's access code is stored only as a salted hash; the plain code exists only in the chat message | `apps/web/db/schema/patients.ts` (`rx_order_access`), `apps/web/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route.ts` | The prototype's "Show access code" can't read it back. The portal shows the prescription to the signed-in patient directly (D22) |
| F18 | "This server knocks, the web app works": the Go server already POSTs a web tick route on a timer | `apps/notifications-server/autosend.go`, `apps/web/lib/fhir/autosend/api.ts` | The doorbell timer uses the same pattern (D21) |
| F19 | Staff-side noise control exists: one notice per thread per person until they open it, again after 60 minutes | `apps/web/lib/notifications/patientMessageNotices.ts` | The doorbell follows the same idea for patients (D9) |
| F20 | Patient languages: `PATIENT_LANGUAGES`, `toPatientLanguage`, `RTL_LANGUAGES`, `LANGUAGE_TAGS`; `patients.language` is free text (varchar 100) set by the intake form | `packages/shared/src/org/types.ts`, `apps/web/db/schema/patients.ts`, `packages/shared/src/constants/languages.ts` | The portal maps the stored value with `toPatientLanguage` (unknown → English) and never overwrites an unknown value unless the patient picks "from now on" |
| F21 | Public pages are a prefix allow-list in `proxy.ts`: a plain `/portal` entry would also open `/portal-prototype` and any `/portalX`. Upload routes must be left out of the proxy matcher (`proxy.uploads.test.ts`) | `apps/web/proxy.ts`, `apps/web/proxy.uploads.test.ts`, `apps/web/components/org/patientRoutes.ts` | Public entries `/portal/…` plus the exact `/portal`; portal upload routes added to the matcher's exclusion list (lead) |
| F22 | Telegram media keys look like `telegram/photos/<chatId>/…` and resolve to their chat in `mediaOwnerFromKey` | `apps/web/lib/storage/mediaAccess.ts`, `apps/notifications-server/storage.go` | Portal uploads use the same prefixes, so staff see them as today; portal reads get their own check (own chat only) |
| F23 | A new patient has no mission until the intake form is sent (it tags the active intake mission) | `apps/web/app/api/telegram-intake-form/[token]/route.ts` | The privacy line in the bot goes in the message after registration, when the mission is known |
| F24 | Video-call invites are plain text sent through `send-text` by the chart's view model | `apps/web/components/patient-chart/videocall/VideoCallViewModel.tsx` | They follow the patient's channel through the seam with no extra work; the portal shows a Join card for them |
| F25 | Patient routes must apply the chart rule (`denyUnlessChartAccess`) | `apps/web/lib/patient/chartAccessDb.ts` | Staff-side portal routes (`/api/patient/{id}/channel`, chart history) use it |
| F26 | No route sends a file (PDF) to a patient; only text, photo and audio | `apps/web/lib/telegram-send.ts` (`TelegramBotMethod`) | v1 Documents = prescriptions, visit summaries, intake answers. The prototype's "Care plan PDF" is not in v1 |
| F27 | Bot texts that aren't patient content: welcome + intake link (`new-thread`), registration confirmations, deletion notice, link-code replies, `/url` | `apps/web/app/api/telegram-thread/new-thread/route.ts`, `apps/web/utils/telegram/` | They stay on Telegram in every mode (they are how the bot works). The guard test lists them by name (D8) |
| F28 | `update-translations` rewrites the whole JSON message list, so a message arriving meanwhile can drop out of the web chart (the phone keeps it) | `apps/web/app/api/telegram-thread/[telegramChatId]/update-translations/route.ts` | Not fixed by this plan; the portal makes it a little more likely. Listed under Tracking → "Come back to" |
| F29 | Patient detail fields: name, date of birth, phone (JSON), e-mail, city, country, language, occupation, plus clinical fields | `apps/web/db/schema/patients.ts` | Patients may change contact fields and language; name and date of birth go through the care team (D12) |
| F30 | Visits are `patient_encounters` (date, class AMB/VR/HH/FLD, reason, recorded by, note) with readings in `patient_observations` | `apps/web/db/schema/encounters.ts`, `apps/web/lib/visits/service.ts` | A patient's "visit summary" is built from these: date, kind, reason, who, readings. The staff `note` field and clinical notes stay hidden (D14) |

## Architecture decisions

| # | Decision | Why / rejected |
|---|---|---|
| D1 | **Three modes per mission**: Telegram chat (today), Portal (Telegram only rings the bell), Patient chooses. Patients without a mission follow an organization default, Telegram unless an admin changes it. Patient chooses: until the patient picks, Telegram | Q3. Nothing changes until someone switches |
| D2 | **Sign-in with Telegram as the only proof**: (A) a one-time link in a bot button, 10 minutes, once, the landing page needs a tap; (B) on another device a 6-digit code, typed to the bot (or a QR that opens the bot with it), then "Yes, it's me" in the bot, 5 minutes | Q1; spike 001 (17 checks) |
| D3 | **No second factor in v1.** No date of birth, no PIN, and no such switch in the admin UI (the prototype's "Ask for date of birth as well" is dropped) | Q2 and his worry about patients forgetting them. Short sessions instead (D16) |
| D4 | **The doorbell carries no message content.** Its text is an admin-chosen boilerplate or an admin's own text, per language, with `{clinic}` the only placeholder; a button "Open my portal" mints a fresh sign-in link when tapped | Q4 "Other". Rejected: a sign-in link inside the doorbell (it would sit in the chat for hours) |
| D5 | **One message store.** Portal and Telegram messages both go into `telegram_threads`/`telegram_messages` through `addMessageToThread`; one seam `deliverToPatient()` picks the channel for every staff send | Spike D4, F2 |
| D6 | **New tables, nothing new on synced tables.** Two writes to existing synced columns are on purpose: a patient's "from now on" language (`patients.language`) and their own detail edits | F5. A column on `missions` or `telegram_messages` would drag sync rules and a phone schema change into the feature |
| D7 | **A Telegram message from a portal patient is kept** in the chart (marked "sent on Telegram") and answered with a fixed text and an "Open my portal" button | Q5 |
| D8 | **Closed loop** (Q5 note): patient routes live under `/api/portal/*` and never reach Telegram; bot-facing routes live under `/api/portal-bot/*` (service key only). For a portal-mode patient only fixed texts go to the Bot API: the doorbell, the portal invite, the mode-change notice, pairing prompts, the sign-in link reply, the "this clinic uses the portal" reply, and the F27 texts. A guard test parses the code (`apps/web/lib/portal/portalBoundary.test.ts`) and a runtime test records every Bot API call for a portal patient | "when using the patient portal I want to make sure we aren't using the telegram endpoints … And keep it close looped" |
| D9 | **Doorbell is presence-aware and batched**: no notice while the patient's portal page was visible in the last 2 minutes or they have already read the reply; several replies make one notice; after a notice, no further notice until the patient opens the portal, or 6 hours pass (flows below) | Q3 note. Same idea as F19 |
| D10 | **Privacy wording**: a short, gentle statement for patients wherever they choose or are moved to the portal, and a "check your country's rules" note for admins in the mission setting with a link to a docs page. No legal claims, no "hacked", no "secure" | Q3 note. Wording rules below |
| D11 | **Chat first** (variant B): the portal opens on the conversation; pending things (a form, a call, a prescription) sit as chips above it. Reuse the prototype's look and components | Q6 |
| D12 | **Patients see their chart and change parts of it**: details (contact fields, language), allergies, current medicines. Name and date of birth: "Ask the care team to change this" (a prefilled message). Changes apply at once, are marked "from patient", and the care team is told. One exception: removing an allergy goes to the care team as a request instead of removing it | Q6 note. Round-2 R2-Q1 confirms the apply-at-once default and the allergy exception |
| D13 | **One chart change record for staff and patients**: new append-only table `chart_changes`, written inside the shared write helpers (list items, patient details), so a staff edit on the web or the phone and a patient edit in the portal land in the same place with the actor named. The web chart shows a History per item and a "from patient" mark | Q6 note + F15. Round-2 R2-Q2 |
| D14 | **v1 content**: messages (text, photos, voice notes, translations), video-call Join, prescriptions, visit summaries (D-F30 facts only), the intake form (opens the existing form), Me (details, devices, notices), My health (allergies, medicines, problems) | Q7 "All of that plus the intake form and visit summaries" |
| D15 | **Language**: the portal and every bot text for the patient use `toPatientLanguage(patients.language)`. A language menu in the header; picking another language asks "Use <language> from now on?" (writes `patients.language`, recorded in `chart_changes`) or "Just for now" (this sign-in only) | Q7 note |
| D16 | **Session length per mission**, set by the admin: idle 30 min and 12 h at most by default, allowed range idle 5-240 min, at most 1-72 h. Every sign-out and expiry text is written for patients and translated | Q9 |
| D17 | **`/portal` on the same server**, its own cookie (`fl_portal`), never the staff session; staff routes never accept it and portal routes never accept the staff session | Q10 |
| D18 | **Not in v1**: SMS and other channels, patients without Telegram, guardians, Mini App, web push, sending files | Q8, spike D8 |
| D19 | **No beta switch; the mission setting is the off switch** (Kyle, 2026-12-23). Every mission, and the organization default for patients without a mission, starts as "Telegram chat (today)" (no settings row = Telegram). Every portal route refuses a patient whose channel isn't portal or chooser, so nothing is reachable on a server until an admin switches a mission. Each phase may go to `main` once its checks pass, as long as that default holds | "It's not like a new medical workflow … This is just a different communication pattern that's relatively easy to test with". Replaces the spike's D7 ("behind a beta switch first") |
| D20 | **The web decides, the bot relays.** Every patient-bot text is built in the web from shared texts; the Go bot only sends what the web returns and relays taps | Same split as the staff bot (F13). Go holds no patient wording to translate |
| D21 | **Doorbell timer: Go knocks, web works.** The Go server POSTs `/api/portal-bot/tick`; the web picks due notices and sends them through `callTelegramBotApi` (the one sender, with its demo guard) | F18. Rejected: a second Telegram sender in Go for notices |
| D22 | **Prescriptions in the portal need no access code**: the signed-in patient sees the prescription and the pharmacy QR directly; the code message still arrives in the chat as today | F17. The session is stronger proof than the code |
| D23 | **Pairing codes are checked before link codes** in the bot, and only for chats linked to a patient who may use the portal; anything else falls through to today's handling unchanged | F14 |
| D24 | **The portal polls** (every 10 s while the page is visible, on focus) instead of a live stream; each poll is also the presence signal | Simpler on slow mission networks; presence for free. Rejected: SSE per patient |
| D25 | **Demo**: the portal works with made-up patients; a demo-only "Open this patient's portal" entry in the staff chart replaces Telegram sign-in there; doorbells are simulated by the sender as every send is | F11. Round-2 R2-Q10 |
| D26 | **Mode changes end portal sessions** when a patient leaves portal mode (mission switched, patient moved, patient picks Telegram, Telegram relinked to another chat, patient deleted) | Spike edge cases |
| D27 | **Notice texts per organization, with a per-mission override**; boilerplates exist in all 8 languages; a custom text is stored per language and an empty language falls back to the boilerplate it was based on | Q4 "Other". Round-2 R2-Q3 |
| D28 | **No Beta marking** anywhere: no Beta badge in the app, no "(beta)" in docs titles, no Beta callout, no entry on the Beta features page | Kyle, 2026-12-23 (D19) |
| D29 | **Docs travel with the code** (Kyle, 2026-12-23: "While we're working on this I also want to ensure we are updating the docs website too correctly"): each package writes the docs pages of what it ships, in the same merge; Phase 11 does the shared pages, screenshots and link checks; in-app help links come from one file and a test fails when their page or anchor is missing | `docs.md` |

## Decisions from Kyle

From the survey board `patient-portal`, answered 2026-12-23. His notes are quoted word for word
in `questions.md`.

| # | Question | Decision | Date |
|---|---|---|---|
| Q1 | Ways to sign in | Link from the bot, plus a code for another device (D2) | 2026-12-23 |
| Q2 | A second check besides Telegram | Nothing else: Telegram plus short sessions. Worried that patients forget a date of birth or PIN (D3) | 2026-12-23 |
| Q3 | Mission modes | Telegram chat / Portal / Patient chooses (D1). Plus: tell admins to check their country's rules, a gentle privacy statement for patients, and Telegram notices when staff reply but not while the patient is in the portal (D9, D10) | 2026-12-23 |
| Q4 | What the notice says | Boilerplate options in a form, editable, with a custom text saved (D4, D27) | 2026-12-23 |
| Q5 | Telegram message from a portal patient | Keep in the chart and reply with a portal button; portal never uses the Telegram endpoints, "close looped" (D7, D8) | 2026-12-23 |
| Q6 | Home screen | B, chat first (D11). New: patients see their chart and can edit it, edits logged like staff edits (D12, D13) | 2026-12-23 |
| Q7 | v1 content | All of it plus the intake form and visit summaries (D14); portal and chat in the patient's language with an easy switch (D15) | 2026-12-23 |
| Q8 | Patients without Telegram | Not in v1; SMS and others later (D18) | 2026-12-23 |
| Q9 | Session length | Admin chooses per mission; translate it properly for patients (D16) | 2026-12-23 |
| Q10 | Address | `/portal` on the same server (D17) | 2026-12-23 |
| Q11 | Next step | Full plan, then build it all and get it onto `main` within his 36 hours (work order) | 2026-12-23 |
| FIX-JSON | Merge the lost-message fix | Merge when ready. Merged to `main` (fe64de1e) | 2026-12-23 |
| Beta (message, not a board question) | Mark the portal Beta? | "I don't think we need to add the 'beta' tag to this feature. It's not like a new medical workflow like the anesthesiologist stuffs I have marked as beta. This is just a different communication pattern that's relatively easy to test with": no beta switch, no Beta marks; the mission setting keeps it off until an admin switches a mission (D19, D28) | 2026-12-23 |

## Data model

New tables only. Exact columns and types: `contract.md` → Tables. One migration, made by the
lead in Phase 1 (next number after `main`'s last; 0093 is the last today, don't hard-code it).
Every table has a primary key (the `powersync` publication is `FOR ALL TABLES` and publishes them
anyway; none goes into the sync rules).

| Table | One row per | Holds | Ends with |
|---|---|---|---|
| `portal_settings` | organization (one row) | default mode for patients without a mission, default session lengths, the org notice choice | never |
| `portal_mission_settings` | mission | mode, session lengths (null = org default), notice override | mission deleted (cascade) |
| `portal_notice_texts` | scope (org or mission) × language | an admin's own notice text | scope deleted |
| `portal_patient_state` | patient | the patient's channel choice (Patient chooses), read marker, last doorbell, doorbell delivery state | patient deleted (cascade) |
| `portal_sessions` | sign-in | token hash, device label, language for this sign-in, idle/absolute expiry, last seen, last visible, end reason | patient deleted; swept 30 days after end |
| `portal_signin_links` | one-time link | token hash, chat, expiry, used/revoked | swept after 1 day |
| `portal_pairings` | code on another device | code, browser secret hash, device label, status, chat, patient | swept after 1 day |
| `portal_code_attempts` | wrong code typed to the bot | chat id, time | swept after 1 day |
| `portal_notices` | outgoing bot notice | kind (doorbell, invite, mode change), due time, batch count, status, Telegram message id, error code | swept 30 days after sent |
| `portal_message_meta` | message of a portal-enabled patient | which way it travelled (portal, Telegram, staff→portal, staff→Telegram) | message deleted (cascade) |
| `chart_changes` | change to a patient's details or list item | actor (staff or patient), via (web, phone, portal, import), target, field changes before/after | patient deleted (cascade); never updated |

Side lists (each phase that adds a table ticks its row):

- [ ] Baseline: `pnpm db:baseline` and `pnpm db:baseline:check` in `apps/web` (Phase 1).
- [ ] Backups: `portal_settings`, `portal_mission_settings`, `portal_notice_texts`,
  `portal_patient_state`, `chart_changes` go in `SERVER_ONLY_BACKUP_TABLES`
  (`apps/web/lib/backup/tables.ts`) with a column map (`apps/web/lib/backup/columnMaps.ts`) and a
  restore-order slot after `patients`/`missions`. Sessions, links, pairings, attempts, notices and
  message meta are never backed up (short-lived or derivable). Not in the shared phone lists
  (`packages/shared/src/admin/types.ts`).
- [ ] Demo reset: all eleven in `WIPE_TABLES` (`apps/web/lib/demo/resetPlan.ts`); the demo seed
  writes portal settings for one mission (Phase 10). Check `SPACE_TABLES` in
  `apps/web/lib/demo/spaces.ts` for `portal_patient_state`, `portal_sessions` and `chart_changes`
  (rows that follow a visitor's copy of a patient) in Phase 10.
- [ ] Delete-patient paths (`apps/web/app/api/patient/[id]/route.ts` DELETE,
  `apps/web/app/api/admin/patients/delete/route.ts`, `apps/web/lib/fhir/api/deletions.ts`): every
  new patient-keyed table cascades, so sessions, links and notices go with the patient. The
  farewell message follows today's path (a fixed text, F27).
- [ ] Export: the chart PDF (`apps/web/lib/export/chartPdf.ts`) and FHIR export stay as they are
  in v1; the change record is not exported (round 2 may change that).
- [ ] Sync rules: none. Confirm with `rg portal_ apps/powersync-server/config/sync-rules.yaml`
  (no hits).

## Flows

### Which channel (one pure function, `decideChannel` in `packages/shared/src/patient-portal/rules.ts`)

```
patient has no Telegram chat                      → none   (staff see "no Telegram link", as today)
mode = mission's mode, or the org default if no mission
  telegram                                        → telegram
  portal                                          → portal
  chooser: patient picked portal                  → portal
  chooser: patient picked telegram / not yet      → telegram
```

### Sign-in A: link from the bot

```
Patient taps "Open my portal" (doorbell, invite) or sends /portal
  → Go bot → POST /api/portal-bot/link {chatId}
  → web: chat linked? channel portal (or chooser)?
      no  → {reply: text "The portal isn't used for your care right now."}
      yes → new link (token hash stored, 10 min, ≤3 live per patient), reply text + URL button
  → bot sends the reply (button, no link preview)
Patient taps the button → GET /portal/open#<token>  (token in the fragment: never sent to the server or logs on GET)
  → page shows clinic name + "Open my portal" button → POST /api/portal/sign-in/link {token}
  → one atomic UPDATE claims the link → session cookie → /portal
  used/expired/revoked → "This link was already used or is too old. Ask the bot for a new one." + bot button
```

### Sign-in B: another device

```
Browser /portal/sign-in → POST /api/portal/sign-in/pairing
  → code (6 digits, 5 min), pairing id, secret in an HttpOnly cookie, QR = t.me/<bot>?start=pp_<code>
Patient types the code (or scans the QR) in the bot
  → Go: text is 6 digits (Western or Arabic-Indic, spaces ignored) or "/start pp_<code>"
  → POST /api/portal-bot/pairing/claim {chatId, code}
      matched → reply "Sign in on <Chrome on Windows>? Only say yes if that screen is in front of you now." [Yes, it's me] [No]
      not matched, chat may use the portal → reply "That number doesn't match a sign-in screen…",
        attempt counted (5 per 15 min), then today's handling runs (the text is saved as now)
      chat not linked / no portal → {matched: false}: today's handling runs (link code, saved message)
Tap → Go relays → POST /api/portal-bot/callback {chatId, data} → web decides → {answer, editText}
Browser polls GET /api/portal/sign-in/pairing/{id} every 2 s (with the secret cookie)
  → approved: session cookie, once; denied → "Not approved in Telegram"; expired → new code button
```

### Sending both ways

```
Staff → patient (web or phone, routes unchanged)
  route → deliverToPatient({patientId|chatId, kind, …})
    telegram → Bot API as today, then addMessageToThread            (Phase 0: always this)
    portal   → addMessageToThread only; portal_message_meta 'staff_portal'; queue doorbell
    none     → today's error ("no Telegram link")

Patient → staff from the portal
  POST /api/portal/messages (text) / upload-photo / upload-audio
  → addMessageToThread(sender = patient, as the bot saves today) ; meta 'portal'
  → incrementUnreadCount ; notifyPatientMessage (care team told, F19)
  → no Bot API call

Patient → staff from Telegram while in portal mode (Q5)
  Go → save-message (unchanged save) ; meta 'telegram'
  → response gains `reply`: "<clinic> now uses the portal… Telegram can read messages here." [Open my portal]
  → Go sends that reply (rate: once per chat per 10 minutes, so a burst of photos gets one reply)
```

### Doorbell (D9), precisely

Times live in `PORTAL_TIMINGS` (`packages/shared/src/patient-portal/rules.ts`):
`gather` 2 min, `presenceWindow` 2 min, `recheck` 1 min, `remindAfter` 6 h, `maxPerDay` 4.

```
Staff message stored for a portal patient (any kind: text, photo, voice, prescription, call invite)
  → upsert the patient's one pending doorbell (portal_notices kind 'doorbell', status 'pending'):
      new:      due_at = now + gather, first_event_at = now, event_count = 1
      existing: event_count + 1, due_at unchanged       (batching: no extension, no second row)

Every tick (Go knocks /api/portal-bot/tick about every 15 s), for each pending doorbell with due_at ≤ now:
  1. read_through ≥ newest staff message      → status 'skipped' (already read)
  2. a live session visible within presenceWindow → due_at = now + recheck (keep waiting)
  3. a doorbell was sent after the patient last opened the portal:
       sent < remindAfter ago                  → due_at = that time + remindAfter
  4. maxPerDay reached for the patient (24 h)  → due_at = oldest of those + 24 h
  5. otherwise send: notice text in the patient's language + [Open my portal] callback button
       ok      → 'sent', last_doorbell_at = now
       403     → 'failed', doorbell state 'blocked' (staff see "Telegram notices can't reach this patient")
       429/5xx → retry with backoff, at most 5 attempts
"Opened the portal" = any authenticated portal request; "read" = the messages view was visible
and fetched up to that message (POST /api/portal/read).
```

### Switching mode

| Change | What happens |
|---|---|
| Admin: Telegram → Portal (mission) | Nothing is sent by itself. The card offers "Invite this mission's patients" (one invite notice each, queued and paced by the tick, in the patient's language, with the privacy statement and [Open my portal]) |
| Admin: Portal → Telegram | Sessions of the mission's patients end (`mode_changed`); pending doorbells skipped; one notice "<clinic> writes to you here in Telegram again"; messages sent in the portal are not re-sent to Telegram (the chart has them; the patient is told to ask if they missed something) |
| Admin: → Patient chooses | Patients who never chose stay on Telegram; the invite offers both with the privacy statement |
| Patient chooses (bot buttons after registration, or the portal's Me page) | `portal_patient_state.channel_choice`; leaving the portal ends sessions |
| Patient moved to another mission | Next send uses the new mission's mode; sessions end if it isn't portal |
| Telegram relinked to another chat (link code redeemed) | All sessions and live links of that patient end (`relinked`) |

### Switching language (D15)

```
Header globe → list of the 8 languages in their own script (LanguagesList* in shared constants)
Pick X ≠ current →
  dialog (in X): "Use X from now on?"  [Yes, from now on]  [Just for now]
    from now on → POST /api/portal/language {language: X, scope: 'profile'}
                  patients.language = X (chart_changes row, actor patient), session language cleared
    just for now → {scope: 'session'}: portal_sessions.language = X; ends with the sign-in
The bot's texts (doorbell, replies) follow patients.language only.
Stored language not one of the 8 (e.g. "Kurdish") → English shown, value kept until "from now on".
```

### Patient chart edit (D12, D13)

```
Portal "My health" / "Me" → edit → PATCH /api/portal/me or POST/PATCH /api/portal/chart/items…
  → same write helpers staff use (createListItems / updateListItem / applyPatientDetails)
      with actor {kind: 'patient', patientId} and via 'portal'
  → helper writes the change and one chart_changes row in the same transaction
  → list rows the patient adds: source 'patient' (F16)
  → care team told (notificationService, type patient_update: "<initials> updated their allergies in the portal")
  → staff chart: item shows "From patient"; History lists who changed what, staff and patient alike
Remove an allergy → not removed: sends "I'm not allergic to <X> any more" to the chat as a request (R2-Q1)
Name, date of birth → "Ask the care team" opens the composer with a prefilled message
```

## Admin, staff and patient experience

**Admin** (web admin dashboard; no switch to turn on first, D19):

- Missions → a mission → card **How this mission talks with patients** (prototype picture 12):
  three choices; the short note "Before choosing Telegram chat, check whether the rules in
  <mission country> allow talking with patients about their health over Telegram. Some countries
  and organizations don't. [How to check]" linking to the admin docs page; **Sign-in** row
  ("Telegram link or approval — always on", no date-of-birth switch); **Session length** (idle
  and at most, with the allowed range); **What the Telegram notice says** (use the organization's
  text, or this mission's own); **Invite this mission's patients** with the count.
- Organization → **Patient portal**: default mode for patients without a mission, default session
  lengths, and the **notice texts editor**: pick one of the boilerplates (shown in a language you
  pick from a menu), "Edit a copy" fills a text box, save per language; languages left empty use
  the boilerplate; preview shows the notice as the patient gets it, in a Telegram-like bubble with
  the button; only `{clinic}` is allowed, the form refuses other braces and web addresses.
- Deliberately absent: date-of-birth/PIN switches, a "send portal link now" for one patient
  (staff can't sign a patient in), any view of patients' sessions beyond "last seen".

**Staff** (chart):

- Message panel header: a **Portal** or **Telegram** badge; composer hint "Goes to the patient's
  portal. Telegram only tells them something is new." Messages the patient sent on Telegram while
  in portal mode show "sent on Telegram". When notices can't reach the patient: "Telegram notices
  can't reach this patient (they may have blocked the bot). They see your messages when they
  open the portal."
- Items the patient changed show **From patient**; each list row and the details block get a
  **History** link (staff and patient changes).
- Phone app (last phase): the same badge and hint; until it ships, phone staff send as usual and
  the server routes it.

**Patient** (`/portal`, chat first, right to left where needed):

- Header: clinic logo and name, mission name, language menu.
- Tabs: **Messages** (home), **Documents** (prescriptions, visit summaries, health questions),
  **My health** (allergies, medicines, problems), **Me** (details, language, devices, where we
  talk, who can read my messages, sign out, sign out everywhere).
- Chips over the chat: next video call (Join), a form to fill, a prescription ready.
- Line above the composer: "Messages here stay on <clinic>'s server. Telegram only tells you
  something is new."
- Expired or signed out: "You were signed out after 30 minutes without use. Open the portal again
  from Telegram." (numbers from the mission's setting, translated).

## Privacy wording rules

For every patient-facing text, admin text and doc page about this feature:

- Say what happens, not what might go wrong: who carries the message, who can read it, where it is
  kept. Never "hacked", "unsafe", "insecure", "secure portal", "encrypted", "compliant", "HIPAA",
  "GDPR".
- Name Telegram plainly and fairly: "Telegram carries these messages, and Telegram can read them."
- Name the clinic as the keeper: "Messages in the portal stay on <clinic>'s own server."
- Admin text points to their own check ("check the rules where your mission works"); it never
  says what a country allows.
- English is the source. The seven other languages are drafted in the phase that adds the text
  and marked unreviewed (`contract.md` → Texts) until a native speaker reads them.

English drafts (Phase 6 writes them into the shared texts):

| Where | Text |
|---|---|
| Chooser and invite | "You can talk with {clinic} here in Telegram or in {clinic}'s portal. Telegram carries messages in this chat, and Telegram can read them. Messages in the portal stay on {clinic}'s own server; Telegram only tells you when something is new." |
| After registration, portal missions | "{clinic} uses a patient portal for messages. Telegram carries messages in this chat and can read them; the portal keeps them on {clinic}'s own server. Tap below to open it." |
| Portal "Who can read my messages" | "Your care team at {clinic}. Messages here stay on {clinic}'s server. Telegram only tells you something is new; it doesn't see what you write here." |
| Reply to a Telegram message in portal mode | "Thank you, we got your message. {clinic} now uses the portal for messages: Telegram carries messages here and can read them. Please write to us in the portal." |

## Edge cases

### Identity and sign-in

| Case | Handling | Phase |
|---|---|---|
| Link opened by a preview bot or forwarded | Button links aren't previewed (verify against the API docs); the token is in the URL fragment; the landing page needs a tap; once, 10 min | 2 |
| 20 browsers race one link | One atomic UPDATE; exactly one session (spike 001) | 2 |
| Phishing for the pairing code | Bot shows the device label and "only if that screen is in front of you now"; 5-min codes; one live pairing per code; 5 wrong codes per chat per 15 min | 2, 3 |
| 6-digit text from a patient who isn't signing in | Not a live code → counted as a wrong code; portal patients get a short reply; then today's handling runs (the text is saved to the chart as now, nothing lost) (D23) | 3 |
| Arabic-Indic digits or spaces in the code | Normalized before the lookup | 2, 3 |
| Many pairing starts from one address | In-memory limit per IP (10 per 10 min) and a sweep of expired rows | 2 |
| Shared phone or clinic tablet | Idle sign-out (mission setting), big Sign out, "sign out everywhere", device list in Me | 2, 5 |
| Staff signed in to the staff app in the same browser | Different cookie; staff routes ignore `fl_portal`, portal routes ignore the staff session (guard test) | 2 |
| Patient relinked to another Telegram chat | Sessions and links end (`relinked`) | 2 |
| Patient deleted | Rows cascade; open pages get 401 "signed out" | 2 |
| Before any mission is switched | No patient's channel is portal or chooser, so every portal route refuses (404 for pages and sign-in, 401 for the API); the bot answers `/portal` with "The portal isn't used for your care right now" | 2, 3 |
| Cookie on http (local) | `fl_portal` without `Secure`; on https `__Host-fl_portal` | 2 |

### Delivery and notices

| Case | Handling | Phase |
|---|---|---|
| Patient has the portal open | No doorbell (visible within 2 min) | 6 |
| Staff send 5 messages in a minute | One doorbell after the gather time | 6 |
| Patient never opens the portal | One doorbell, one reminder after 6 h, at most 4 a day | 6 |
| Patient blocked the bot (403) | Notice failed; state `blocked`; staff banner; portal still works while signed in | 6 |
| Telegram rate limit (429) | Retry after its `retry_after` (verify against the API docs); tick reports `nextInMs` | 6 |
| Go server not running | No doorbells; the tick route is idle; staff see "notice waiting" on the message | 6 |
| Mission switched back to Telegram with doorbells pending | Pending doorbells skipped; mode-change notice sent | 4, 6 |
| Invite sent to 300 patients | Queued; the tick sends at most 20 per tick, paced by the web | 6 |
| Follow-up cron started some day (F12) | It must call `decideChannel` first; the guard test lists `cron.go` so a change shows up in review | 0 (note), 3 |
| Staff photo to a portal patient | Stored as today; the portal shows it through `/api/portal/media`; no Telegram fetch of the signed URL | 0, 5 |

### Privacy and data leaving the server

| Case | Handling | Phase |
|---|---|---|
| Portal patient content reaching the Bot API | Guard test + runtime recording test (D8) | 0, 6 |
| Doorbell text | Template only; `{clinic}` the only field; no names or message text; no links in admin text | 6 |
| Media of another chat requested in the portal | `/api/portal/media` resolves the key's chat with `mediaOwnerFromKey` and compares it with the session's chat; else 404 | 5 |
| Admin custom text in a language left empty | Boilerplate fallback in that language | 6 |
| Logs | Never log tokens, codes, message text or names (Go `logsafe.go`, web `errorSummary`) | all |

### Chart and edits

| Case | Handling | Phase |
|---|---|---|
| Patient removes an allergy | Becomes a request message to the care team (R2-Q1) | 9 |
| Patient and staff edit the same item at once | Last write wins (as staff-staff today); both changes are in `chart_changes` with before/after | 8, 9 |
| Phone edits (PowerSync upload) | Go through the same routes, so the helpers record them with via `phone` | 8 |
| Imports (OpenEMR pull) | Helpers record actor `system`, via `import` | 8 |
| Patient edits language "from now on" | `patients.language` written, change recorded; bot texts switch | 5, 8 |
| Patient changes phone number | Free text checked like the staff form; recorded | 9 |
| Visit removed (entered in error) | Not shown in the portal | 7 |
| Clinical notes | Never shown in v1 | 7 |

### Lifecycle and operations

| Case | Handling | Phase |
|---|---|---|
| Deploy order: web before Go bot | Old bot ignores `reply` in save-message and has no `/portal`; nothing breaks; nothing is reachable until a mission is switched | 3, 13 |
| Go bot before web | `/portal` answers with the generic error text until the web has the route (404 → fallback text) | 3 |
| Backup restored into another server | Settings and change record come back; sessions don't (patients sign in again) | 1 |
| Demo server | Made-up patients; demo-only entry; notices simulated; tables wiped nightly | 10 |
| Right-to-left languages | Every portal screen mirrored (`dir` from `RTL_LANGUAGES`) | 5 |
| Slow network | Poll every 10 s only while visible; messages paged (50) | 5 |
| Old phone builds | See "What released phone apps see" | 12 |

## Work order

Phase files are in `phases/`. Each is one worker run: code, tests, one browser (or bot) look.

| Phase | File | Lane | Pushes alone? |
|---|---|---|---|
| 0 | `phases/0-seam.md` — `deliverToPatient()`, no behaviour change | web | no |
| 1 | `phases/1-contract.md` — migration, shared types, lists | lead | **yes (migration)** |
| 2 | `phases/2-sign-in.md` — links, pairing, sessions, `/portal` entry | web | **yes (entry/auth)** |
| 3 | `phases/3-bot.md` — Go: `/portal`, pairing, taps, replies, tick | Go | no |
| 4 | `phases/4-settings-and-channel.md` — admin settings, `decideChannel`, staff badge | web | no |
| 5 | `phases/5-portal-chat.md` — portal pages: messages, Me, language | web | no |
| 6 | `phases/6-doorbell-and-notices.md` — queue, tick, texts editor, invites, privacy texts | web | no |
| 7 | `phases/7-documents-and-health.md` — prescriptions, visits, intake, My health (read) | web | no |
| 8 | `phases/8-chart-change-record.md` — `chart_changes` in the shared write helpers, History | web | no |
| 9 | `phases/9-patient-edits.md` — patient edits through the helpers | web | no |
| 10 | `phases/10-demo.md` — demo seed, entry, rules | web | no |
| 11 | `phases/11-docs.md` — shared docs pages, screenshot pass, link and consistency check | docs | no |
| 12 | `phases/12-phone-labels.md` — phone badge and hint | phone | no (needs a store build) |
| 13 | `phases/13-to-main.md` — merge rehearsal, checks, `main` | lead | yes |

Docs travel with the code: each phase file has a **Docs** section naming the pages it writes
(`docs.md` → Page ownership). A package isn't done until its pages build and its in-app help
links resolve.

### First wave (start now, on the defaults)

| Branch | Phase | Five-line brief |
|---|---|---|
| `pp-p0-seam` | 0 | Add `apps/web/lib/patient-channel/` with `deliverToPatient()` that always takes the Telegram path. Move the five content senders onto it, byte for byte the same requests and rows. Prove it: recorded Bot API calls and stored rows equal before and after on a seeded scratch DB. Add the guard test that fails on a content send outside the seam. Break the seam three ways and show the suites notice. |
| `pp-p1-contract` | 1 (lead) | Write the eleven tables (contract.md → Tables) in new schema files, generate one migration, baseline. Add `packages/shared/src/patient-portal/` (types, routes, rules, text skeleton) and its export. Add demo `WIPE_TABLES` and backup lists (no beta key, D19). No routes, no UI. Push alone. |
| `pp-p3-bot` | 3 | In `apps/notifications-server`, add the patient bot's tap relay, `/portal`, pairing-code claim before link codes, the `reply` from save-message, and the tick knocker. Build against `contract.md` with a stub web (httptest), no real bot. Go 1.23 vet/test. Log nothing patient-identifying. |
| `pp-p8-change-record` | 8 (after 1 merges) | Write `chart_changes` from inside `createListItems`, `updateListItem` and a new `applyPatientDetails` used by `PATCH /api/patient/{id}`, actor staff, via web/phone/import. Same answers to every existing request (snapshot before/after). History endpoint + a History link in the web chart. No patient-facing code. Starts once Phase 1's migration is on `patient-portal`. |

### Which phases run side by side

| Can run together (no shared file) | Why it works |
|---|---|
| 0 + 1 + 3 | 0 owns `apps/web/lib/patient-channel/` and the five sender files; 1 owns schema, migrations, `packages/shared/src/patient-portal/`; 3 owns Go files only |
| 2 + 4 + 8 (after 1) | 2: `apps/web/lib/portal/session/`, routes `/api/portal/sign-in/*`, `/api/portal-bot/link`, `/api/portal-bot/pairing/claim`, `/api/portal-bot/callback`; 4: admin cards, `/api/admin/portal/*`, the portal branch of `apps/web/lib/patient-channel/deliver.ts` (after 0 merged); 8: `apps/web/lib/clinical/listItems.ts`, `apps/web/app/api/patient/[id]/route.ts`, `apps/web/lib/patient/chartChanges.ts` |
| 5 + 6 + 7 (after 2 and 4) | 5: `apps/web/app/portal/(app)/messages/`, `apps/web/app/portal/(app)/me/`; 6: `apps/web/lib/portal/notices/`, `/api/portal-bot/tick`, the texts editor; 7: `apps/web/app/portal/(app)/documents/`, `apps/web/app/portal/(app)/health/` (read only) |
| 9 + 10 (after 5-8) | 9: portal edit routes and forms, its docs sections; 10: `apps/web/lib/demo/` (the lead merges list edits) |
| 11 alone (after 2-10) | the single-writer docs pages, the capture pass, the link check |
| 12 alone, last | phone worktree; needs an app build |

Push alone (nothing else merged in the same push to `patient-portal`, checks rerun before and
after): **1** (migration), **2** (new public entry and a new session kind), **13** (to `main`).

### What released phone apps see at each stage

Store builds don't change until Phase 12 ships. iOS build numbers in use are a per-server read
(`push_devices.app_version`); not known from here.

| Stage | Released phone apps |
|---|---|
| Phases 0-1 merged | Nothing changes (Phase 0 sends the same requests; new tables aren't synced) |
| 2-11 merged, every mission still on Telegram | Nothing changes |
| A mission switched to Portal | Staff send as before; messages land in the portal; labels still say Telegram; items patients change arrive by sync like any edit (source `patient` already exists) |
| Phase 12 build installed | Portal badge and composer hint in the chat; nothing else |

## Coordinating with

- **Lead's notes**: `~/.hermes/pp-lead/notes.md` (spike run). Nothing else is building in the
  telegram, demo or patient-route files right now (remote branches ahead of `main` on 2026-12-23:
  `plan/cutover`, `research/care-provider-kinds`, `plan/specialties-demo-entry`, docs only).
- **Family rollout** (`docs/features/telegram-family-rollout-plan.md`): guardians later; don't
  assume one chat = one patient anywhere new (use the patient id the session holds).
- **Demo Telegram bot** (branch `docs/demo-telegram-plan`): when it ships, the demo can try real
  sign-in; until then D25.
- Rebase each package on `patient-portal`, and `patient-portal` on `main`, before each wave.

## Rules for agents working on this

- `agents.md` first. One phase per branch; single-writer files belong to the lead.
- pnpm 8, Node 22; Conventional Commits, body lines ≤ 100 characters, commitlint before every push.
- Drizzle migrations are generated, never hand-written; only the lead runs `db:generate`.
- Public repo: no unfixed weakness in code, comments, commits or docs; no 32+ character
  random-looking strings (build long test values from parts).
- Never edit `CLAUDE.md` or `AGENTS.md`: proposals go in `claude-md-changes.md`.
- A new edge case goes into the tables above in the same commit as the code that handles it.
- Docs are part of every package (Kyle, 2026-12-23): the package that ships a behaviour writes its
  docs pages in the same merge, with `<Shot>` slots; Phase 11 does the shared pages and
  the screenshot pass. Rules and ownership: `docs.md`.

## Tracking

| Phase | Status | Branch |
|---|---|---|
| Spike, prototype | Done | `patient-portal`, `patient-portal-prototype` |
| Plan and work order | Done (this folder) | `patient-portal` |
| 0 Seam | Not started | `pp-p0-seam` |
| 1 Contract | Not started | `pp-p1-contract` |
| 2 Sign-in | Not started | `pp-p2-sign-in` |
| 3 Bot | Not started | `pp-p3-bot` |
| 4 Settings and channel | Not started | `pp-p4-settings` |
| 5 Portal chat | Not started | `pp-p5-chat` |
| 6 Doorbell and notices | Not started | `pp-p6-notices` |
| 7 Documents and health | Not started | `pp-p7-documents` |
| 8 Chart change record | Not started | `pp-p8-change-record` |
| 9 Patient edits | Not started | `pp-p9-edits` |
| 10 Demo | Not started | `pp-p10-demo` |
| 11 Docs: shared pages, screenshots, checks | Not started | `pp-p11-docs` |
| 12 Phone labels | Not started | `pp-p12-phone` |
| 13 To main | Not started | `patient-portal` |

Come back to:

- F28: `update-translations` rewrites the whole message list.
- Delete `spikes/patient-portal/` once Phase 2 has ported its tests.

Next task: dispatch the first wave (`pp-p0-seam`, `pp-p1-contract`, `pp-p3-bot`) on the round-2
defaults; `pp-p8-change-record` as soon as Phase 1 is merged.
