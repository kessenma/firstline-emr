# Phase 6: changes sent to OpenEMR automatically

> Planned 2026-12-14 from a read of `openemr` at fb302c4; rewritten the same day with Kyle's
> answers to Q111–Q121 (eighth round) at 0593a3a. Packages start after P6-0. Q126–Q128 carry
> defaults.

**Read first: lines elsewhere that this plan changes** (updated in the same commit):

- **D17** said the outbox "gets a row when a mapped record changes". It is now one queue row per
  changed *patient*, found by a scan of `updated_at` rather than written by each write path
  (AD1, AD2).
- **The outline** (`phase-4-to-7-outline.md` → Phase 6) said rows are "written from
  `lib/clinical/listItems.ts` and the patient write paths" (63 call sites in 30 files, AF5), that
  the notifications server is "unhealthy when the web app can't be reached" (AD13), and "within a
  minute". With Kyle's 15-minute quiet period (Q113) it is "about 15 minutes after the last
  change, at most an hour after the first".

---

When an admin turns automatic sending on, a patient in scope (all patients or chosen missions)
who changes in Firstline is sent to OpenEMR once nobody has changed them for 15 minutes, and at
most an hour after the first change, through the same per-patient send code as **Send to
OpenEMR** (Phases 3, 4). Right after turning it on, a prompt asks whether to send the existing
patients now (a normal send run) or only changes from now on. The notifications server knocks on
the web app every 15 seconds; an open admin page takes over if it stops. OpenEMR being down only
delays things. A change made in OpenEMR is never overwritten without a person: the patient shows
under **Needs attention**.

- Depends on: Phase 3 (send), Phase 4 (visits, vitals, labs, prescriptions in send). Not on the
  phone phases: phones change nothing here.
- Read: README → F13, D7, D10, D11, D17, D19, Edge cases (Connection and delivery);
  `phase-3-connect-pull-send.md` (send order, pending links); `phase-4-visits.md` → P4-C;
  `fhir-mapping.md` → V6 (refresh token rotation); `questions.md` → Q35, Q38, Q54, Q82, Q91 and
  the eighth round (Q111–Q121); `apps/notifications-server/CLAUDE.md`;
  `apps/web/lib/staff-bot/outbox.ts` and `apps/notifications-server/outbox.go` (the queue
  pattern); the contract in `apps/web/lib/fhir/autosend/` (P6-0); skill `firstline-web-verify`.
- Not in this phase: sending to more than one server (one connection per install); live sync
  from OpenEMR back (non-goal); choosing record types to send (README → "Deliberately not
  there"); overwriting changes made in OpenEMR without a person (AD10); anything on the phone.

## Decisions from Kyle (eighth round, 2026-12-14)

| Q | Question | Decision |
|---|---|---|
| Q111 | Never-sent patients under automatic sending | Created in OpenEMR when they change and are ready; patients imported from a file never are |
| Q112 | Patients never sent when it is turned on | A prompt right after turning it on: send the existing patients now (a normal send run), or only changes from now on |
| Q113 | Wait before sending a changed patient | 15 minutes without changes, at most 1 hour after the first change |
| Q114 | A record changed in OpenEMR, then in Firstline | Never overwritten automatically; the patient shows under Needs attention; an admin sends by hand |
| Q115 | What keeps it going | The notifications server every 15 seconds; an open admin page takes over if it stops |
| Q116 | Log rows | One row per patient sent, like manual sends |
| Q117 | A backup restored while it is on | Paused until an admin resumes it |
| Q118 | Telling admins it is stuck | One in-app notice after 24 hours paused or unable to reach OpenEMR |
| Q119 | A sent note later deleted in Firstline | Nothing in OpenEMR, as with manual sends |
| Q120 | "What leaves your server" | Add "or automatically after each change"; published with the Phase 6 docs; Kyle reviews after |
| Q121 | Call transcripts sent before anyone reads them | Yes, labelled unreviewed, as for manual sends |

## Findings (recon, December 2026)

| # | Finding | Where | Consequence |
|---|---|---|---|
| AF1 | The web app does no work on its own. Jobs move only while an admin's Data exchange page is open and in front: it calls `/step` with a 250 ms gap and stops when the tab is hidden. No `instrumentation.ts`; the only server `setInterval`s are cache clean-ups and SSE heartbeats | `components/adminDashboard/sections/data-exchange/DataExchangeViewModel.ts` (`usePageVisible`, `STEP_GAP_MS`), `lib/messageCache.ts`, `app/api/*/realtime/route.ts` | Something outside a request has to start the sending (AD3) |
| AF2 | The notifications server's only loop, the staff bot outbox (LISTEN plus a 5 s poll), starts only when `STAFF_BOT_TOKEN` is set. `FollowUpCron` is defined but never started. The server already calls the web app with the service key (`Authorization: Bearer …`, `api.go`, `cron.go`) at `API_BASE_URL` | `apps/notifications-server/staffbot.go`, `main.go`, `cron.go`, `config.go` | The new loop starts whatever bot tokens are set. No new env var: `API_BASE_URL` and `FIRSTLINE_SERVICE_KEY` are already required there |
| AF3 | Every send step builds a new client from the stored row and refreshes the token. OpenEMR rotates the refresh token on every use and revokes the old one (V6). Refreshes are one at a time only inside one client object | `lib/fhir/send/index.ts` (`makeSendClientFactory`), `lib/fhir/remote/connection.ts`, `remote/auth.ts` (`inFlight`) | Two senders at once (a manual run and automatic sending, or two web containers during a deploy) can refresh with the same token; the loser gets "sign in again". Fixed in P6-A for both (AD5) |
| AF4 | Send already decides "unchanged" by comparing a row's `updated_at` with its link's `last_synced_at`. `updated_at` has no on-update trigger; app code sets it | `lib/fhir/send/plan.ts` (`decide`), `db/schema/*.ts` | A scan of `updated_at` finds exactly what a manual send would send (AD2). A write that forgets `updated_at` is already missed by manual sends |
| AF5 | 63 Drizzle insert/update/delete calls on the 8 sendable tables, in 30 files under `app/` and `lib/` (tests excluded). Restore writes through its own generic insert. Phones write through the same web routes | grep, December 2026; `apps/mobile/src/services/powersync/uploadRoutes.ts` | Writing a queue row in every write path means 30 files now and a silent miss for the next new one (AD2). Phones need nothing new (AD14) |
| AF6 | An `updated_at` index exists on 3 of the 8 tables (`patient_list_items`, `patient_encounters`, `patient_observations`); not on `patients`, `notes`, `med_orders`, `rx_orders`, `rx_order_items` | `db/baseline/schema.sql` | P6-0 adds the 5 missing indexes so the scan stays cheap |
| AF7 | Send works per patient in a fixed order. A patient cut off by the step budget resumes; what it already sent reads as unchanged. Pending links stop duplicates after a lost answer | `lib/fhir/send/plan.ts`, `execute.ts`, `step.ts` | One queue row per patient gives order per patient and "latest wins" for free, and the drain can stop at any budget edge (AD1) |
| AF8 | One connection per install (`fhir_connections.singleton`; send reads `.limit(1)`). The connection is not in backups, on purpose; disconnect deletes the row | `db/schema/dataExchange.ts`, `lib/backup/tables.ts`, `connection/_lib/service.ts` | Settings live in a row tied to the connection (cascade): disconnecting or restoring can't bring back an old "on" (AD14) |
| AF9 | An edited sent note is uploaded again as a new version, and the labs and summary documents get a new copy on any change: OpenEMR can't replace a document (D6, O11) | `lib/fhir/send/notes.ts`, `labs.ts`, `summary.ts` | Sending each save at once would pile up versions in OpenEMR. The 15-minute quiet period (AD6, Q113) |
| AF10 | Manual send: 3 retries inside the step (0.5, 1, 2 s), then the job pauses 30 s doubling to 10 min | `execute.ts` (`RETRY_DELAYS_MS`), `step.ts` (`PAUSE_BASE_MS`, `PAUSE_MAX_MS`) | Automatic sending gets its own connection-level backoff to 1 h (AD7) |
| AF11 | A patient imported from a file links to the file's system, not to the connected server's. Sending it creates a new patient in OpenEMR, even when the file came from that same OpenEMR (Q37) | `lib/fhir/import/apply.ts`, `send/plan.ts` | Never created automatically (Q111); an admin sends it by hand after checking (AD9) |
| AF12 | One `data_exchange_log` row per patient sent | `lib/fhir/send/step.ts` (`logSend`) | Kept for automatic sends (Q116); the log grows with chart activity |
| AF13 | `fhir_jobs` holds manual runs and Past runs lists them; a job needs a step function or the runner fails it | `lib/fhir/jobs/runner.ts`, `registry.ts` | Automatic sends don't make job rows; results live on the queue row (AD12). The Q112 run is a normal `send` job |
| AF14 | `send/load.ts` reads 9 tables: the 8 sendable ones plus `patient_care_team`, which only adds a "not sent" line to the report. Notes are read with `draft = false` | `lib/fhir/send/load.ts`, `plan.ts` (`careTeamCount`) | The scan watches the 8 tables, notes only when not drafts (AD2, `autosend/tables.ts`) |
| AF15 | A restore writes rows with their backed-up `updated_at` | `lib/backup/restoreService.ts` | The scan doesn't see restored rows as changes; resuming after a restore offers the Q112 prompt again (AD8, Q128) |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| AD1 | **One queue row per patient** (`fhir_outbox`), not per record. The send reads the patient's latest rows when it runs | AF7: order per patient and "edited twice, sent once" come free | A row per changed record: coalescing and ordering would redo `plan.ts` |
| AD2 | **A scan of `updated_at` finds changed patients** (what counts as a change: the table below). Each tick reads patient ids with `updated_at` past a mark, in each of the 8 tables, and upserts their queue rows. It re-reads the last 10 minutes each time, so a slow transaction or another web process's clock can't slip past; re-finding a change already sent is a no-op (`sent_through`) | AF4, AF5, AF6: covers phones, imports, webhooks and any future write path; adds no work to clinical writes; the same rule manual send uses | **App hooks** in every write path (63 calls in 30 files, silent misses later). **Database triggers** setting `updated_at` or writing queue rows: they would also fire inside import and restore, so imported rows would read as "changed here" (import compares `updated_at` with `last_synced_at`), restored rows would lose their times, and every phone would download the touched rows again. Comparing every patient each tick (cost grows with the server) |
| AD3 | **The notifications server knocks; the web app works** (Q115). A Go loop POSTs the tick route every 15 s, or sooner when the answer says work is left (`nextInMs`, 1 s floor, 5 min ceiling), whatever bot tokens are set. All logic stays in TypeScript next to the send code. When the ticker hasn't been seen for 2 minutes, an open Data exchange page ticks itself (D7 pattern) | AF1, AF2 | A timer inside the web app (runs in every web container and in `next dev`). Ticks only from user requests (nothing happens at night) |
| AD4 | **One tick at a time, one send per patient at a time.** The tick takes a lease on the `fhir_auto_send` row (atomic update, like `claimJob`). The queue row's `locked_until` is the patient lock; manual send steps claim the same row before sending a patient | Two web versions during a deploy, a manual run and the ticker must not send one patient twice | Postgres advisory locks (held per pool connection across network calls) |
| AD5 | **Token refresh is one at a time across processes.** Refresh reads the stored token again under `SELECT … FOR UPDATE` on the connection row, uses the newest one, saves the rotated one in the same transaction; a process reuses an access token until shortly before it expires | AF3; also fixes the race for manual runs | Living with it (automatic sending would pause itself with "sign in again") |
| AD6 | **Quiet period (Q113).** A changed patient is due 15 minutes after its latest change, and never later than 60 minutes after its first unsent change: `nextSendAt` in `autosend/rules.ts`. Both numbers are stored on the settings row (`quiet_seconds` 900, `max_wait_seconds` 3600), not shown in the UI, so the end-to-end test can shorten them | AF9: a nurse entering six labs makes one labs document, not six | Sending at once (versions pile up in OpenEMR) |
| AD7 | **Backoff.** Can't reach OpenEMR, 5xx, 429: the whole connection waits 30 s, doubling to 1 h, and keeps trying while on. An unexpected error for one patient: that row waits 5 min, 15 min, 1 h, 1 h, then shows as failed (Retry). Refused, changed in OpenEMR, not ready: no retry until the patient changes again or an admin presses Retry | A down server isn't a patient problem, so it isn't counted per patient | Per-row backoff only (every patient would knock on a down server) |
| AD8 | **Pause and Off are different.** Pause: the scan keeps finding, nothing is sent, the queue keeps. Off: nothing found or sent; waiting rows are dropped, so "On" again means "changes from now" (plus the Q112 prompt). Pause reasons: `admin`, `sign_in`, `certificate` (Q35, Q91), `version` (server below 8.5), `restore` (Q117). Signing in clears `sign_in`, checking the certificate clears `certificate`, a version check clears `version`; only an admin clears `admin` and `restore`. Resuming after `restore` shows the Q112 prompt again (AF15, Q128) | Kyle: Off stops sends at once; a pause shouldn't lose a day of changes | One switch only |
| AD9 | **Who is sent.** Off (default), all patients, or chosen missions (Kyle), checked when each patient is sent. A patient in scope never sent to this server is created when it changes and is ready (Q111). Never created automatically: a patient linked to another system and not to this server (imported from a file, AF11), shown as "came from a file". Not ready: waits as "not ready" until its next change. Patients pulled from this OpenEMR send only their Firstline-made records (D10) | Kyle's scope; "changes" means changes | Sending every patient in scope silently at switch-on |
| AD10 | **Changes made in OpenEMR are never overwritten automatically (Q114).** Automatic sends always run with overwrite off; an item changed there (or refused, or failed) puts the patient under "Needs attention"; an admin sends that patient by hand, choosing overwrite there | Overwriting a clinician's edit in OpenEMR without a person is the worst failure here | Firstline always wins |
| AD11 | **Removals as today.** Removed (entered in error) items go as in a manual send (Q38, Q82). A note or patient deleted outright in Firstline: nothing in OpenEMR (Q119). Call transcripts go like other notes, labelled unreviewed (Q121) | Same rules for both ways of sending | Deleting in OpenEMR (no FHIR delete; D10) |
| AD12 | **Results live on the queue row; log rows stay per patient (Q116).** `fhir_outbox.last_result` keeps the content-free `SendPatientReport`. Past runs keeps showing manual runs (and the Q112 run). One `send` log row per patient sent, detail "automatic", user = the admin who turned it on; on, off, pause, resume, scope changes and the Q112 choice as `auto_send` rows. Console lines carry counts and error class names only | AF12, AF13; D19 | A `fhir_jobs` row per tick (floods Past runs) |
| AD13 | **Health.** The Go `/health` lists `openemr_auto_send` (`ok`, `down`, `not_configured`) but it never makes the server unhealthy. The admin card shows when the ticker was last seen | A restart doesn't fix the web app and would stop the bots | The outline's "unhealthy when the web app can't be reached" |
| AD14 | **Phones: nothing new. Backups: nothing new.** Phone writes reach the same routes and the scan finds them. `fhir_auto_send` and `fhir_outbox` are not backed up and not synced (a queue the scan rebuilds; settings that must not come back on with a restore) | No app release; restore can't turn sending on | Backing up the queue (stale due times, rows for a server chosen long ago) |
| AD15 | **Deploys overlap safely.** The migration adds two empty tables and indexes; with no settings row, automatic sending is off, so deploying changes nothing until an admin turns it on. Go meeting a 404 (web not updated yet) waits 5 minutes and logs once. The lease keeps two web versions from draining together | Production deploys web and notifications server separately | Requiring a deploy order |
| AD16 | **The Q112 prompt.** After an admin turns it on (or widens the scope), the card asks once: "Send the N existing patients now" or "Only changes from now on". The first starts a normal `send` job (overwrite off, listed in Past runs) with the patients in scope that were never sent to this server, are ready and didn't come from a file (Q126); the ticker steps that job too, so it finishes without the page (Q127). Closing the prompt leaves the question on the card until answered; changes are sent meanwhile | Kyle, Q112; a first send of thousands of patients belongs in a visible run | Sending everything at switch-on without asking |
| AD17 | **Settings in their own row, `fhir_auto_send`, keyed by the connection** (cascade), not columns on `fhir_connections`. The lease and tick times are written every 15 s; keeping them off the connection row keeps them away from the token refresh's row lock (AD5) and keeps connection reads unchanged. No row = off | AF8 | Columns on `fhir_connections` (the earlier draft) |

### What counts as a change (AD2)

| Table | Patient column | Change seen as | Removals |
|---|---|---|---|
| `patients` | `id` | `updated_at` (new index) | Patient deleted: its queue row goes with it (cascade); nothing in OpenEMR |
| `patient_list_items` | `patient_id` | `updated_at` (index exists) | Entered in error is an update |
| `notes` | `patient_id` | `updated_at`, only rows with `draft = false` (new index) | Deleted outright: nothing in OpenEMR (Q119) |
| `med_orders` | `patient_id` | `updated_at` (new index) | Status change is an update |
| `rx_orders` | `patient_id` | `updated_at` (new index) | A removed line changes the order's `updated_at` |
| `rx_order_items` | `patient_id` | `updated_at` (new index) | Rewritten with the order |
| `patient_encounters` | `patient_id` | `updated_at` (index exists) | Entered in error is an update |
| `patient_observations` | `patient_id` | `updated_at` (index exists) | DELETE sets entered in error |

Not watched: `patient_care_team` (send only reports it "not sent"), media and everything send
doesn't read. `autosend/tables.ts` holds this list; a test fails when `send/load.ts` reads a table
that is in neither list.

## Data model (P6-0)

`fhir_auto_send` (server-only; one row per connection; no row = off):

| Column | Notes |
|---|---|
| `connection_id` | primary key; cascade on disconnect |
| `mode` | `off`, `all`, `missions` (default `off`) |
| `mission_ids` | jsonb array (chosen missions) |
| `on_since` | when it was last turned on: the scan never looks before it ("changes from now on") |
| `start_choice`, `start_job_id` | the Q112 answer (`send_existing`, `changes_only`, null = not answered yet) and the run it started |
| `paused_reason`, `paused_at` | `admin`, `sign_in`, `certificate`, `version`, `restore`, or null |
| `quiet_seconds`, `max_wait_seconds` | 900 and 3600 (Q113) |
| `changed_by_id`, `changed_at` | who last changed the settings (log rows name them) |
| `retry_at`, `failures` | connection backoff (AD7) |
| `stuck_since`, `stuck_notified_at` | Q118: one notice per episode |
| `scanned_until`, `lease_until` | scan mark; tick lease (AD4) |
| `last_tick_at`, `ticker_seen_at` | any tick; the notifications server's last tick (AD3, AD13) |
| `created_at`, `updated_at` | |

`fhir_outbox` (server-only):

| Column | Notes |
|---|---|
| `id` | uuid |
| `connection_id` | cascade on disconnect |
| `patient_id` | cascade on patient delete; unique with `connection_id` |
| `state` | `waiting`, `sent`, `needs_attention`, `not_ready`, `from_file`, `failed` ("being sent" is `locked_until` in the future, not a state, so a crash leaves nothing stuck) |
| `first_changed_at`, `changed_at` | oldest unsent change and newest change the scan saw |
| `due_at` | `nextSendAt` (AD6), or the row's retry time |
| `attempts` | unexpected errors in a row (AD7) |
| `locked_until`, `locked_by` | patient lock shared with manual send steps (`auto`, or `job:<id>`) |
| `sent_through` | changes up to this time are in OpenEMR (the last finished send's load time) |
| `last_sent_at`, `last_source` (`auto`, `manual`), `last_result` (jsonb, content-free), `last_error` (content-free) | |
| `created_at`, `updated_at` | index (`connection_id`, `state`, `due_at`) |

Indexes on `updated_at` for `patients`, `notes`, `med_orders`, `rx_orders`, `rx_order_items` (AF6).

Checklist (README → "Checklist for every new table"): migration and journal, baseline: yes.
Backups (`TABLE_COLUMN_MAPS`, `SERVER_ONLY_BACKUP_TABLES`) and restore: no, on purpose (AD14;
said in `lib/backup/tables.ts`). Sync rules, phone schema, upload route: no. Patient delete and
disconnect: cascade. Seed, PDF, FHIR mapper, `support.ts`: no.

## Flow

```
Go ticker ── every 15 s or nextInMs ── POST /api/data-exchange/internal/auto-send/tick (service key)
web tick, within the step budget (8 s):
  1. take the lease on fhir_auto_send; busy → { nextInMs: 5000 }
  2. off, not signed in, paused, or backing off → { state, nextInMs: until it could change }
  3. scan: patient ids with updated_at > max(scanned_until − 10 min, on_since) in the 8 tables,
     in scope → upsert fhir_outbox with mergeChange (rules.ts) → scanned_until = the scan's start
  4. drain: claim the due row with the oldest first_changed_at (locked_until) → scope check
     → patientSendKind (from a file → from_file) → loadSendData → sendPatient (overwrite off)
       done                 → outcomeState(report): sent / needs_attention / not_ready; log row
       out of time          → stays waiting, due now (resumes next tick)
       changed meanwhile    → waiting with a new quiet period (latest wins)
       transient / unreachable → connection backoff, row back to waiting, stop draining
       auth / certificate   → pause with reason, stop draining
       unexpected error     → row retry (AD7)
  5. time left and the Q112 run is running and not held → one step of it (Q127)
  6. release the lease → { state, waiting, sentThisTick, nextInMs: 0 if due rows are left }
```

## Route contract (types in `apps/web/lib/fhir/autosend/api.ts`)

P6-0 ships the shapes only, no handlers: each route belongs to the package that builds it.

| Route | Does | Owner |
|---|---|---|
| `POST /api/data-exchange/internal/auto-send/tick` | One tick → `TickAnswer` (no patient ids). `Authorization: Bearer <FIRSTLINE_SERVICE_KEY>`, compared in constant time. 404 means an older web | P6-A |
| `GET /api/admin/data-exchange/auto-send` | `AutoSendStatus` | P6-C |
| `PUT /api/admin/data-exchange/auto-send` | `AutoSendSettingsRequest` `{ mode, missionIds, confirmServer }` → `AutoSendStatus` (with `startPrompt` when the scope widened). `confirmServer` must equal the connection's address; 409 without a send sign-in or below 8.5 | P6-C |
| `POST /api/admin/data-exchange/auto-send/start` | `StartChoiceRequest` `{ choice }` → `StartChoiceResponse` (`jobId` for `send_existing`) | P6-C |
| `POST /api/admin/data-exchange/auto-send/pause`, `/resume` | → `AutoSendStatus`. Resume clears `admin` and `restore` only | P6-C |
| `POST /api/admin/data-exchange/auto-send/retry` | `RetryRequest` `{ patientId? }`: one row, or every failed and needs-attention row → `AutoSendStatus` | P6-C |
| `POST /api/admin/data-exchange/auto-send/tick` | The page fallback (AD3) → `TickAnswer` | P6-C (calls P6-A's `runTick`) |
| `GET /api/admin/data-exchange/auto-send/patients?state=&cursor=` | `QueueListResponse`: record number, name, state, since, content-free reasons. Names through `lib/fhir/send/names.ts`'s lookup, no log row | P6-C |

## Admin screen

A card **Automatic sending** in Data exchange, under the connection (P6-C):

- Off / All patients / Chosen missions (mission picker). Turning it on asks for confirmation
  naming the server. Right after, the Q112 prompt: "Send the N existing patients now" (with the
  counts left out: not ready, came from a file) or "Only changes from now on".
- One line of state: "On: 3 waiting, oldest 4 min", "Paused: sign in to OpenEMR again",
  "Waiting for OpenEMR, next try 14:05", "Off".
- Counts: waiting, sent in the last 24 hours, needs attention, not ready, came from a file,
  failed. Each opens its list (record number, name, since, reason); a row has **Send by hand**
  (opens the existing send flow for that patient, where overwrite can be chosen) and **Retry**.
- "Background sender last seen 20 s ago". After 2 minutes: "The background sender
  (notifications server) isn't running. Sending moves only while this page is open."
- Buttons: Pause / Resume.
- Deliberately not there: per-record choices, reordering the queue, overwrite from automatic
  sending, a second server, editing the quiet period.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P6-0 | Contract: tables, indexes, types, rules, route shapes, stub | lead | first | schema, migration, baseline, `lib/backup/tables.ts` comment, `apps/web/lib/fhir/autosend/{types,api,rules,tables,settings}.ts` and their tests, the `tick.ts` stub, `send/types.ts` (`SendJobOptions.selection`) |
| P6-A | Scan, drain, tick, locks, token refresh, backoff, pauses, notice | server | after 0 | `apps/web/lib/fhir/autosend/**` except P6-0's files and `admin.ts`; `app/api/data-exchange/internal/auto-send/**`; `lib/fhir/send/step.ts`, `send/index.ts`; `lib/fhir/remote/auth.ts`, `remote/connection.ts`; `app/api/admin/data-exchange/connection/callback/route.ts` and `certificate/route.ts` (clear their pause); `lib/backup/restoreService.ts` (pause hook) |
| P6-B | Go ticker | notifications | after 0 | `apps/notifications-server/autosend.go`, `autosend_test.go`, `main.go` (start it; health component) |
| P6-C | Admin API, card, prompt, Needs attention | web UI | after 0 | `apps/web/lib/fhir/autosend/admin.ts` (+ test), `app/api/admin/data-exchange/auto-send/**`, `lib/fhir/send/job.ts` (create a job from an id list), `components/adminDashboard/sections/data-exchange/AutoSend*.tsx`, `useAutoSendViewModel.ts`, `usePageVisible.ts` (moved out of `DataExchangeViewModel.ts`), `connectionApi.ts` |
| P6-D | End-to-end | test infra | after A–C | `scripts/openemr-test/e2e/phase-6.ts`, `phase-6-test-install.sh`; reports for `testing.md` |
| P6-E | Docs | docs | after C | pages in `docs-section.md` → Phase 6 |

A, B and C at once. C codes against the P6-0 types and the `runTick` stub; B against its own
`httptest` tick server using the `TickAnswer` shape. D after all three merge; E with D.

### P6-0 · Contract (lead)

- [x] Schema (`db/schema/dataExchange.ts`) and one migration (the auto-send queue migration):
  `fhir_auto_send`, `fhir_outbox`, the 5 indexes (Data model). Baseline; `db:check`; journal.
- [x] `autosend/types.ts`: `AutoSendMode`, `OutboxState`, `PauseReason`, `StartChoice`,
  `TickSource`, `SendSource`, `AutoSendState`, `PatientSendKind`, `AutoSendSettings`, constants
  (`TICK_EVERY_MS` 15 000, `TICK_MIN_MS` 1 000, `TICK_MAX_MS` 5 min, `TICK_BUDGET_MS` 8 000,
  `TICK_LEASE_MS` 20 000, `PATIENT_LOCK_MS` 20 000, `BUSY_RETRY_MS` 5 000, `SCAN_OVERLAP_MS`
  10 min, `QUIET_DEFAULT_S` 900, `MAX_WAIT_DEFAULT_S` 3 600, `BACKOFF_BASE_MS` 30 000,
  `BACKOFF_MAX_MS` 1 h, `ROW_RETRY_MS` [5 min, 15 min, 1 h, 1 h], `TICKER_SILENT_MS` 2 min,
  `STUCK_NOTICE_MS` 24 h, `OLD_WEB_WAIT_MS` 5 min, the log action and detail words).
- [x] `autosend/api.ts`: `AUTO_SEND_ROUTES`, `TickAnswer`, `AutoSendStatus`,
  `AutoSendSettingsRequest`, `StartPrompt`, `StartChoiceRequest`/`Response`, `RetryRequest`,
  `QueueRow`, `QueueListResponse`, `QUEUE_PAGE_SIZE`. Shapes only, no route handlers: each route
  belongs to the package that builds it.
- [x] `autosend/rules.ts` (pure, tested): `nextSendAt`, `mergeChange`, `scanFrom`,
  `connectionBackoffMs`, `rowRetryDelayMs`, `outcomeState`, `attentionReasons`,
  `patientSendKind`, `mayAutoSend`, `inScope`, `pauseClearedBy`, `canAdminResume`,
  `autoSendState`, `isTickerSilent`, `isStuck`, `clampNextInMs`.
- [x] `autosend/tables.ts`: `CHANGE_TABLES` and `NOT_WATCHED`; tests: every table `loadSendData`
  reads is in one of them, and each watched table has an `updated_at` index in the baseline.
- [x] `autosend/settings.ts`: `settingsFromRow(row | undefined, connectionId)` (no row = off).
- [x] `autosend/tick.ts` stub: `runTick({ from, db?, now?, budgetMs?, serverUrl? })` answers
  "off".
- [x] `send/types.ts`: `SendJobOptions.selection` also takes `AutoSendStartSelection` (the Q112
  run).
- [x] `lib/backup/tables.ts`: says the two tables stay out of backups, and why.
- **Done when:** merged; a scratch DB from baseline has the tables; a DB migrated from
  `openemr` HEAD has no settings row and nothing queued; web types at baseline; tests pass.
  Checked 2026-12-14 (log.md); merge pending.

### P6-A · Scan, drain, tick, locks, token refresh, backoff, pauses, notice

- [x] `autosend/scan.ts`: the scan of AD2 over `CHANGE_TABLES`, from `scanFrom(...)`, in scope
  only, one query per table, upserting rows with `mergeChange`; moves `scanned_until`.
- [x] `autosend/drain.ts` and `tick.ts` (replaces the stub): the flow above with the lease (AD4),
  quiet period (AD6), backoff (AD7), pauses (AD8), scope and file rule (AD9, `patientSendKind`),
  overwrite off (AD10), `outcomeState` for the row's state; one step of the Q112 run when time is
  left (Q127).
- [x] `app/api/data-exchange/internal/auto-send/tick/route.ts`: service key in constant time;
  `runTick` with `from: "ticker"` (sets `ticker_seen_at`).
- [x] Patient lock: `send/step.ts` claims the patient's queue row (`locked_until`) before
  `sendPatient` and waits ("busy, trying again") if automatic sending holds it; a manual result
  also updates `last_result`, `sent_through` and the state (one place shows each patient's
  latest outcome).
- [x] Token refresh under a row lock, newest token wins; access tokens reused within a process
  (AD5). Test: two clients refreshing at once against the stub server both end signed in.
- [x] Pause hooks: completing a send sign-in clears `sign_in`; a successful certificate check
  clears `certificate`; restore sets `restore` (Q117); disconnect removes both tables' rows
  (cascade).
- [x] Log rows per AD12; console lines with counts only.
- [x] Q118: one in-app notice to admins (`notificationService`, as the import summary does) when
  `isStuck` turns true; one per episode (`stuck_notified_at`).
- [x] Write-path audit (AF4): list in the log every update of a watched table that changes a
  sent column without setting `updated_at`, and fix those (each also breaks manual sends).
- [x] Tests (scratch DB, stub OpenEMR, injected clock): quiet period and the one-hour cap; edited
  twice → one send; out of time → resumes; changed during the send → sent again after a new
  quiet period; OpenEMR down → backoff doubling to 1 h, then drains oldest first; auth → paused,
  sign-in clears it; changed in OpenEMR → needs attention, not overwritten; file-imported
  patient → from_file, not created; not-ready patient waits; Off drops waiting rows, On starts
  from now; two ticks at once → one runs; manual send and tick on the same patient → no
  duplicate; restore → paused `restore`.
- **Done when:** the tests pass; a seeded patient changed on a scratch stack reaches the stub
  OpenEMR after the quiet period with only the tick route being called.
  Checked 2026-12-14 (log.md, P6-A): AUTOSEND suite 14 tests; live run against the local
  OpenEMR 8.6.0 with only the tick route called. Merged (42bcb54).

### P6-B · Go ticker

- [x] `autosend.go`: a loop started in `main` before the bots, whatever tokens are set. POST the
  tick route with the service key; follow `nextInMs` (`TICK_MIN_MS` floor, `TICK_MAX_MS`
  ceiling); on 404 wait 5 min and log once; on network errors wait 15 s, then 30, 60, up to
  5 min; never log bodies.
- [x] `/health`: component `openemr_auto_send` (`ok` after a 2xx within 5 minutes, `down`
  otherwise, `not_configured` when the answer says off), left out of `healthStatus`'s unhealthy
  rule (AD13).
- [x] Tests: hint followed, floor and ceiling, 404 back-off, shutdown on context end, health
  words, the unhealthy rule ignoring the component.
- [x] Proposed `apps/notifications-server/CLAUDE.md` lines (the loop, the route, the health
  component) to the lead for `questions.md` → Blocked edits.
- **Done when:** `go vet ./... && go test ./...` pass; against a scratch web app the server
  ticks every 15 s with no bot tokens set.
  Checked 2026-12-14 (log.md, P6-B): vet and `go test -race` pass (also on Go 1.23); live run
  against a fake web app and a real dev server without the route. Merged (e796faa).

### P6-C · Admin API, card, prompt, Needs attention

- [x] `autosend/admin.ts`: status (`AutoSendStatus`, counts per state, oldest waiting, sent in
  24 h), settings writes (on/off/scope with `on_since`, off drops waiting rows), the Q112 prompt
  counts and choice (`send_existing` creates the run through a new `createSendJobFor(actor, ids,
  selection)` in `send/job.ts`), pause/resume (`canAdminResume`), retry, the queue list. Log
  rows per AD12.
- [x] The admin routes in the contract, with the confirm rule, 401/403 and a route test.
- [x] The card (Admin screen above), View + ViewModel like the other panels; the page fallback
  reuses `usePageVisible` (moved to its own file) and stops when `isTickerSilent` is false again.
- [x] Browser pass on a scratch stack, light and dark, as admin and as non-admin (403).
- **Done when:** an admin turns it on for one mission, answers the prompt both ways, sees a change
  go from waiting to sent, sees a "Needs attention" row and its Send by hand, pauses, resumes and
  turns it off.
  Checked 2026-12-14 (log.md, P6-C) with the tick stub: states set by SQL; the Q112 send ran
  for real against the local OpenEMR. Waiting → sent by itself is left to P6-D. Merged (acfca8e).

### P6-D · End-to-end

- [ ] `phase-6.ts` against a scratch stack, the Go server and the local OpenEMR 8.6.0, quiet
  period 5 s and cap 20 s set in the DB: turn on (all patients) and choose "send existing" → the
  run sends never-sent ready patients; create a patient with an allergy → in OpenEMR after the
  quiet period; edit a note twice inside the quiet period → one new version; keep editing past
  the cap → sent at the cap; stop OpenEMR while editing three patients → backoff visible, then
  they drain oldest first; change a sent allergy in OpenEMR, then in Firstline → needs
  attention, OpenEMR's value kept; a file-imported patient changed → from_file, not created;
  switch off mid-drain → no request after the current patient; pull afterwards → nothing new.
- [ ] Rerun `phase-1.ts` … `phase-5.ts`.
- [ ] `phase-6-test-install.sh` like `phase-4-test-install.sh`, against the test install's
  notifications server and the remote test OpenEMR over HTTPS.
- **Done when:** `phase-6.ts` passes twice in a row locally and once on the test install.

### P6-E · Docs

- [x] `openemr/send.mdx`: the automatic part (what it sends, the 15-minute wait and one-hour cap,
  the prompt, what needs a person, pause and off, the notifications server it relies on);
  `openemr/index.mdx` status row; the admin data-exchange page.
- [x] `leadership/data-and-privacy.mdx`, "When" cell of the OpenEMR row: add "or automatically
  after each change" (Q120). Before/after in `questions.md` → Wording; published with the docs,
  Kyle reviews after.
- [x] Screenshots of the card and the prompt from the seeded stack.
- **Done when:** code-refs, shots and docs build pass.
  Checked 2026-12-14 (log.md, P6-E): code-refs 121 refs pass, shots 107/137, build 227 pages,
  no dead internal links. Also: the notifications-server service page, backups, overview,
  running and security pages. Status row set to Being built; the lead flips it at the phase check.

## Phase check (lead)

- [ ] Web types at baseline, web tests, shared tests, DB suites on a scratch DB; Go vet and
  tests; `db:check`, `db:baseline:check`; commitlint.
- [ ] A DB migrated from `openemr` HEAD with seed data: no settings row, queue empty, the 5
  indexes present; nothing is sent after deploy until turned on.
- [ ] `phase-6.ts` twice locally, then `phase-1` … `phase-5`.
- [ ] Deploy to the test install (`run.sh install --name t2 --keep -- --branch openemr`),
  `SOURCE_COMMIT` equal to HEAD, seed; `phase-6-test-install.sh` once against the remote
  OpenEMR over HTTPS; the notifications server there ticks with no bot tokens.
- [ ] Deploy overlap on t2: redeploy web while automatic sending is on and a change waits → it
  is sent once, after the redeploy.
- [ ] Browser pass on t2, light and dark, as admin, non-admin and signed out: the card, the
  confirm dialog, the prompt, each list, pause, resume, off; a patient changed on web and one
  changed on the simulator both reach OpenEMR (screenshots inside OpenEMR for Kyle).
- [ ] No server log line holds a made-up patient name or OpenEMR error text during a failing
  automatic send (grep the dev log and the notifications server log).
- [ ] Every Phase 6 edge case in the README has a test or a `testing.md` line.
- [ ] Tell Kyle: automatic sending relies on the notifications server; the privacy row (Q120)
  is published for his review.

## Done when

- A patient created in Firstline with an allergy shows in the test OpenEMR about 15 minutes
  after the last change (plus one tick), with nobody on the admin page; a patient edited
  without a break is sent no later than an hour after the first change.
- Turning it on asks about existing patients; "send now" runs a normal send of the never-sent
  ready ones.
- Stopping OpenEMR for a while and starting it again sends the waiting patients, each in its
  usual order, without a person.
- Switching it off stops sending after the patient in progress; nothing is sent after that.
- A change made in OpenEMR is never overwritten by automatic sending; the admin sees it under
  "Needs attention".
- Deploying this phase sends nothing until an admin turns it on.

## Edge cases

The rows are in the README → Edge cases → "Automatic sending (Phase 6)"; packages tick them off
there (A, B, C, D as named).

## Open questions (in questions.md)

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q126 | "Send the existing patients now" (Q112): which patients? | Those in scope never sent to this server, ready, and not from a file. Patients sent before keep any unsent older changes until they change again (or an admin sends them by hand) | P6-C |
| Q127 | That run with nobody on the admin page | The ticker steps it too, after the due queue rows, so it finishes overnight | P6-A |
| Q128 | Resuming after a backup restore (Q117) | Shows the same prompt again: restored rows keep their old times, so the scan doesn't see them as changes | P6-C |

---
