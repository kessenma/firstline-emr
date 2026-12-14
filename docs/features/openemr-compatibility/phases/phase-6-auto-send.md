# Phase 6: changes sent to OpenEMR automatically

> Draft, planned 2026-12-14 from a read of `openemr` at fb302c4. No code yet. Questions
> Q111–Q121 carry defaults; Kyle answers them on the survey page. Packages start after P6-0.

**Read first: three lines elsewhere change if this plan is kept**:

- **D17** says the outbox "gets a row when a mapped record changes". This plan keeps one row
  per *patient*, found by a scan of `updated_at` rather than written by each write path (AD1,
  AD2). Reword D17 to "one queue row per changed patient, found by a scan".
- **The outline** (`phase-4-to-7-outline.md` → Phase 6) says rows are "written from
  `lib/clinical/listItems.ts` and the patient write paths": that is 63 call sites in 30 files
  (AF5). Dropped for the scan.
- **The outline** also says the notifications server is "unhealthy only when automatic sending
  is on and the web app can't be reached". This plan reports it on `/health` but never counts it
  as unhealthy (AD13).
- **The outline's Done when** says "within a minute". With the 2-minute quiet period (AD6,
  Q113) it becomes "within a few minutes".

---

When an admin turns automatic sending on, any change to a patient in scope (all patients or
chosen missions, Kyle) reaches OpenEMR within a few minutes, through the same per-patient send
code as **Send to OpenEMR** (Phase 3, 4). The notifications server knocks on the web app every
15 seconds; the web app finds changed patients, waits until a patient has been quiet for a
moment, and sends them one at a time. OpenEMR being down only delays things. An admin sees what
is waiting, what was sent, and what needs a person.

- Depends on: Phase 3 (send), Phase 4 (visits, vitals, labs, prescriptions in send). Not on the
  phone phases: phones change nothing here.
- Read: README → F13, D7, D10, D11, D17, D19, Edge cases (Connection and delivery); `phase-3-connect-pull-send.md`
  (send order, pending links); `phase-4-visits.md` → P4-C; `fhir-mapping.md` → V6 (refresh
  token rotation); `questions.md` → Q35, Q38, Q54, Q82, Q91; `apps/notifications-server/CLAUDE.md`;
  `apps/web/lib/staff-bot/outbox.ts` and `apps/notifications-server/outbox.go` (the queue
  pattern); skill `firstline-web-verify`.
- Not in this phase: sending to more than one server (one connection per install today); live
  sync from OpenEMR back (non-goal); choosing record types to send (README → "Deliberately not
  there"); overwriting changes made in OpenEMR without a person (AD10); anything on the phone.

## Findings (recon, December 2026)

| # | Finding | Where | Consequence |
|---|---|---|---|
| AF1 | The web app does no work on its own. Jobs move only while an admin's Data exchange page is open and in front: it calls `/step` with a 250 ms gap and stops when the tab is hidden. No `instrumentation.ts`; the only `setInterval`s on the server are cache clean-ups and SSE heartbeats | `components/adminDashboard/sections/data-exchange/DataExchangeViewModel.ts` (`usePageVisible`, `STEP_GAP_MS`), `lib/messageCache.ts`, `app/api/*/realtime/route.ts` | Something outside a request has to start the sending (AD3) |
| AF2 | The notifications server's only loop, the staff bot outbox (LISTEN plus a 5 s poll; backoff 5 s, 30 s, 2 min, 10 min; 5 attempts), starts only when `STAFF_BOT_TOKEN` is set. `FollowUpCron` is defined but never started. The server already calls the web app with the service key (`api.go`, 4 routes; `cron.go`) at `API_BASE_URL` (`http://web:3000` in the starter stack) | `apps/notifications-server/staffbot.go` (`Start` → `outbox.Run`), `main.go`, `cron.go`, `docker-compose.yaml` | The new loop must start whatever bot tokens are set. No new env var: `API_BASE_URL` and `FIRSTLINE_SERVICE_KEY` are already required there |
| AF3 | Every send step builds a new client from the stored row and refreshes the token. OpenEMR rotates the refresh token on every use and revokes the old one (V6). Refreshes are one at a time only inside one client object | `lib/fhir/send/index.ts` (`makeSendClientFactory`), `lib/fhir/remote/connection.ts` (`clientFromConnection`), `remote/auth.ts` (`inFlight`) | Two senders at once (a manual run and automatic sending, or two web containers during a deploy) can refresh with the same token; the loser gets "sign in again". Fixed in P6-A for both (AD5) |
| AF4 | Send already decides "unchanged" by comparing a row's `updated_at` with its link's `last_synced_at`. `updated_at` has no database on-update default; app code sets it | `lib/fhir/send/plan.ts` (`decide`), `db/schema/*.ts` | A scan of `updated_at` finds exactly what a manual send would send (AD2). A write that forgets `updated_at` is already missed by manual sends |
| AF5 | 63 Drizzle insert/update/delete calls on the 8 sendable tables, in 30 files under `app/` and `lib/` (tests excluded): `patients` 21 (17 files), `rx_orders` 10 (8), `notes` 9 (4), `patient_encounters` 9 (4), `patient_observations` 6 (3), `patient_list_items` 4 (1), `med_orders` 2 (2), `rx_order_items` 2 (1). Restore writes through its own generic insert. Phones write through the same web routes: `patients` by route; notes, list items, visits and observations by their special handlers; med and rx orders are read-only there | grep, December 2026; `apps/mobile/src/services/powersync/uploadRoutes.ts` | Writing a queue row in every write path means 30 files now and a silent miss for the next new one (AD2). Phones need nothing new (AD14) |
| AF6 | An `updated_at` index exists on 3 of the 8 tables (`patient_list_items`, `patient_encounters`, `patient_observations`); not on `patients`, `notes`, `med_orders`, `rx_orders`, `rx_order_items` | `db/baseline/schema.sql` | P6-0 adds the 5 missing indexes so the scan stays cheap |
| AF7 | Send works per patient in a fixed order (Patient → lists → orders → visits → vitals → prescriptions → surgeries → notes → summary). A patient cut off by the step budget resumes; what it already sent reads as unchanged. Pending links stop duplicates after a lost answer | `lib/fhir/send/plan.ts`, `execute.ts`, `step.ts` | One queue row per patient gives order per patient and "latest wins" for free, and the drain can stop at any budget edge (AD1) |
| AF8 | One connection per install (`fhir_connections.singleton`; send reads `.limit(1)`). The connection is not in backups, on purpose | `db/schema/dataExchange.ts`, `lib/fhir/send/job.ts`, `lib/backup/tables.ts` | Settings live on the connection row: disconnecting or restoring can't bring back an old "on" (AD14) |
| AF9 | An edited sent note is uploaded again as a new version, and the labs and summary documents get a new copy on any change: OpenEMR can't replace a document (D6, O11) | `lib/fhir/send/notes.ts`, `labs.ts`, `summary.ts` | Sending each save at once could leave several versions in OpenEMR. A short quiet period first (AD6, Q113) |
| AF10 | Manual send: 3 retries inside the step (0.5, 1, 2 s), then the job pauses 30 s doubling to 10 min. README asks for "backoff up to 1 h" for automatic sending | `execute.ts` (`RETRY_DELAYS_MS`), `step.ts` (`PAUSE_BASE_MS`, `PAUSE_MAX_MS`) | Automatic sending gets its own connection-level backoff to 1 h (AD7) |
| AF11 | A patient imported from a file links to the file's system, not to the connected server's. Sending it creates a new patient in OpenEMR, even when the file came from that same OpenEMR (README → "imported by file and then pulled", Q37) | `lib/fhir/import/apply.ts`, `send/plan.ts` | Never created automatically; an admin sends it by hand after checking (AD9) |
| AF12 | One `data_exchange_log` row per patient sent | `lib/fhir/send/step.ts` (`logSend`) | Kept for automatic sends (Q116); the log grows with chart activity |
| AF13 | `fhir_jobs` holds manual runs and Past runs lists them; a job needs a step function or the runner fails it | `lib/fhir/jobs/runner.ts`, `registry.ts` | Automatic sends don't make job rows; results live on the queue row (AD12) |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| AD1 | **One queue row per patient** (`fhir_outbox`), not per record. The send reads the patient's latest rows when it runs | AF7: order per patient and "edited twice, sent once" come free; send already works per patient | A row per changed record: coalescing and ordering would redo `plan.ts` |
| AD2 | **A scan finds changed patients.** Each tick reads patient ids with `updated_at` past a per-connection mark, in each of the 8 tables, and upserts their queue rows. It re-reads the last 10 minutes each time, so a slow transaction or a second web process's clock can't slip past; re-finding a patient is harmless | AF4, AF5, AF6: it covers phones, imports, webhooks and any future write path, adds no work to clinical writes, and matches manual send's own rule | Writing rows in every write path (30 files, silent misses). Database triggers (a new kind of object in this schema; fire inside every write, restore and import; same column noise as the scan). Comparing every patient each tick (cost grows with the server) |
| AD3 | **The notifications server knocks; the web app works.** A Go loop POSTs a tick route every 15 s, or sooner when the answer says work is left (`nextInMs`, 1 s floor, 5 min ceiling). It starts whatever bot tokens are set. All logic stays in TypeScript next to the send code. When no tick has come for 2 minutes, an open Data exchange page drives ticks itself (D7 pattern) | AF1, AF2: one process already running on every install, with the key and address wired; nothing moves at night otherwise | A timer inside the web app (runs in every web container and in `next dev`; Next has no supported long-running scheduler). Ticks only from user requests (nothing happens when OpenEMR comes back at 3 a.m.) |
| AD4 | **One tick at a time, one send per patient at a time.** The tick takes a lease on the connection row (atomic update, like `claimJob`). The queue row's `locked_until` is the patient lock, and manual send steps claim the same row before sending a patient | Two web versions during a deploy, a manual run and the ticker must not send one patient twice | Postgres advisory locks (held per pool connection across network calls) |
| AD5 | **Token refresh is one at a time across processes.** Refresh reads the stored token again under `SELECT … FOR UPDATE` on the connection row, uses the newest one, saves the rotated one in the same transaction. A process reuses an access token until shortly before it expires | AF3. Also fixes the same race for manual runs | Living with it (automatic sending would pause itself with "sign in again") |
| AD6 | **Quiet period.** A changed patient is sent once it has had no change for 2 minutes, and at most 15 minutes after its first unsent change. Stored per connection (`auto_send_quiet_seconds`, not shown in the UI) so the end-to-end test can shorten it | AF9: a nurse entering six labs makes one labs document, not six | Sending at once (versions pile up in OpenEMR). A long wait (staff expect "a few minutes") |
| AD7 | **Backoff.** Can't reach OpenEMR, 5xx, 429: the whole connection waits 30 s, doubling to 1 h, and keeps trying while on. An unexpected error for one patient: that row waits 5 min, 15 min, 1 h, 1 h, then shows as failed (Retry button). Refused, changed in OpenEMR, not ready: no retry until the patient changes again or an admin presses Retry | README row "OpenEMR down for a day"; AF10. A down server isn't a patient problem, so it isn't counted per patient | Per-row backoff only (every patient would knock on a down server) |
| AD8 | **Pause and Off are different.** Pause (admin): the scan keeps finding, nothing is sent, the queue keeps. Off: nothing found or sent; waiting rows are dropped, so "On" again always means "changes from now". Automatic pauses with a reason: sign-in needed, certificate changed or expired (Q35, Q91), server too old to send, a backup restored (Q117). Signing in again or checking the certificate clears its own pause | Kyle: switching off stops sends at once. A pause shouldn't lose a day of changes | One switch only (an admin couldn't stop sending for an hour without losing the queue) |
| AD9 | **Who is sent.** Off (default), all patients, or chosen missions (Kyle), checked when each patient is sent. A patient in scope that was never sent is created when it changes and is ready (Q111). Not created automatically: a patient linked to another system and not to this server (AF11). Not ready: waits, counted. Turning it on (or adding a mission) starts from "now"; the confirm dialog offers a one-off normal send run for the patients in scope never sent (Q112) | Kyle's choice of scope; "changes" means changes; a big first send belongs in a visible run | Sending every patient in scope at switch-on (thousands of requests nobody watches) |
| AD10 | **Changes made in OpenEMR are never overwritten automatically.** Automatic sends always run with overwrite off; an item changed there puts the patient under "Needs attention"; an admin sends that patient by hand with overwrite (Q114). Records that came from OpenEMR are never written (D10) | Overwriting a clinician's edit in OpenEMR without a person is the worst failure here | Firstline always wins |
| AD11 | **Removals as today.** Removed (entered in error) items go as in a manual send (status, end date, "Removed in Firstline" title, Q38, Q82). A note or patient deleted outright in Firstline: nothing in OpenEMR (Q119) | Same rules for both ways of sending | Deleting in OpenEMR (no FHIR delete; D10) |
| AD12 | **Results live on the queue row; log rows stay per patient.** `fhir_outbox.last_result` keeps the content-free per-patient report (the `SendPatientReport` shape). Past runs keeps showing manual runs only. D19: one `send` log row per patient sent, detail "automatic", user = the admin who turned it on; on, off, pause, resume and scope changes as `auto_send` rows. Server console lines carry counts and error class names only | AF12, AF13; D19 | A `fhir_jobs` row per tick (floods Past runs) |
| AD13 | **Health.** The Go `/health` lists `openemr_auto_send` (`ok`, `down`, `not_configured`) but it never makes the server unhealthy. The admin card shows when the ticker was last seen | A restart doesn't fix the web app and would stop the bots; a web deploy would flap it | The outline's "unhealthy when the web app can't be reached" |
| AD14 | **Phones: nothing new. Backups: nothing new.** Phone writes reach the same routes and the scan finds them. `fhir_outbox` is not backed up (a queue; the scan rebuilds it); the connection's settings aren't either (AF8) | No app release; restore can't turn sending on | Backing up the queue (stale due times, rows for a server chosen long ago) |
| AD15 | **Deploys overlap safely.** The migration adds an empty table and columns that default to off, so deploying changes nothing until an admin turns it on. Go meeting a 404 (web not updated yet) waits 5 minutes and logs once. The lease keeps two web versions from draining together. Web and notifications server can deploy in either order | Production deploys them as separate resources | Requiring a deploy order |

## Data model (P6-0)

`fhir_outbox` (server-only; never in sync rules or backups):

| Column | Notes |
|---|---|
| `id` | uuid |
| `connection_id` | cascade on disconnect |
| `patient_id` | cascade on patient delete; unique with `connection_id` |
| `state` | `waiting`, `sending`, `sent`, `needs_attention`, `not_ready`, `failed` |
| `first_changed_at` | oldest unsent change (for "oldest waiting" and the 15-minute cap) |
| `changed_at` | newest change the scan saw |
| `due_at` | end of the quiet period or the row's retry time |
| `attempts` | unexpected errors in a row (AD7) |
| `locked_until` | patient lock, shared with manual send steps (AD4) |
| `last_sent_at`, `last_result` (jsonb, content-free), `last_error` (content-free) | |
| `created_at`, `updated_at` | index (`state`, `due_at`) |

`fhir_connections`, new columns (defaults make the migration a no-op): `auto_send` (`off`, `all`,
`missions`; default `off`), `auto_send_mission_ids` (jsonb array), `auto_send_changed_by_id`,
`auto_send_changed_at`, `auto_send_paused_reason` (`admin`, `sign_in`, `certificate`, `version`,
`restore`, or null), `auto_send_retry_at` and `auto_send_failures` (connection backoff),
`auto_send_scanned_until`, `auto_send_lease_until`, `auto_send_last_tick_at`,
`auto_send_last_tick_from` (`ticker`, `admin_page`), `auto_send_quiet_seconds` (default 120).

Indexes on `updated_at` for `patients`, `notes`, `med_orders`, `rx_orders`, `rx_order_items`
(AF6).

Checklist (README → "Checklist for every new table"): migration and journal, baseline: yes.
`TABLE_COLUMN_MAPS` and restore: no (AD14; say so in `lib/backup/tables.ts`'s comment). Sync
rules, phone schema, upload route: no. Patient delete: cascade. Seed: no. PDF, FHIR mapper,
`support.ts`: no.

## Flow

```
Go ticker ── every 15 s or nextInMs ── POST /api/data-exchange/internal/auto-send/tick (service key)
web tick, within the step budget (8 s):
  1. take the connection lease; busy → { nextInMs: 5000 }
  2. off, not signed in, paused, or backing off → { state, nextInMs: until it could change }
  3. scan: patient ids with updated_at > scanned_until − 10 min in the 8 tables, in scope
     → upsert fhir_outbox (changed_at, first_changed_at, due_at = quiet period, state waiting)
     → scanned_until = the scan's start time
  4. drain: claim the due row with the oldest first_changed_at (locked_until) → scope check
     → readiness → loadSendData → sendPatient (overwrite off, deadline = budget)
       done                → sent (or needs_attention / not_ready), log row, clear attempts
       out of time         → stays waiting, due now (resumes next tick)
       changed meanwhile   → stays waiting with a new quiet period (latest wins)
       transient / unreachable → connection backoff, row back to waiting, stop draining
       auth / certificate  → pause with reason, stop draining
       unexpected error    → row backoff (AD7)
  5. release the lease → { state, waiting, sent, nextInMs: 0 if due rows are left }
```

## Route contract

| Route | Does | Notes |
|---|---|---|
| `POST /api/data-exchange/internal/auto-send/tick` | One tick | Service key, compared in constant time (pattern: `lib/setup/setupCode.ts`); same place as `app/api/staff-bot/internal/*`. Answers `{ state, waiting, sentThisTick, nextInMs }`, no patient ids |
| `GET /api/admin/data-exchange/auto-send` | Status: mode, missions, state and reason, counts per state, oldest waiting, next try, sent in the last 24 h, ticker last seen | Admin only |
| `PUT /api/admin/data-exchange/auto-send` | `{ mode, missionIds, confirmServer, sendNeverSentNow }` | `confirmServer` must equal the connection's address; refused without a send sign-in or below 8.5. `sendNeverSentNow` creates a normal send job and returns its id |
| `POST /api/admin/data-exchange/auto-send/pause`, `/resume` | Admin pause | Logged |
| `POST /api/admin/data-exchange/auto-send/retry` | `{ patientId? }`: one row, or every failed and needs-attention row | Due now |
| `POST /api/admin/data-exchange/auto-send/tick` | The page fallback (AD3) | Admin only; same answer as the internal tick |
| `GET /api/admin/data-exchange/auto-send/patients?state=&cursor=` | Rows: record number, name, state, since, content-free reasons | Names through `lib/fhir/send/names.ts`'s lookup, no log row |

## Admin screen

A card **Automatic sending** in Data exchange, under the connection (P6-C):

- Off / All patients / Chosen missions (mission picker). Turning on asks for confirmation that
  names the server and the number of patients in scope, with an unticked "Also send the N
  patients never sent" (AD9).
- One line of state: "On: 3 waiting, oldest 2 min", "Paused: sign in to OpenEMR again",
  "Waiting for OpenEMR, next try 14:05", "Off".
- Counts: waiting, sent in the last 24 hours, needs attention, not ready, failed. Each opens
  its list (record number, name, since, reason); a row has **Send by hand** (opens the existing
  send flow for that patient, with overwrite) and **Retry**.
- "Background sender last seen 20 s ago". After 2 minutes: "The background sender (notifications
  server) isn't running. Sending moves only while this page is open."
- Buttons: Pause / Resume.
- Deliberately not there: per-record choices, reordering the queue, overwrite from automatic
  sending, a second server, editing the quiet period.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P6-0 | Contract: table, columns, indexes, types, route shapes, stubs | lead | first | schema, migration, baseline, `lib/backup/tables.ts` comment, `apps/web/lib/fhir/autosend/types.ts`, stubs named below |
| P6-A | Scan, drain, tick, locks, token refresh, backoff, pauses | server | after 0 | `apps/web/lib/fhir/autosend/**` (not `types.ts`), `app/api/data-exchange/internal/auto-send/**`, `lib/fhir/send/step.ts` (patient lock), `lib/fhir/remote/auth.ts`, `remote/connection.ts`, `send/index.ts`, `app/api/admin/data-exchange/connection/callback/route.ts` and `certificate/route.ts` (clear their pause), `lib/backup/restoreService.ts` (pause hook) |
| P6-B | Go ticker | notifications | after 0 | `apps/notifications-server/autosend.go`, `autosend_test.go`, `main.go` (start it; health component) |
| P6-C | Admin API and card | web UI | after 0 | `app/api/admin/data-exchange/auto-send/**`, `components/adminDashboard/sections/data-exchange/AutoSend*.tsx`, `useAutoSendViewModel.ts`, `connectionApi.ts` |
| P6-D | End-to-end | test infra | after A–C | `scripts/openemr-test/e2e/phase-6.ts`, `phase-6-test-install.sh`; reports for `testing.md` |
| P6-E | Docs | docs | after C | pages in `docs-section.md` → Phase 6 |

A, B and C at once; C codes against the P6-0 status shape and stub routes; B against a stub
tick route. D after all three merge; E with D.

### P6-0 · Contract (lead)

- [ ] Schema and one migration: `fhir_outbox`, the `fhir_connections` columns, the 5 indexes
  (Data model). Baseline; `db:check`; journal. Don't hard-code the migration number.
- [ ] `lib/fhir/autosend/types.ts`: `AutoSendMode`, `OutboxState`, `PauseReason`,
  `AutoSendStatus` (the GET shape), `TickAnswer`, constants (`TICK_EVERY_MS` 15 000,
  `SCAN_OVERLAP_MS` 10 min, `QUIET_DEFAULT_S` 120, `QUIET_MAX_MS` 15 min,
  `BACKOFF_BASE_MS` 30 000, `BACKOFF_MAX_MS` 1 h, `ROW_RETRY_MS` [5 min, 15 min, 1 h, 1 h],
  `TICKER_SILENT_MS` 2 min).
- [ ] The list of sendable tables and their patient column in one place
  (`autosend/tables.ts`), with a test that every table `send/load.ts` reads is in it.
- [ ] Stubs: `autosend/tick.ts` (`runTick(deps): Promise<TickAnswer>`), the routes above
  answering fixed shapes.
- **Done when:** merged; a scratch DB from baseline has the table and columns; a DB migrated
  from `openemr` HEAD has auto-send off and nothing queued; web types at baseline.

### P6-A · Scan, drain, tick, locks, token refresh, backoff, pauses

- [ ] `autosend/scan.ts`: the scan of AD2, in scope only, one query per table, upserting
  queue rows; moves `auto_send_scanned_until`.
- [ ] `autosend/drain.ts` and `tick.ts`: the flow above, with the lease (AD4), quiet period
  (AD6), backoff (AD7), pauses (AD8), scope and file-import rule (AD9), overwrite off (AD10).
- [ ] Patient lock: `send/step.ts` claims the patient's queue row (`locked_until`) before
  `sendPatient` and answers "busy, trying again" if automatic sending holds it; a manual result
  also updates `last_result` (one place shows each patient's latest outcome).
- [ ] Token refresh under a row lock, newest token wins; access tokens reused within a process
  (AD5). Test: two clients refreshing at once against the stub server end signed in.
- [ ] Pause hooks: completing a send sign-in clears `sign_in`; a successful certificate check
  clears `certificate`; restore sets `restore` (Q117); disconnect deletes the rows (cascade).
- [ ] Log rows per AD12; console lines with counts only.
- [ ] Q118: one in-app notice to admins (`notificationService`, as the import summary does)
  when sending has been paused or unable to reach OpenEMR for 24 hours; one per episode.
- [ ] Write-path audit (AF4): list in the log every update of a sendable table that changes a
  sent column without setting `updated_at`, and fix those (each also breaks manual sends).
- [ ] Tests (scratch DB, stub OpenEMR, injected clock): quiet period and cap; edited twice →
  one send; out of time → resumes; changed during the send → sent again after a new quiet
  period; OpenEMR down → backoff doubling to 1 h, then drains oldest first; auth → paused, sign-in
  clears it; changed in OpenEMR → needs attention, not overwritten; file-imported patient not
  created; not-ready patient waits; Off drops the queue, On starts from now; two ticks at once →
  one runs; manual send and tick on the same patient → no duplicate.
- **Done when:** the tests pass; a seeded patient changed on a scratch stack reaches the stub
  OpenEMR after the quiet period with only the tick route being called.

### P6-B · Go ticker

- [ ] `autosend.go`: a loop started in `main` before the bots, whatever tokens are set. POST the
  tick route with the service key; follow `nextInMs` (1 s floor, 5 min ceiling); on 404 wait
  5 min and log once; on network errors wait 15 s, then 30, 60, up to 5 min; never log bodies.
- [ ] `/health`: component `openemr_auto_send` (`ok` after a 2xx within 5 minutes, `down`
  otherwise, `not_configured` when the answer says off), left out of `healthStatus`'s unhealthy
  rule (AD13).
- [ ] Tests: hint followed, 404 back-off, shutdown on context end, health words.
- [ ] Proposed `apps/notifications-server/CLAUDE.md` lines (the loop, the route, the health
  component) to the lead for `questions.md` → Blocked edits.
- **Done when:** `go vet ./... && go test ./...` pass; against a scratch web app the server
  ticks every 15 s with no bot tokens set.

### P6-C · Admin API and card

- [ ] The admin routes in the contract, with the confirm rule, logging and 401/403.
- [ ] The card (Admin screen above), View + ViewModel like the other panels; the page fallback
  reuses `usePageVisible` (move it out of `DataExchangeViewModel.ts` so both can import it) and
  stops when the ticker is seen again.
- [ ] Browser pass on a scratch stack, light and dark, as admin and as non-admin (403).
- **Done when:** an admin turns it on for one mission, sees a change go from waiting to sent,
  pauses, resumes and turns it off.

### P6-D · End-to-end

- [ ] `phase-6.ts` against a scratch stack, the Go server and the local OpenEMR 8.6.0, quiet
  period set to 5 s in the DB: turn on (all patients); create a patient with an allergy → in
  OpenEMR within a minute; edit a note twice inside the quiet period → one new version; stop
  the OpenEMR container for 5 minutes while editing three patients → backoff visible, then they
  drain in order after it starts; change a sent allergy in OpenEMR, then in Firstline → needs
  attention, OpenEMR's value kept; a file-imported patient changed → not created; switch off
  mid-drain → no request after the current patient; pull afterwards → nothing new.
- [ ] Rerun `phase-1.ts` … `phase-5.ts`.
- [ ] `phase-6-test-install.sh` like `phase-4-test-install.sh`, against the test install's
  notifications server and the remote test OpenEMR over HTTPS.
- **Done when:** `phase-6.ts` passes twice in a row locally and once on the test install.

### P6-E · Docs

- [ ] `openemr/send.mdx`: the automatic part (what it sends, the quiet period, what needs a
  person, pause and off, the notifications server it relies on); `openemr/index.mdx` status
  row; the admin data-exchange page.
- [ ] `leadership/data-and-privacy.mdx`, "When" cell of the OpenEMR row, per Q120. Draft the
  before/after in `questions.md` first.
- [ ] Screenshots of the card from the seeded stack.
- **Done when:** code-refs, shots and docs build pass.

## Phase check (lead)

- [ ] Web types at baseline, web tests, shared tests, DB suites on a scratch DB; Go vet and
  tests; `db:check`, `db:baseline:check`; commitlint.
- [ ] A DB migrated from `openemr` HEAD with seed data: auto-send off, queue empty, the
  5 indexes present; nothing is sent after deploy until turned on.
- [ ] `phase-6.ts` twice locally, then `phase-1` … `phase-5`.
- [ ] Deploy to the test install (`run.sh install --name t2 --keep -- --branch openemr`),
  `SOURCE_COMMIT` equal to HEAD, seed; `phase-6-test-install.sh` once against the remote
  OpenEMR over HTTPS; the notifications server there ticks with no bot tokens.
- [ ] Deploy overlap on t2: redeploy web while automatic sending is on and a change waits → it
  is sent once, after the redeploy.
- [ ] Browser pass on t2, light and dark, as admin, non-admin and signed out: the card, the
  confirm dialog, each list, pause, resume, off; a patient changed on web and one changed on
  the simulator both reach OpenEMR (screenshots inside OpenEMR for Kyle).
- [ ] No server log line holds a made-up patient name or OpenEMR error text during a failing
  automatic send (grep the dev log and the notifications server log).
- [ ] Every Phase 6 edge case below has a test or a `testing.md` line; README rows added.
- [ ] Tell Kyle: automatic sending relies on the notifications server; the privacy row (Q120).

## Done when

- A patient created in Firstline with an allergy shows in the test OpenEMR within a few minutes
  (2-minute quiet period plus one tick), with nobody on the admin page.
- Stopping OpenEMR for a while and starting it again sends the waiting patients, each in its
  usual order, without a person.
- Switching it off stops sending after the patient in progress; nothing is sent after that.
- A change made in OpenEMR is never overwritten by automatic sending; the admin sees it under
  "Needs attention".
- Deploying this phase sends nothing until an admin turns it on.

## Edge cases for the README (lead adds them in the commits that handle them)

| Case | Handling | Package |
|---|---|---|
| OpenEMR down for a day | Connection backoff 30 s doubling to 1 h; the scan keeps finding; on return the queue drains oldest first, each patient in its usual order (replaces the README row) | A |
| Edited twice before a send | One queue row per patient; the send reads the latest rows (replaces the README row) | A |
| Edited while being sent | Stays waiting with a new quiet period; sent again; what was already sent reads as unchanged | A |
| Note edited several times in a few minutes | One upload after the quiet period, not one per save (AF9) | A |
| Changed in OpenEMR since the last send | Not overwritten; patient under "Needs attention"; admin sends by hand with overwrite (Q114) | A, C |
| Patient imported from a file, never sent | Not created automatically: listed "came from a file; send by hand after checking" (AF11) | A |
| Patient pulled from this OpenEMR, then changed here | Only the Firstline-made records are sent; the patient and its OpenEMR records are never written (D10) | A |
| Patient not ready (no sex or full birth date) | Waits as "not ready"; sent at its next change once ready | A |
| Patient leaves a chosen mission | No longer sent; what was sent stays in OpenEMR | A |
| Patient deleted in Firstline | Queue row goes with it; OpenEMR keeps the patient (as today) | A |
| Note deleted outright after it was sent | Nothing in OpenEMR (Q119) | A |
| Sign-in revoked or expired | Paused "sign in to OpenEMR again"; signing in clears it; nothing lost | A |
| Trusted certificate changed or expired | Paused with the Q35 / Q91 reason; checking it again clears it | A |
| Manual send and automatic sending on the same patient | One waits for the other (patient lock); no duplicate | A |
| Two web containers during a deploy | One tick at a time (lease) | A |
| New web, old notifications server (or none) | No ticks: the card says the background sender isn't running; the open page sends | B, C |
| Old web, new notifications server | Tick route 404: the ticker waits 5 min, logs once | B |
| Backup restored while on | Paused "a backup was restored" until an admin resumes (Q117) | A |
| Disconnect | Settings and queue removed; reconnecting starts with automatic sending off | A |
| Turned off with patients waiting | Waiting rows dropped; on again means changes from then on | A, C |
| Pull or file import brings in 1,000 patients while on | Found by the scan; patients pulled from this OpenEMR send nothing back; file-imported ones aren't created (AF11) | A, D |
| Phone edits made offline, uploaded hours later | Found when they reach the server; quiet period from then | A |
| Call transcript saved after a call | Sent after the quiet period like other notes, labelled unreviewed (Q121) | A |

## Open questions (Q111–Q121 in questions.md)

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q111 | A patient in scope that was never sent: create it in OpenEMR automatically when it changes? | Yes, once it is ready. Patients imported from a file are never created automatically | P6-A |
| Q112 | Turning it on: what about patients in scope that were never sent? | Only changes from now on; the confirm dialog offers an unticked "also send the N patients never sent", which starts a normal send run | P6-C |
| Q113 | How long after the last change to wait before sending a patient? | 2 minutes without changes, at most 15 minutes after the first change | P6-A |
| Q114 | A record changed in OpenEMR since Firstline sent it | Never overwrite automatically; show under "Needs attention"; an admin sends by hand with overwrite | P6-A |
| Q115 | What keeps sending going when nobody is on the admin page? | The notifications server calls the web app every 15 s; an open admin page takes over if it stops | P6-B |
| Q116 | Log rows for automatic sends | One row per patient sent, like manual sends | P6-A |
| Q117 | A backup restored while automatic sending is on | Pause until an admin resumes it | P6-A |
| Q118 | Tell admins when automatic sending is stuck? | One in-app notice to admins after 24 hours paused or unable to reach OpenEMR; nothing for single refused records | P6-A |
| Q119 | A note deleted in Firstline after it was sent stays in OpenEMR. Upload a short "removed in Firstline" notice? | No, as with manual sends; the docs say so | P6-A |
| Q120 | The "What leaves your server" row says "only when an admin sends patients" | Change "When" to add "or automatically after each change, if an admin turns on automatic sending"; draft and publish with the Phase 6 docs, Kyle reviews after (as Q85) | P6-E |
| Q121 | Call transcripts go to OpenEMR automatically a few minutes after the call, unreviewed (labelled so) | Yes, as Kyle chose for manual sends (Q16) | P6-A |

---
