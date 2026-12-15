# Phase 8: a command line for exchange work (`firstline`)

> Planned 2026-12-14 from a read of `openemr` at 57b46b8, the OpenEMR 8.6.0 test container
> (`bin/console list`, run read-only) and OpenEMR's source at `e2066ce`. Kyle answered Q142–Q150
> on 2026-12-14 (questions.md → eleventh round; folded in below). Built after Phase 7: it reuses
> P7-0's export filter, P7-A's key and assertion checks and P7-C's streaming read. Packages start
> after P8-0.

Kyle (2026-12-14): "After we get the manual route setup… I do think it would be good to also tie
into the openEMR CLI and then also build out a barebones CLI for the firstline app to help with
exporting + importing fhir data… it would make admins jobs a lot easier I'm guessing and enable
potential future automations. It is probably worth planning out first and not building without a
plan though."

---

An admin creates a **command-line key** in **Data exchange**, choosing what it may do (export,
import, OpenEMR) and when it expires, and gets a one-time code. On a laptop, a backup host or the
server itself they run `firstline login https://emr.example.org` and type the code. From then on
`firstline export all --out charts.zip`, `firstline import charts.zip`, `firstline openemr pull`
and `firstline openemr send --mission <name>` do what the Data exchange screens do, through the
same routes, with the same preview, report, undo and log rows, and without a browser tab kept
open. On the OpenEMR side, `firstline openemr recipe` prints the settings to turn on for that
server, as Docker variables or SQL, and `firstline openemr recipe --script` writes a shell script
that whoever runs OpenEMR can read and run on that host to turn them on.

- Depends on: Phases 2 and 3 (job and connection routes), Phase 7 (P7-0 `ApiFilter` on export
  sources, P7-A key parsing and assertion checks, P7-C streaming read). The IT admin guide for
  the manual setup comes first (Kyle: "after we get the manual route setup").
- Read: README → D7, D10, D12, D19, F13, Flows; `phase-7-fhir-api.md` → RD2–RD5, RD9, RD12;
  `lib/fhir/jobs/{api,http,service,runner}.ts`; `lib/fhir/remote/api.ts`;
  `app/api/patient/[id]/export/fhir/route.ts`; `apps/web/Dockerfile`; `apps/web/proxy.ts`;
  `apps/docs/content/docs/openemr/connect.mdx`; `scripts/openemr-test/README.md` → "What the
  scripts set up"; skill `firstline-web-verify`.
- Not in this phase: anything outside data exchange (users, missions, backups, server settings);
  a binary or npm release (Q142); running against the database; the Firstline CLI running
  anything on the OpenEMR server (the setup script is handed to whoever runs OpenEMR, CD11).
  Disconnecting OpenEMR, automatic sending settings, API clients and the document category were
  web only (Q147) until Kyle opened them on 2026-12-15 (CD5, CD12); the OpenEMR sign-in stays in
  a browser.

## Goal

A small, scriptable `firstline` command for the exchange work admins already do by hand: export
and import FHIR files, follow jobs, and pull from and send to a connected OpenEMR. Plus a written
recipe, printed by the command, that turns on what Firstline needs in OpenEMR without clicking
through its settings.

## Why this is needed

Every exchange step is a click today, and long jobs only move while the admin page is open (D7).
A nightly export or pull needs a person with a browser tab. Setting up OpenEMR is a list of
screens (`openemr/connect.mdx`):

| # | Step today | Where | After Phase 8 |
|---|---|---|---|
| 1 | Turn on three API settings and the site address | OpenEMR → Admin → Config → Connectors | Four Docker variables or one SQL statement, printed by `firstline openemr recipe`, or a script for the OpenEMR host (`recipe --script`) |
| 2 | Enter the address, CA or trusted certificate, check and connect | Firstline → Data exchange | `firstline openemr connect` |
| 3 | Enable **Firstline (pull)** | OpenEMR → Admin → System → API Clients | Stays a click (CD11) |
| 4 | Enable **Firstline (send)**, add the prescription permission | same | Stays a click (CD11) |
| 5 | Sign in to OpenEMR and allow offline access | a browser | Stays in a browser; the command prints the link and waits (CD12) |
| 6 | Export all, keep the tab open, download each file | Firstline → Data exchange | `firstline export all --out charts.zip` |
| 7 | Import a file, read the preview, confirm, maybe undo | same | `firstline import charts.zip` (same preview and undo) |
| 8 | Pull from OpenEMR, preview, confirm | same | `firstline openemr pull` |
| 9 | Pick patients or a mission, check readiness, send | same | `firstline openemr send` |

## Outcome we want

- An admin pairs a machine once and runs export, import, pull and send from a terminal or cron.
- Every run shows up in **Past runs** and the exchange log with the admin's name and "from the
  command line (<key name>)", exactly like a web run.
- `--json` and exit codes make it usable from scripts; nothing printed holds a token or a key.
- Whoever runs OpenEMR can set it up from a script Firstline writes for them, apart from enabling
  the two clients and the sign-in, which stay in OpenEMR's own screens on purpose.
- A key about to expire, and an unattended run waiting for a person, are noticed before anyone
  wonders why the nightly job stopped.
- `firstline --help` and `firstline <command> --help` list every command and every option.

## Non-goals

- A general admin CLI (users, missions, backups, settings, restarts).
- Writing to Firstline's database directly, or a mode that skips the routes.
- Running OpenEMR commands for the admin, or connecting to the OpenEMR server over SSH. The
  setup script (CD11) is a file the OpenEMR host's admin reads and runs themselves.
- A FHIR write API (README non-goals); the CLI uses admin routes, not `/api/fhir`.
- A FHIR reader for other systems. Read-only automation by another system uses Phase 7's API
  with its own key and mission scope (its sample client is `scripts/fhir-api-client/`). The CLI
  is for an admin's own exchange work, including writes such as import.
- Merging possible duplicates without a person choosing.

## Findings in Firstline

| # | Finding | Where | Consequence |
|---|---|---|---|
| CF1 | Every data-exchange route checks `withAdmin`, which takes a NextAuth session cookie or a mobile session token (30 days). Nothing is made for a script | `apps/web/lib/fhir/jobs/http.ts`, `apps/web/lib/dal.ts` (`verifySessionFromRequest`) | The CLI gets its own credential (CD3–CD5) |
| CF2 | The job and connection routes already cover every step: create, step, confirm, undo, cancel, files; connect, test, sign-in, pull, readiness, send | `lib/fhir/jobs/api.ts`, `lib/fhir/remote/api.ts` | The CLI is a client of these routes; no new job logic (CD2) |
| CF3 | A job moves only when something calls `step`; a job another caller holds answers 200 with `Retry-After` | `lib/fhir/jobs/runner.ts` (`claimJob`, `STEP_LOCK_MS` 20 000), `app/api/admin/data-exchange/jobs/[id]/step/route.ts` | The CLI steps its own jobs, safely beside an open admin page (CD7) |
| CF4 | Export-all sources take no filter | `lib/fhir/export/exportAll.ts`, `sources.ts`; Phase 7 RF5 | Export by mission waits for P7-0's `ApiFilter` |
| CF5 | Export files are served as a 302 to a signed storage link (1 hour) | `app/api/admin/data-exchange/jobs/[id]/files/[resourceType]/route.ts`, `lib/fhir/jobs/files.ts` | Storage may not be reachable from the CLI's machine, and a link in a log is a key: the CLI downloads through the app (P7-C's streaming read) |
| CF6 | One chart's FHIR file comes from a chart route with the chart access check, by patient id only | `app/api/patient/[id]/export/fhir/route.ts` | A data-exchange route for one chart by id or record number, so CLI tokens stay inside `/api/admin/data-exchange/` (CD5) |
| CF7 | Uploads: 200 MB (`IMPORT_LIMITS.maxFileBytes`), proxy body limit `201mb` | `lib/fhir/jobs/api.ts`, `apps/web/next.config.mjs` | The CLI checks the size before uploading |
| CF8 | The web image is a standalone Next build run by `bun server.js` as `nextjs`; TypeScript scripts aren't in it, so the test seed runs in the migrate image | `apps/web/Dockerfile` (runner, migrator), `scripts/openemr-test/seed-test-install.sh` | No "inside the container, against the database" mode; the CLI is one bundled JS file talking HTTP (CD1, CD2). The image already has `bun` |
| CF9 | `FIRSTLINE_SERVICE_KEY` authorizes the notifications server's tick and lives in that server's env too | `app/api/data-exchange/internal/auto-send/tick/route.ts`, `lib/fhir/autosend/serviceKey.ts` | Not reused for admin commands (CD3) |
| CF10 | The self-hosting docs already ask admins to `docker exec <container> …`; the installer has `--doctor` | `self-hosting/backups.mdx`, `self-hosting/running-your-server.mdx`, `scripts/install/install.sh` | Server-side use is `docker exec <web> firstline …`; `firstline doctor` checks exchange setup, the installer's doctor checks the server |
| CF11 | No GitHub releases and no release workflow; workspaces are `apps/*`, `packages/*` | `.github/workflows/`, `pnpm-workspace.yaml` | No binary or npm release pipeline in this phase (CD1, Q142) |
| CF12 | The proxy's matcher skips images, not `.mjs`; pages outside `publicRoutes` need a session | `apps/web/proxy.ts` | Serving the CLI file needs a `publicRoutes` entry (P8-E) |
| CF13 | `data_exchange_log` has `user_id`, `connection_id`, `job_id`, counts, detail; Phase 7 adds `api_client_id` | `db/schema/dataExchange.ts` | Add `cli_key_id` there and on `fhir_jobs` (CD9) |
| CF14 | Phase 7 plans key-set parsing, assertion checks (`jti`, `aud`, `exp`, `kid`) and hashed 5-minute tokens | `phase-7-fhir-api.md` → RD3–RD5 | CLI tokens reuse that code with their own route and tables (CD4) |
| CF15 | The test harness already scripts OpenEMR's side: `OPENEMR_SETTING_*` in compose, clients enabled with SQL | `scripts/openemr-test/docker-compose.yml`, `register-clients.ts`, `v8-old-image.sh` | The recipe is proven on 8.6.0 and 7.0.0; enabling clients stays in the screen for real servers (CD11) |
| CF16 | Phase 6's "stuck" notice (Q118) is an in-app notice to every admin: `notificationService.sendToAdmins` with `type: "system_notification"`, `redirectTo: "/admin"`, `sourceId` = the connection, sent once per episode by claiming `fhir_auto_send.stuck_notified_at` with a conditional update. The import summary uses the same call. Nothing dismisses a notice for everyone yet; `dismissNotification` does one user | `lib/fhir/autosend/tick.ts` (`defaultNotify`, `stuckBookkeeping`), `lib/fhir/jobs/service.ts` (`afterTransition`), `lib/notification-helpers.ts` | Key expiry and duplicate-stop notices reuse it (CD15, CD16); clearing needs one small "dismiss by source" helper, not a new channel |
| CF17 | The notifications server calls the tick route every 15 s whether or not automatic sending is on | `apps/notifications-server/autosend.go` (`autoSendEvery`), `app/api/data-exchange/internal/auto-send/tick/route.ts` | Something already wakes the server regularly: the expiry check rides on it (CD15) |
| CF18 | The client address behind the reverse proxy is read by `clientIpFrom` (first `X-Forwarded-For` hop, else `X-Real-IP`) | `lib/rx-access-policy.ts` | `last_used_ip` uses it; best effort, as the proxy reports it (Q149) |

## What OpenEMR's command line offers

Checked 2026-12-14: `php bin/console list` in the test container (OpenEMR 8.6.0, run as
`apache`; as root it refuses, `RootCliGuard`), and the source. Not run on 7.x or 8.0.

| # | Fact | Source | For Firstline |
|---|---|---|---|
| OF1 | 8.6.0 `bin/console` (Symfony): `background:services`, `documents:import`, `email:test`, `notifications:phone`, `openemr:acl-modify`, `openemr:ccda-import`, `openemr:ccda-newpatient`, `openemr:ccda-newpatient-import`, `openemr:cqm-calculate`, `openemr:create-api-documentation`, `openemr:create-client-credentials-assertion`, `openemr:fhir-import`, `openemr:register`, `openemr:seed-demodata`, `openemr:zfc-module`, release and lint commands for OpenEMR's own developers, and `openemr-dev:api-generate-access-token`, `openemr-dev:register-api-test-client`. `bin/command-runner` says it is deprecated | test container; [src/Common/Command at v8_6_0](https://github.com/openemr/openemr/tree/v8_6_0/src/Common/Command) | — |
| OF2 | 7.0.3 has `acl-modify`, the three CCDA commands, `create-api-documentation`, `create-client-credentials-assertion`, `create-release-changelog`, `register`, `zfc-module`; 8.0.0 adds the two `openemr-dev` API commands (file lists, not run) | [v7_0_3](https://github.com/openemr/openemr/tree/v7_0_3/src/Common/Command), [v8_0_0](https://github.com/openemr/openemr/tree/v8_0_0/src/Common/Command) | — |
| OF3 | No command sets a global, registers a production API client or enables one | OF1, OF2 | The recipe uses Docker variables, SQL and the screen (CD11) |
| OF4 | `openemr:fhir-import` POSTs Synthea Bundles to the FHIR write routes. It stops unless `OPENEMR_ENABLE_FHIR_IMPORT=1`, uses the password grant with an admin login, and updates `oauth_clients`; its comment calls it dev-only | `src/Common/Command/FhirImport.php` | Not a way to load Firstline files into a real OpenEMR; Firstline's send does that |
| OF5 | `openemr-dev:register-api-test-client` registers a client with every scope and the password grant; `openemr-dev:api-generate-access-token` mints tokens (with refresh) after a password typed at the console | `RegisterApiTestClientCommand.php`, `GenerateAccessTokenCommand.php` | Developer tools. Not used: they skip OpenEMR's consent and ask for broad scopes |
| OF6 | `openemr:ccda-newpatient-import --document=<file>` creates a patient from a CCDA file | `CcdaNewpatientImport.php` | CCDA is a non-goal (README) |
| OF7 | `background:services list\|run\|unlock\|crontab`; `documents:import` and `notifications:phone` replace old cron scripts, run from cron as `php bin/console --site=default …` | [MIGRATION_GUIDE_CRONJOBS.md](https://github.com/openemr/openemr/blob/master/Documentation/MIGRATION_GUIDE_CRONJOBS.md); `background:services list` in the container | Nothing Firstline needs; shows OpenEMR admins already schedule `bin/console` from cron |
| OF8 | The official Docker image writes every `OPENEMR_SETTING_<name>=<value>` into `globals` on each start, so the variable wins over the screen after a restart (checked in P8-D: settings set to 0, container recreated with the four lines, read back as 1). The 7.0.0 image reads them only in its first-install step (`auto_setup` → `setGlobalSettings`), not on later starts (P8-D, its `openemr.sh`). Firstline needs `rest_api`, `rest_fhir_api`, `rest_system_scopes_api` = 1 and `site_addr_oath` | `openemr.sh` step 7 in the 8.6.0 container; [Docker Hub](https://hub.docker.com/r/openemr/openemr); `scripts/openemr-test/README.md`, `v8-old-image.sh` | Recipe part 1 |
| OF9 | Enabling a client in **Admin → System → API Clients** sets `oauth_clients.is_enabled` and, for a client with FHIR write scopes, writes an OpenEMR audit event (`enable_fhir_write_client`); present in 8.6.0. SQL alone skips that event | `src/FHIR/SMART/ClientAdminController.php` (`handleEnabledAction`), `ClientRepository::saveIsEnabled` | Enabling stays in the screen (CD11) |
| OF10 | Password grant: "NOT RECOMMENDED for production", off by default; from 8.5.0 confidential clients must send their secret | [AUTHENTICATION.md](https://github.com/openemr/openemr/blob/master/Documentation/api/AUTHENTICATION.md) → Password Grant | Scripts against OpenEMR use a signed JWT for reads and the authorization code sign-in for writes, as Firstline does (O9) |
| OF11 | No FHIR bulk `$import`, no batch or transaction (O2). `$import` was discussed in 2021 and didn't go ahead | routes file (O2); [community thread](https://community.open-emr.org/t/offline-data-entry/16858) | Loading data into OpenEMR stays Firstline's per-record send |
| OF12 | `openemr-cmd` (openemr-devops) manages Docker development environments: tests, resets, random patients | [openemr-cmd README](https://github.com/openemr/openemr-devops/blob/master/utilities/openemr-cmd/README.md) | Developer tool; not part of the recipe |
| OF13 | OpenEMR's master (8.7.0-dev) has an experimental `install` command with `--enable-rest-api`, `--enable-fhir-api`, `--enable-system-scopes`, `--site-address`. Checked in P8-D (8.6.0 image, run as `apache`): it is registered only in the separate `./cli` entry point (`config/cli.php`; `src/Console/README.md`: "they only work in `./cli` and not `./bin/console`"), which prints "experimental … You probably want bin/console", stops without an `ENVIRONMENT`/`ENV` variable and then with "Not writable" (its container compiler can't write in the release image). It installs a fresh database (the database and user must exist; the password is an option on the command line); the image's own first start uses `auto_configure.php`, not this command | `src/Console/Command/InstallCommand.php`, `config/cli.php`, `cli`, `openemr.sh` in the 8.6.0 container | Not usable on 8.6.0, and only for new installs: not in the recipe. Revisit when a release runs it from `bin/console` |
| OF14 | `openemr:create-client-credentials-assertion` prints a JWT assertion and the JWKS to register, for testing client credentials | `CreateClientCredentialsAssertionCommand.php` | Mentioned in the docs for IT staff who want to test OpenEMR's bulk export by hand |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| CD1 | **One bundled JS file** (Q142; Kyle, 2026-12-14). Source in a new `apps/cli` workspace (TypeScript; only Node built-ins: `fetch`, `node:crypto`, `node:fs`, `node:zlib`), built with `bun build` to `firstline.mjs`, which runs on Node 20+ or Bun. Shipped two ways: in the web image with a `firstline` wrapper on `PATH` (`docker exec <web> firstline …`), and served by each server at `<server>/cli/firstline.mjs`, so the CLI always matches its server | CF8 (the image has `bun`), CF11; nothing to publish; no version drift | npm package (publish pipeline, versions drift from servers); Go binary (a second language for the same wire types, a release pipeline the repo lacks); `bun build --compile` binaries (tens of MB per platform, needs releases). Either can come later (Q142) |
| CD2 | **A client of the existing HTTP routes, never the database.** Same validation, preview, report, undo and log rows as the web | CF2, CF8; one code path to test | A container mode against the database (no sources in the image; would skip the routes' checks and logs; needs database credentials) |
| CD3 | **Command-line keys, paired from the web.** An admin creates a key in Data exchange (name, scopes, expiry) and gets a one-time code (a 4-character handle and a 10-character secret; 10 minutes, single use). `firstline login <server>` makes an ES384 key pair, prompts for the code (never a flag), and sends the public key with it. The private key stays in a file only its owner can read; the server keeps the public key (Q143; Kyle, 2026-12-14) | No secret is ever shown or stored on the server; the code moves from a signed-in admin to the terminal, so nobody can get an admin to approve someone else's key | Device-flow approval in the browser (approving a key someone else started can be phished; needs unauthenticated pending rows); pasted bearer tokens (long-lived secrets in shell history and cron files); mobile login with a password in the terminal (a 30-day session with every right the user has); the service key (CF9; no person in the log); Phase 7 API clients (read-only by design, D18, and no admin behind them) |
| CD4 | **5-minute tokens from signed assertions.** The CLI signs a JWT (`iss` = `sub` = key id, `aud` = the token URL, `exp` ≤ 5 minutes, `jti`) and posts it to `POST /api/cli/token`; the answer is an opaque `flc_`-prefixed token, stored hashed. P7-A's key and assertion checks are reused; the route and tables are its own (nothing shared with `/api/oidc` or `/api/fhir/auth/token`). Every request re-reads the key and its user | CF14; RD2's reasoning; revocation and losing admin rights apply at once | Long-lived tokens; reusing the Phase 7 token route (mixes system clients with admin rights) |
| CD5 | **Tokens work only on data-exchange routes that ask for a scope.** `withAdmin(request, handler, { cliScope })` checks a `flc_` bearer first, then the session as today. Scopes: `export`, `import`, `openemr`, and `api-clients` (added 2026-12-15; never ticked by default, and the keys panel says that registering a system decides who can read patient data); listing and reading jobs, and the read-only lookups (a send's patient names, people from imported files), need any. Every other admin route refuses a CLI token; `lib/cli/routes.ts` lists each route's scope and its test reads the route files | Least privilege: a backup host holds `export` only (Q145; Kyle, 2026-12-14) | One "admin" scope for everything; API clients under `openemr` (a key made for pulls shouldn't decide who reads patient data) |
| CD6 | **A CLI run acts as the key's admin.** `created_by`, log user and report are that person; Past runs and the log add "from the command line (<key name>)" | One audit story with the web | A separate "system" actor (nobody to ask afterwards) |
| CD7 | **The CLI steps its own jobs**: step, honour `Retry-After`, repeat until done, waiting for a decision, or failed. Ctrl-C stops stepping and leaves the job (`firstline jobs watch <id>` or the web continues it). Network errors and 5xx retried with backoff for up to 2 minutes, then exit 8 with the resume line | CF3; D7 unchanged; a deploy loses nothing | A worker process (F13); cancelling on Ctrl-C (an interrupted apply should finish, not vanish) |
| CD8 | **Import and pull keep the preview.** Interactive: the preview is printed and the admin confirms; possible duplicates are asked one by one (merge or new), with the same labels as the web. Not interactive: applies only when there are no possible duplicates, or when `--duplicates new` is given; otherwise the job is handed to the admins (one notice, CD16) and the CLI exits 10 (Q146; Kyle, 2026-12-14). `--dry-run` previews and cancels. Nothing merges without a person | README Flows ("nothing merges on its own") | `--yes` merging everything; applying with duplicates silently treated as new |
| CD9 | **Logged like the web (D19).** `data_exchange_log.cli_key_id` and `fhir_jobs.cli_key_id`; new actions `cli_key_created`, `cli_key_paired`, `cli_key_revoked`, and failed pairing attempts counted per hour. No patient content; tokens and keys never printed or logged | CF13 | One log row per CLI request (floods the log; Phase 7 RD13 counts instead) |
| CD10 | **Output.** Human text on stdout, progress on stderr, `--quiet` for errors only. `--json` prints one JSON object: the `JobView` and report shapes of `lib/fhir/jobs/api.ts` plus a `cli` block (command, exit code, files written, warnings such as a key about to expire). Exit codes below. Files are written owner-only, never over an existing file without `--force`; patient data isn't written to a terminal unless `--force` is given (Q150; Kyle, 2026-12-14) | Scripts read one shape; the shapes already exist | A new report format for the CLI |
| CD11 | **OpenEMR's side is printed, and offered as a script the OpenEMR host's admin runs; Firstline never runs it** (Q148 "both"; Kyle, 2026-12-14). `firstline openemr recipe` prints, for the connected server: the four `OPENEMR_SETTING_*` lines for Docker, or one `UPDATE globals` for other installs and 7.x, and the screen steps to enable both clients and add the prescription permission. `firstline openemr recipe --script > setup-openemr.sh` writes a POSIX shell script for the OpenEMR host (below): it detects Docker or a plain install, shows what it would change (a dry run unless `--apply`), and with `--apply` turns on the four API settings. It touches only those four `globals` rows, never patient data, and reads OpenEMR's database login on that host, never from Firstline. Enabling the two clients and the prescription permission stays in OpenEMR's screen in both forms, because that writes OpenEMR's own audit entry (OF9) | OF3, OF8, OF9; the OpenEMR server usually belongs to someone else, who can read the script before running it | The Firstline CLI running commands on the OpenEMR server (other credentials, other owner); editing a compose file automatically (layouts vary; a bad edit stops OpenEMR); SQL enabling of the clients for real servers (skips OpenEMR's audit; our test harness uses it, CF15); OpenEMR's developer commands (OF4, OF5) |
| CD12 | **OpenEMR commands are thin**: each calls one connection route. The OpenEMR sign-in stays in a browser: the CLI prints the Firstline link, then polls the status for up to 10 minutes. Disconnect, automatic sending settings, the document category (scope `openemr`) and API clients (scope `api-clients`) were left out at first (Q147; Kyle, 2026-12-14) and opened on 2026-12-15 (Kyle): `openemr disconnect` and `openemr auto-send on`/`missions` ask first naming the server, as the web's confirm does (`--yes` skips it and is needed without a terminal); `api-clients add --all-patients` and `api-clients revoke` ask the same way. Pausing, retrying and the queue lists of automatic sending stay in the web's card | CF2; the same routes, checks and log rows as the web | Re-implementing the sign-in in a terminal (OpenEMR's login and consent forms; that is what our test harness does, not something to ship) |
| CD13 | **Version handshake.** `GET /api/cli/info` (no sign-in, no data): CLI contract version and the server's short commit. A CLI with a different contract major stops with "Download the CLI again: <server>/cli/firstline.mjs" (exit 2) | CD1 serves the matching file | Silent mismatches |
| CD14 | **Nothing new is reachable without a key.** The token route refuses unknown keys; pairing needs a code a signed-in admin made. No env var needed (D12) | D12 | A server switch for the CLI |
| CD15 | **Expiry warnings at 7 days, 3 days, 24 hours and at expiry** (Q144 note; Kyle, 2026-12-14). In the CLI: every command run inside the last 7 days prints one line on stderr, even with `--quiet` ("This key expires in 3 days (2027-03-14). Make a new key in Data exchange and run firstline login again."), and `--json` carries it in `cli.warnings`; the date comes from the token answer (`key_expires_at`), not the config file. For admins: one in-app notice per step through Phase 6's notice (CF16): `sendToAdmins`, `system_notification`, `redirectTo: "/admin"`, `sourceId` = the key id, content-free text naming the key and the date. Each step is claimed once with `cli_keys.expiry_notice_stage` (0 none, 1 = 7 days, 2 = 3 days, 3 = 24 hours, 4 = expired; `UPDATE … SET stage = n WHERE stage < n`, as `stuck_notified_at`). Checked after each tick of the notifications server (at most once a day per process, CF17; Kyle, 2026-12-15: "daily is enough"), on each token request and when the keys panel loads, so a server without the notifications server still warns through the panel and the CLI. With only the daily tick check, a step can arrive up to a day late, and when nobody uses the key or opens the panel that day the 24-hour step can be passed over for the expiry one. Only the newest step is sent when several passed at once (a server that was off). Revoked keys get none, and revoking dismisses the key's notices. The panel row shows "Expires in 3 days" | Kyle asked for a week, 3-day, 24-hour and expiry notice; a cron job's output is often unread, so admins hear it too; one mechanism for exchange notices | A new notification channel (email, a banner system); warning only in the CLI (nobody reads cron output); a notice on every token request (noise) |
| CD16 | **An unattended run that stops for possible duplicates tells the admins** (Q146 note; Kyle, 2026-12-14). Before exiting 10, the CLI calls `POST /jobs/{id}/hand-over`; the server sends one notice (CF16; `sourceId` = the job id; claimed with `fhir_jobs.admin_notice_at`): "An import from the command line (<key name>) is waiting: 2 possible duplicates to decide in Data exchange." Counts and the key name only. When an admin decides (confirms or cancels the job, in the web or the CLI), every admin's copy is dismissed by a small "dismiss by source" helper next to `dismissNotification`. Past runs shows the job as "Waiting for an admin". **Web admins too** (Kyle, 2026-12-15): the preview (and its possible duplicates) has **Leave for another admin**, which calls the same route with the session; the same single claim (`admin_notice_at`); the notice names the admin ("… Amira Haddad left it for another admin.") and isn't sent to them (`sendToAdmins` takes `excludeUserIds`); dismissed for everyone when someone decides | The job otherwise waits silently; the notice clears itself so the bell doesn't fill with settled runs | The server guessing that a run was unattended from the preview alone (it can't know whether a person is at the terminal); a notice per duplicate |
| CD17 | **Help lists everything** (Q150 note; Kyle, 2026-12-14). `firstline --help` (and `firstline help`) lists every command with one line each; `firstline <command> --help` lists every option of that command and the global ones, each with a one-line description and its default. Help and the parser read the same command table in `apps/cli/src/main.ts`, and a test fails when an option the parser accepts is missing from the help text | Scripts and cron jobs are written from `--help`; one table can't drift from itself | Hand-written help text beside the parser |
| CD18 | **Each key shows the address it was last used from** (Q149; Kyle, 2026-12-14). `cli_keys.last_used_ip`, set with `last_used_at` on each token request from `clientIpFrom` (CF18); shown to admins in the keys panel and `firstline whoami`. Overwritten each time; not logged per request, not in backups | Spotting a key used from somewhere unexpected; one column, no history | An address history per key (more personal data kept for little gain) |

## Commands

Global options: `--server <url>` (or `FIRSTLINE_SERVER`; default: the only paired server),
`--config <dir>` (or `FIRSTLINE_CONFIG`), `--json`, `--quiet`, `--no-color`, `--help`,
`--version`. `--yes` answers "yes" to confirmations; it never chooses for duplicates (CD8).
`firstline --help` lists every command below; `firstline <command> --help` lists every option
of that command with a one-line description (CD17).

| Command | What it does | Calls | Scope |
|---|---|---|---|
| `firstline login <server>` | Asks for the code, makes the key pair, saves the config | `POST /api/cli/pair`, `GET /api/cli/info` | — |
| `firstline logout` | Revokes the key on the server and deletes it here | `DELETE /api/cli/keys/self` | any |
| `firstline whoami` | Server, admin name, key name, scopes, expiry, last used (time and address) | `GET /api/cli/keys/self` | any |
| `firstline doctor` | Read-only checks (below) | several reads | any |
| `firstline export patient <id or record no.> [--out file.json\|-]` | One chart as a FHIR Bundle, the same file as **Export → FHIR** | `GET /api/admin/data-exchange/patients/{ref}/bundle` (new) | export |
| `firstline export all [--mission <id or name>]… [--types Patient,Condition] [--out file.zip\|dir/\|-]` | Export-all job, stepped to the end, files downloaded; zip by default (the import accepts it) | `POST /jobs` (`export_all`, new options), step, files (`?stream=1`) | export |
| `firstline import <file> [--mission <id or name>] [--dry-run] [--duplicates ask\|new] [--yes]` | Upload, preview, confirm, apply, report; not interactive with possible duplicates: hand the job to the admins and exit 10 (CD16) | `POST /jobs` (multipart), step, confirm, `POST /jobs/{id}/hand-over` | import |
| `firstline import undo <job> [--yes]` | Undo a done import or pull | `POST /jobs/{id}/undo` | import |
| `firstline jobs [--kind …] [--limit 20]` | Recent jobs, newest first | `GET /jobs` | any |
| `firstline jobs show <id>` | One job with its report | `GET /jobs/{id}` | any |
| `firstline jobs watch <id>` | Step a job to the end or the next decision | step, confirm | the job kind's scope |
| `firstline jobs download <id> [--out …]` | Files of a done export | files | export |
| `firstline jobs cancel <id> [--yes]` | Cancel | `POST /jobs/{id}/cancel` | the job kind's scope |
| `firstline openemr status` | Server, version, last pull and send, sign-in state, automatic sending state, last problem | `GET /connection` | openemr |
| `firstline openemr connect <address> [--private-network] [--ca-file ca.pem] [--trust-certificate [--fingerprint sha256:…]]` | Step 1 of Connect; a trusted certificate shows its fingerprint and asks (or must match `--fingerprint` when not interactive) | `POST /connection`, `/connection/certificate` | openemr |
| `firstline openemr test pull\|send` | The Test pulling / Test sending checks | `POST /connection/test` | openemr |
| `firstline openemr sign-in` | Prints the sign-in link, waits until the status shows signed in | `GET /connection` (poll) | openemr |
| `firstline openemr pull [--mission …] [--dry-run] [--duplicates ask\|new] [--yes]` | Pull job with the import's preview rules (and its hand-over, CD16) | `POST /connection/pull`, step, confirm, `POST /jobs/{id}/hand-over` | openemr |
| `firstline openemr readiness (--patients <ids or record nos.> \| --mission …)` | Who can be sent and why not | `POST /connection/readiness` | openemr |
| `firstline openemr send (--patients … \| --mission …) [--overwrite-changed] [--yes]` | Readiness, then a send job, stepped; per-patient results | `POST /connection/send`, step | openemr |
| `firstline openemr recipe [--docker\|--sql] [--address <url>]` | Prints the OpenEMR-side steps for this connection (below); `--address` before connecting | `GET /connection` | openemr |
| `firstline openemr recipe --script [--out setup-openemr.sh]` | Writes the setup script for the OpenEMR host (below); stdout by default, so `> setup-openemr.sh` works | `GET /connection` | openemr |
| `firstline openemr document-category [<name>]` | Shows the category notes are filed under, or sets it (opened 2026-12-15) | `GET`, `PATCH /connection` | openemr |
| `firstline openemr disconnect [--yes]` | Forgets the server's address, keys and sign-in; asks naming the server unless `--yes` (needed without a terminal) | `DELETE /connection` | openemr |
| `firstline openemr auto-send status` | State, scope, queue counts, the send-now question; `openemr status` shows the same lines | `GET /auto-send` | openemr |
| `firstline openemr auto-send on\|missions <mission>... [--existing send\|skip] [--yes]` | Turns it on for all patients or chosen missions; turning on or widening asks naming the server, as the web's confirm (`--yes` without a terminal); `--existing` answers the send-now question (Q112), else a terminal asks and otherwise it waits in Data exchange | `PUT /auto-send`, `POST /auto-send/start` | openemr |
| `firstline openemr auto-send off` | Off; waiting patients aren't sent | `PUT /auto-send` | openemr |
| `firstline api-clients list` | Registered systems: records, patients, bulk, key ids, last use, 24-hour counts | `GET /api-clients` | api-clients |
| `firstline api-clients add --name … (--key-file f \| --key-url u) [--types …] (--mission … \| --all-patients) [--bulk yes\|no] [--yes]` | Registers a system; `--all-patients` asks (or `--yes`); prints the client id, FHIR base and token URL; a private key file is refused before sending | `POST /api-clients` | api-clients |
| `firstline api-clients edit <client> [same options]` | Changes a system by id or exact name; what isn't given stays | `GET`, `PUT /api-clients/{id}` | api-clients |
| `firstline api-clients revoke <client> [--yes]` | Revokes at once; asks naming the system unless `--yes` (needed without a terminal) | `POST /api-clients/{id}/revoke` | api-clients |

All paths are under `/api/admin/data-exchange/`. Missions are given by id or exact name; an
ambiguous name stops with the matching ids (exit 2). Record numbers and mission names are
resolved by a small lookup route (P8-0).

`firstline doctor` checks: config file owner-only; server reachable over HTTPS; contract version;
key valid, its scopes and days left; the user still an admin; the CLI host's clock within 60
seconds of the server's (from the `Date` header); object storage present (export all needs it);
`FHIR_CONNECTION_KEY` set (the connection routes answer 503 without it); OpenEMR connection, sign-in
and automatic sending state. Each line says what to do; it changes nothing.

**Exit codes**

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | Failed (a job failed, or something unexpected) |
| 2 | Usage: bad option, file missing or too large, ambiguous mission, CLI version mismatch |
| 3 | Firstline refused the key: not paired, expired, revoked, missing scope, no longer an admin |
| 4 | Not found: job, patient, mission |
| 5 | Wrong state: 409 (a job of the same kind is running, the job can't do that now) |
| 6 | Not set up on the server: 503 (`FHIR_CONNECTION_KEY`, no object storage, no OpenEMR connection) |
| 7 | Done with problems: some records refused, not ready or failed (the report says which) |
| 8 | Server unreachable, TLS failure, or 5xx after retries; the job id and resume line are printed |
| 9 | OpenEMR needs a person: sign in again, certificate changed, client disabled |
| 10 | Needs a decision: possible duplicates; the job waits in Data exchange and the admins got a notice (CD16) |
| 130 | Interrupted (Ctrl-C); the job is left as it was |

**Idempotency.** Running `import` or `openemr pull` twice adds nothing twice (README Flows:
`external_identifiers`); `openemr send` twice reports "unchanged". `export all` makes a new job
each time. A rerun after a crash should use `firstline jobs watch <id>`; every command prints the
job id to stderr first, so cron logs have it. Commands that start a job refuse with exit 5 when a
job of the same kind is already running, unless `--wait` is given.

## The OpenEMR side: the recipe

What `firstline openemr recipe` prints (the address and client ids come from the connection):

```
# 1. Settings (Docker image): add to the OpenEMR service's environment, then restart it.
#    The image writes them on every start, so they win over Admin → Config → Connectors.
OPENEMR_SETTING_rest_api: 1
OPENEMR_SETTING_rest_fhir_api: 1
OPENEMR_SETTING_rest_system_scopes_api: 1
OPENEMR_SETTING_site_addr_oath: 'https://openemr.example.org'

# 1. Settings (other installs, and OpenEMR 7.x images): run once in OpenEMR's database.
UPDATE globals SET gl_value = '1'
  WHERE gl_name IN ('rest_api', 'rest_fhir_api', 'rest_system_scopes_api');
UPDATE globals SET gl_value = 'https://openemr.example.org' WHERE gl_name = 'site_addr_oath';

# 2. In OpenEMR: Admin → System → API Clients → Edit "Firstline (pull)" → Enable Client.
# 3. Same for "Firstline (send)"; add user/prescription.crds if it isn't listed.
# 4. Back here: firstline openemr test pull && firstline openemr sign-in && firstline openemr test send
```

- Documented on the docs page and printed by the command (CD11).
- The SQL needs the OpenEMR database user; OpenEMR's own guide for configuration changes uses the
  same tools ([Configuration_Export_Import.md](https://github.com/openemr/openemr/blob/master/Documentation/Configuration_Export_Import.md)).
- The password grant stays off: nothing here needs it (OF10).
- OF13's `install` command doesn't run from 8.6.0's release image and only sets up a new install
  (checked in P8-D), so the recipe doesn't mention it.
- Before anything is connected the recipe needs OpenEMR's address: `--address <url>` (the script
  also takes `--site-address` on the host); without it the printout uses a placeholder and says so.

### The setup script (`recipe --script`, Q148 "both")

`firstline openemr recipe --script > setup-openemr.sh` writes a POSIX `sh` script (no bash-only
syntax; checked with `dash` and BusyBox `sh`) for whoever runs OpenEMR. They read it, copy it to
the OpenEMR host and run it there. Firstline never runs it, and it holds nothing secret: only the
OpenEMR address from the connection (for `site_addr_oath`), the Firstline server's address and
commit in a comment header, and the four setting names.

| Step | What the script does |
|---|---|
| Detect | Docker: a running container from an `openemr/openemr` image (`docker ps`), or `--container <name>`; more than one → lists them and stops. Plain install: `sites/default/sqlconf.php` under `--openemr-dir` or the usual paths (`/var/www/openemr`, `/var/www/html/openemr`, `/var/www/localhost/htdocs/openemr`). Neither → prints the SQL and stops (exit 2). Reads the OpenEMR version (`version.php`) to tell 7.x from 8.x |
| Database login | From the host only: inside the container, or from `sqlconf.php` on a plain install; else asks. Passed to `mysql` through `MYSQL_PWD` in the environment, never on the command line; never printed. Nothing from Firstline |
| Dry run (default) | Reads the four `globals` rows and prints each as "now → would be"; says "nothing to change" when they already match (exit 0). Changes nothing |
| `--apply`, Docker 8.x | Edits no files: prints the four `OPENEMR_SETTING_*` lines to add to the compose file by hand (they win over the screen at every restart, OF8). Then offers, behind a confirm (`--yes` skips it), `docker exec <container> mysql … UPDATE globals …` so the settings work now without a restart |
| `--apply`, Docker 7.x | The 7.x image ignores `OPENEMR_SETTING_*` (OF8), so only the `docker exec … mysql` update, behind the same confirm |
| `--apply`, plain install | `mysql … UPDATE globals …` on the host, behind the confirm |
| After | Reads the four rows back and prints them; then the screen steps (enable both clients, add the prescription permission, CD11) and the next Firstline command (`firstline openemr test pull`) |

Rules: it writes only `UPDATE globals … WHERE gl_name IN (<the four names>)`, nothing else and no
patient table; it stops on the first error (`set -eu`); exit 0 done or nothing to change, 1
failed, 2 can't tell what to change (prints the SQL instead), 3 declined at the confirm. Running it
twice changes nothing the second time. Checked in P8-D: the 8.6.0 image (Alpine) has `mysql` and
`mariadb`, the 7.0.0 image `mysql`; `sites/default/sqlconf.php` is mode 0400 owned by `apache` in
both, and `docker exec` runs as root there, so the script reads it inside the container; the
images' own login variables (`MYSQL_*`) aren't needed. `docker` calls before the confirm read
nothing from the terminal (`</dev/null`), or `docker ps` swallows the typed answer.

## Security

- **Where credentials live.** One file per server under `$XDG_CONFIG_HOME/firstline/` (or
  `--config`), mode 600, holding the server URL, key id and private key. The CLI refuses a file or
  folder others can read (exit 3, like SSH). The server stores only the public key.
- **Nothing secret on the command line.** No option takes a code, token or key. The pairing code
  is read from the terminal; pairing without a terminal reads it from stdin
  (`firstline login <server> < code.txt`), for provisioning scripts. Tokens live in memory only.
- **Least privilege.** Scopes per key (CD5), expiry 90 days by default, 365 at most (Q144); one
  key per machine; revoke in the web or with `firstline logout`. Losing admin rights, being
  deactivated or deleted stops every key at once (CD4). Warnings 7 days, 3 days and 24 hours
  before expiry and at expiry, in the CLI and as an admin notice (CD15).
- **Last used.** Each key keeps the time, CLI version and address it was last used from
  (`last_used_ip`, CD18), shown to admins only. The address is the one the reverse proxy reports
  (CF18); a key used from an unexpected address is a reason to revoke it.
- **TLS always.** No option to switch verification off. `--ca-file` adds an organization's CA for
  that server only (the same idea as D12's own-CA option).
- **Brute force.** A code is a short handle naming the key plus a secret of about 50 bits. It
  lasts 10 minutes and dies after one use or 5 wrong secrets for its handle. Pair and token routes
  are rate limited in the database (Phase 7 RD12 style: 30 a minute per key for tokens, 30 a
  minute per server for pairing).
- **Logs.** As the web (CD9). The CLI prints error text from Firstline's routes, which are
  already content-free; it never prints request headers.
- **Files.** Export files are written owner-only. The docs say a FHIR export holds patient data
  and isn't a full backup (users, messages, settings and photos aren't in it; `self-hosting/backups`).
- **Inside the container**, the CLI talks to `http://localhost:3000` (`FIRSTLINE_CONNECT_URL`, set
  by the wrapper) while `aud` stays the public token URL; its config lives on a named volume so a
  deploy doesn't lose the key (P8-E).

## Data model (P8-0)

`cli_keys` (server-only, not backed up):

| Column | Notes |
|---|---|
| `id` | uuid; the assertion's `iss` |
| `user_id` | the admin it acts as; cascade on user delete |
| `name` | shown in lists and logs ("backup host") |
| `scopes` | text array: `export`, `import`, `openemr`, `api-clients` (a CHECK constraint lists them; migration 0070 added `api-clients`) |
| `public_jwk`, `fingerprint` | null until paired |
| `pair_handle`, `pair_secret_hash`, `pair_expires_at`, `pair_failures` | cleared once paired |
| `expires_at` | required (Q144) |
| `expiry_notice_stage` | smallint, default 0: the last expiry notice sent (0 none, 1 = 7 days, 2 = 3 days, 3 = 24 hours, 4 = expired); claimed with `WHERE stage < n` (CD15) |
| `created_by_id`, `created_at`, `paired_at`, `last_used_at`, `last_used_ip`, `last_cli_version` | for the list; `last_used_ip` text, set on each token request (CD18) |
| `revoked_at`, `revoked_by_id` | revoked rows stay listed, greyed |

`cli_tokens` (server-only): `token_hash` (primary key), `key_id` (cascade), `scopes`, `expires_at`,
`created_at`. `cli_assertions`: `key_id`, `jti` (unique together), `expires_at`. Both pruned in
bounded batches on the next token request, like Phase 7.

Changes: `fhir_jobs.cli_key_id` and `data_exchange_log.cli_key_id` (uuid, set null);
`fhir_jobs.admin_notice_at` (timestamptz, null: when the duplicate-stop notice went out, CD16;
once per job).

Notices store nothing new: they are ordinary `notifications` rows (`system_notification`,
`source_id` = the key or the job), as Phase 6's stuck notice (CF16).

Checklist (README → "Checklist for every new table"): migration and journal, baseline: yes.
`TABLE_COLUMN_MAPS` and restore: no for the three tables (a restore must not bring back a revoked
key; said in `lib/backup/tables.ts`). The new columns don't ride along either: `cli_key_id` would
point at a key the restored server doesn't have (as `api_client_id`), and `admin_notice_at` is a
notice already sent. Checked in P8-0 (scratch DB, rolled back): a destructive restore that
includes `users` runs `TRUNCATE users CASCADE`, which empties `cli_keys` (and its tokens and
assertions), so every key must be paired again; a non-destructive restore doesn't touch
`cli_keys` (read in `lib/backup/restoreService.ts`, not run). The same TRUNCATE also empties
`fhir_connections`, `fhir_auto_send` and `fhir_api_clients` (Phases 3, 6, 7): reported to the
lead. Sync rules, phone schema, upload route: no. Patient cascade: none. Seed: none. PDF, mapper,
`support.ts`: no. `rate_tokens`/`rate_at` on `cli_keys` hold the per-key token budget (Security →
Brute force), added in P8-0 so P8-A needs no second migration.

## Routes

| Route | Auth | Notes |
|---|---|---|
| `GET /api/cli/info` | none | `{ contract, commit }`; no counts, no names |
| `POST /api/cli/pair` | pairing code | `{ code, publicJwk, cliVersion }` → `{ keyId, server, scopes, expiresAt }` |
| `POST /api/cli/token` | signed assertion | `client_credentials`-style form, as RD5; answers `{ access_token, expires_in: 300, scope }` |
| `GET`, `DELETE /api/cli/keys/self` | CLI token | whoami, logout |
| `GET`, `POST /api/admin/data-exchange/cli-keys`, `DELETE …/cli-keys/{id}` | web admin only | list, create (answers the code once), revoke |
| `GET /api/admin/data-exchange/patients/{ref}/bundle` | admin or CLI `export` | one chart by id or record number; the same builder and log row as the chart route |
| `GET /api/admin/data-exchange/lookup?patient=…&mission=…` | admin or CLI any | repeatable; patient ids by id or record number, missions by id or exact name (all matches, so the CLI can stop on a shared name); a read, no log row (`lib/fhir/jobs/lookup.ts`) |
| `POST /api/admin/data-exchange/jobs/{id}/hand-over` | CLI (the job kind's scope) or a web admin | an import or pull waiting on duplicates: one admin notice (CD16; a web admin's own copy left out); 409 unless the job is `awaiting_confirmation`; repeating it is harmless |
| `POST /api/admin/data-exchange/jobs` | + CLI `export`/`import` | `export_all` gains optional `missionIds` and `types` (P7-0 filter; `lib/fhir/jobs/exportOptions.ts`, `createExportAllStepFor`). One route serves two scopes, so P8-A gives it `cliScope: "any"` and checks `export` or `import` per kind inside |
| `GET …/jobs/{id}/files/{type}?stream=1` | + CLI `export` | streamed through the app (P7-C), no signed link |

Every existing data-exchange route gets its `cliScope` in P8-A; the web keeps working unchanged.
The connection routes (`connection/**`) don't use `withAdmin`: they go through
`app/api/admin/data-exchange/connection/_lib/guard.ts`, which needs the same `flc_` branch.

## Flows

**Pairing**

```
web (admin): Data exchange → Command-line keys → New key {name, scopes, expiry}
  → cli_keys row, code shown once: "K7QM-2XRD5-PAHN4"  (handle + secret; 10 min, single use)
terminal: firstline login https://emr.example.org → GET /api/cli/info (contract ok)
  → prompt for the code → ES384 key pair → POST /api/cli/pair {code, publicJwk}
  → server: handle found, secret hash matches, not expired, < 5 failures → store key, clear code,
    log cli_key_paired
  → config file (600) → "Paired as Amira (export, import), expires 2027-03-14"
```

**A command**

```
CLI: assertion {iss=sub=key id, aud=<server>/api/cli/token, exp ≤ 5 min, jti} signed ES384
  → POST /api/cli/token → key active, not expired, user admin and authorized, jti new
  → flc_ token (hash stored, 300 s)
CLI → /api/admin/data-exchange/... with Bearer flc_…
  → withAdmin: flc_ → token row → key row → user row → route's cliScope in the key's scopes
  → handler runs as that admin (CD6) → same answer as for the web
```

**Unattended import or pull**

```
create job → step until awaiting_confirmation → print preview (stderr) / JSON (stdout)
  → no possible duplicates, or --duplicates new → confirm → step until done → report, exit 0 or 7
  → possible duplicates and neither → POST /jobs/{id}/hand-over → one notice to admins
    (fhir_jobs.admin_notice_at) → exit 10; the job waits in Data exchange
admin confirms or cancels it (web or CLI) → the notice is dismissed for every admin
```

**Key expiry (CD15)**

```
tick (after runTick, ≤ once a day) / token request / keys panel load
  → active, paired, unrevoked keys with expires_at within 7 days (or past)
  → stage due now: 1 (≤ 7 d), 2 (≤ 3 d), 3 (≤ 24 h), 4 (expired)
  → UPDATE cli_keys SET expiry_notice_stage = n WHERE id = … AND expiry_notice_stage < n
  → row claimed → sendToAdmins("Command-line key "backup host" expires on 14 Mar") (one, newest step)
CLI: token answer key_expires_at within 7 days → stderr warning on every command; --json cli.warnings
```

## Admin screen

A **Command-line keys** panel in Data exchange, under API clients:

- List: name, admin, scopes, created, last used (time and address), CLI version, expires
  ("Expires in 3 days" inside the last week, CD15), state (waiting for pairing, active,
  expired, revoked).
- **New key**: name; what it may do (Export ticked; Import and OpenEMR unticked, Q145; API clients unticked, with a caution that registering a system decides who can read patient data); expiry
  (30, 90 or 365 days; 90 chosen). Saving shows the code once, the command to type, and a line
  pointing to the docs page. A key not paired within 10 minutes shows "Code expired"; make a new
  one.
- **Revoke** (confirm naming the key). Admins see every admin's keys and may revoke any; each
  admin creates keys only for themselves.
- Notices (CD15, CD16) arrive in the usual notification list and open the admin dashboard; a
  job handed over by the CLI shows "Waiting for an admin" in Past runs until someone decides.
- Deliberately not there: showing or copying a private key (the server never has it), changing a
  key's scopes after pairing (make a new key), keys for non-admins, a "never expires" choice.

## Automation examples (for the docs page)

```sh
# Nightly FHIR export kept 14 days. Not a full backup: see Backups. (% must be \% in crontab.)
15 2 * * * firstline export all --out /srv/exports/firstline-$(date +\%F).zip --quiet \
  && find /srv/exports -name 'firstline-*.zip' -mtime +14 -delete

# Nightly pull of new OpenEMR patients into the "Clinic A" mission. Exit 10 means a possible
# duplicate is waiting for an admin in Data exchange; exit 9 means sign in to OpenEMR again.
30 2 * * * firstline openemr pull --mission "Clinic A" --yes --json >> /var/log/firstline-pull.jsonl

# On the Firstline server itself, without installing anything:
docker exec <web container> firstline export all --out - > /srv/exports/firstline.zip
```

## Edge cases for the README (lead adds them in the commits that handle them)

| Theme | Case | Handling | Package |
|---|---|---|---|
| Keys | Code typed wrong 5 times | Code dies; the admin makes a new key | A |
| | Code not used within 10 minutes | "Code expired"; the row shows it; make a new key | A |
| | Key expires | Exit 3 "This key expired on <date>. Make a new key in Data exchange and run firstline login" | A, B |
| | Key inside its last 7 days | Warning on stderr for every command (also with `--quiet`), `cli.warnings` in `--json`; admin notices at 7 days, 3 days, 24 hours and expiry, one each (CD15) | A, B |
| | Server off across two notice steps | Only the newest step's notice is sent | A |
| | Key revoked while a notice is out | No further notices; its notices are dismissed | A |
| | No notifications server (no ticks) | Notices still go out on the next token request or keys panel load | A |
| | Admin loses admin rights, is deactivated or deleted | Next token request refused, exit 3; deleted user's keys go with them | A |
| | Key file copied to a second machine | Works (it is a credential); docs say one key per machine and to revoke a lost one; the list shows last use (time and address) and CLI version | A, G |
| | Config file readable by others | Refused, exit 3, with the `chmod` to run | B |
| | CLI host clock off by more than a minute | Token refused "check the clock"; `doctor` shows the difference | A, B |
| | Server address changes | `aud` no longer matches: exit 3 "run firstline login again"; keys stay valid on the server | A, B |
| | Backup restored | Keys aren't in backups; on a new server the admin pairs again. On the same server a destructive restore that includes users empties `cli_keys` (checked in P8-0): pair again | 0 ✓ |
| Jobs | Web page and CLI step the same job | The step lock answers `Retry-After`; the CLI waits | B |
| | Ctrl-C during an apply | Stepping stops, exit 130, the job is left; `jobs watch` or the web finishes it | B |
| | Deploy during a run | 5xx or refused connections retried up to 2 minutes; then exit 8 with the resume line | B |
| | Same kind of job already running (overlapping cron runs) | Exit 5, unless `--wait` | B |
| | Key revoked mid-run | Next request exit 3; the job stays for the web | B |
| Files | File over 200 MB | Refused before upload, exit 2 | C |
| | Output file exists | Refused, exit 2, unless `--force` | C |
| | `--out -` into a terminal | Refused (patient data on screen), unless `--force` (Q150) | C |
| | Disk fills while writing | Partial file deleted, exit 1 | C |
| | Export is mistaken for a backup | Docs and `--help` say what it holds and point to Backups | C, G |
| | Mission name matches two missions | Exit 2 listing their ids | C |
| Import | Possible duplicates, not interactive | Hand-over notice to admins, exit 10; the job waits (CD8, CD16) | A, C |
| | Hand-over called twice (a cron rerun on the same job) | One notice (`admin_notice_at`) | A |
| | Admin decides in the web, or cancels | The notice is dismissed for every admin | A |
| | `--dry-run` | Preview printed, job cancelled, uploaded file deleted | C |
| | Same file imported twice | Matched, nothing new (README Flows) | C |
| OpenEMR | `FHIR_CONNECTION_KEY` not set | Exit 6 naming the setting | D |
| | Sign-in expired or revoked | Exit 9 with `firstline openemr sign-in` | D |
| | Trusted certificate changed | Exit 9 with the reason the web shows (Q35) | D |
| | `connect --trust-certificate` without a terminal or `--fingerprint` | Refused, exit 2; a fingerprint is never accepted blindly | D |
| | Automatic sending on, CLI sends the same patient | Phase 6's patient lock; no duplicate | D |
| | OpenEMR 8.4 or older | `send` refused with the version it found, as the web | D |
| Setup script | Neither Docker nor a known install path found | Prints the SQL to run by hand, exit 2 | D |
| | Two OpenEMR containers on the host | Lists them, asks for `--container`, exit 2 | D |
| | Settings already on | Dry run says "nothing to change", exit 0; `--apply` changes nothing | D |
| | Docker 8.x, env lines not added to compose | The `docker exec` update works now; the screen value stays until someone changes it; the script says the compose lines keep it across rebuilds | D |
| | No `mysql` client on a plain host | Prints the SQL and stops, exit 2 | D |
| | Admin declines the confirm | Nothing changed, exit 3 | D |
| Help | An option parsed but not in `--help` | Test fails (CD17) | 0, B |
| Opened 2026-12-15 | `auto-send on`, `disconnect`, `api-clients revoke` or `add --all-patients` without a terminal and without `--yes` | Refused, exit 2, nothing changed; declined at the prompt: exit 1, nothing changed | follow-ups 1 |
| | Key without `api-clients` calls an API clients route | 403, exit 3 (the scope is never ticked by default) | follow-ups 1 |
| | `api-clients add --key-file` holding a private key | Refused before anything is sent, exit 2 | follow-ups 1 |
| | `auto-send on` with the send-now question open and no terminal | Turned on; the question waits in Data exchange (or `--existing send\|skip`) | follow-ups 1 |
| | Web admin presses **Leave for another admin** twice, or after a CLI hand-over | One notice (`admin_notice_at`); not sent to the admin who pressed it; dismissed for everyone on a decision | follow-ups 1 |
| Versions | CLI from another contract version | Exit 2 "Download the CLI again" (CD13) | B, E |
| | Node older than 20 | The file says which version it needs and stops | E |

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P8-0 | Contract: tables, scopes, wire types, guard shape, routes as stubs, lookup, export options, `apps/cli` skeleton | lead | after the Phase 7 check | schema, migration, baseline, `lib/backup/tables.ts` comment, `packages/shared/src/cli/` (types, scopes, exit codes, contract version, notice stages), `lib/fhir/jobs/http.ts` (`cliScope` option; the CLI branch a stub), `app/api/cli/**` and `jobs/[id]/hand-over` stubs (501), `lookup` and `patients/[ref]/bundle` routes, `export_all` options, `apps/cli/package.json` + `src/main.ts` (command table, argument parsing, full help) |
| P8-A | Keys: create, pair, token, revoke, guard, admin panel, notices | auth + web UI | after 0 | `lib/cli/keys/**` (reusing P7-A's `lib/fhir/api/auth/**` checks), `lib/cli/notices.ts` (expiry and hand-over notices, CD15/CD16; the dismiss-by-source helper in `lib/notification-helpers.ts`; the hook after `runTick` in the tick route), `app/api/cli/**`, `app/api/admin/data-exchange/cli-keys/**`, `jobs/[id]/hand-over`, `cliScope` on every data-exchange route, `components/adminDashboard/sections/data-exchange/CliKeys*.tsx`, ViewModel |
| P8-B | CLI core: config, login, token cache, HTTP client, output, exit codes, step loop, `jobs`, `doctor`, `whoami`, `logout` | cli | after 0 | `apps/cli/src/{config,auth,http,output,jobs,doctor}.ts` and tests |
| P8-C | Export and import commands | cli | after B's HTTP client lands (or a stub) | `apps/cli/src/commands/{export,import}.ts`, zip writer on `node:zlib` (no new dependency; confirm CRC support on Node 20), `?stream=1` on the files route |
| P8-D | OpenEMR commands, the recipe and the setup script | cli | with C | `apps/cli/src/commands/openemr.ts`, recipe text, `apps/cli/src/recipe/setupScript.ts` (the `--script` template); OF13 check |
| P8-E | Packaging | build | after B | `apps/web/Dockerfile` (bundle and wrapper in the runner image), `public/cli/firstline.mjs` built in the image, `proxy.ts` `publicRoutes` entry and test (CF12), `docker-compose.web.yml` named volume for the CLI config, `/api/cli/info` |
| P8-F | End to end | test infra | after A–E | `scripts/openemr-test/e2e/phase-8.ts`, `phase-8-test-install.sh`; reports for `testing.md` |
| P8-G | Docs | docs | with F | `openemr/command-line.mdx`, IT admin guide section, admin data-exchange line, security checklist and backups lines (below) |

A and B at once; C and D after B's HTTP client; E after B; F after all; G with F.

### P8-0 · Contract (lead)

- [x] Tables and columns above (incl. `cli_keys.last_used_ip`, `cli_keys.expiry_notice_stage`,
  `fhir_jobs.admin_notice_at`); one migration (`0069_cli_keys`); baseline; `db:check`.
- [x] `packages/shared/src/cli/` (`@firstline/shared/cli`): `scopes.ts` (`CliScope`, pairing-code
  rules, `flc_` prefix, token lifetimes), `exitCodes.ts` (`ExitCode`, `EXIT_CODE_MEANINGS`),
  `expiry.ts` (`ExpiryStage`, `expiryStageAt`, `expiryNoticeDue`), `contract.ts`
  (`CLI_CONTRACT`), `types.ts` (`CliInfo`, `PairRequest`/`PairResponse`, `TokenResponse` with
  `key_expires_at`, `CliKeyView` with `lastUsedIp` and `expiryNoticeStage`, `LookupResponse`,
  `ExportAllOptions`, `HandOverResponse`, `CliWarning`, `CliResult` = `--json` shape). Types,
  constants and three small pure helpers both sides need.
- [x] `withAdmin(request, handler, { cliScope })` (`lib/fhir/jobs/http.ts`): a `flc_` bearer is
  checked by `verifyCli` before the session; refused (401) on routes without `cliScope`; the
  default `verifyCli` is the stub (401) P8-A replaces. `Actor.cli` carries the key (CD6).
  Without a CLI token nothing changed (route tests pass).
- [x] Lookup route (`lib/fhir/jobs/lookup.ts`); `patients/{ref}/bundle` and the chart route share
  `lib/fhir/export/chartBundle.ts` (same Bundle, file name, log row); `export_all` options
  (`lib/fhir/jobs/exportOptions.ts`, `createExportAllStepFor`) through P7-0's filter. Without
  options the job takes the old path: byte-identical files (unit test, and a live run against
  `origin/openemr` on one seeded scratch DB, normal and small batches).
- [x] `app/api/cli/{info,pair,token,keys/self}` and `jobs/{id}/hand-over` as 501 stubs.
- [x] `apps/cli` workspace: `bun build` script (`dist/firstline.mjs`, ~22 KB), `src/commands.ts`
  (the command table), `src/args.ts` (parser), `src/help.ts`, `src/main.ts` (`run`, a
  `HANDLERS` map packages fill), `src/bin.ts` (Node 20 check). Tests: the table equals this
  plan's commands, every parsed option is in its command's help and the parser accepts nothing
  else (CD17).
- **Done when:** merged; types at baseline; tests pass; `firstline --help` lists every command
  and `firstline <command> --help` every option.

### P8-A · Keys

- [ ] Create (code: a 4-character handle and a 10-character secret from a 32-letter alphabet
  without look-alikes; the secret stored hashed), pair,
  token (RD5 checks via P7-A's code; 300 s; `jti` table), revoke, `keys/self`; rate limits in the
  database; log rows (CD9).
- [ ] The `flc_` branch in `withAdmin` (replace the `verifyCli` stub) and in the connection
  routes' `connection/_lib/guard.ts`; `cliScope` on every data-exchange route (a test lists the
  routes and fails on one without a scope).
- [ ] Panel per "Admin screen" (incl. last used address and the expiry line); browser pass light
  and dark, as admin and non-admin (403).
- [ ] Notices (CD15, CD16): expiry check after `runTick` in the tick route (at most daily), on
  token requests and on the keys list; `jobs/{id}/hand-over`; dismiss-by-source on confirm,
  cancel and revoke. Reuse `notificationService.sendToAdmins` as Phase 6 does; no new channel.
- [ ] Tests: wrong code ×5; expired code; reused code; revoked key; expired key; user no longer
  admin; missing scope → 403; replayed `jti`; token on a non-exchange admin route → 401;
  `last_used_ip` set from `X-Forwarded-For`; expiry stages 1–4 sent once each with an injected
  clock, only the newest after a gap, none for a revoked key; hand-over twice → one notice;
  confirm and cancel dismiss it for every admin.
- **Done when:** a key made in the panel pairs from a script and calls `GET /jobs`; revoking it
  stops the next call.

### P8-B · CLI core

- [ ] Config per server (600, refuse wider), login (prompt or stdin), token cache in memory,
  retries (CD7), human and `--json` output, exit codes, step loop, `jobs`, `doctor`, `whoami`,
  `logout`; the expiry warning from `key_expires_at` (CD15); the hand-over call before exit 10.
- [ ] Unit tests against a fake server (`Bun.serve`): every exit code, `Retry-After`, Ctrl-C,
  the warning at 7/3/1 days (and in `--json`), every option of every command in its `--help`.
- **Done when:** `firstline doctor` against a scratch stack shows every check green, and red
  with the right line when `FHIR_CONNECTION_KEY` or storage is missing.

### P8-C · Export and import

- [ ] `export patient`, `export all` (mission, types, zip, folder, stdout), `import` (preview,
  duplicates, dry run), `import undo`, `jobs download`.
- [ ] Round trip on two scratch databases: export all from one, import into the other, the
  preview counts equal the export's line counts; undo leaves the second database as before.
- **Done when:** the round trip passes and every file validates with
  `scripts/fhir-validate/validate.sh`.

### P8-D · OpenEMR

- [x] `status`, `connect` (CA file, trusted certificate with fingerprint), `test`, `sign-in`
  (print and poll), `pull`, `readiness`, `send`, `recipe`, `recipe --script`.
- [x] Recipe checked on a fresh test OpenEMR 8.6.0 container: the Docker lines turn the four
  settings on after a restart (read back from `globals`); the SQL on the 7.0.0 image.
- [x] Setup script (per "The setup script"): `sh -n` and a run under `dash` and BusyBox `sh`;
  on the 8.6.0 container: dry run lists the changes and changes nothing (globals read before and
  after), `--apply` with the confirm sets the four rows, a second run says "nothing to change";
  on the 7.0.0 image: the `docker exec` path; a plain-install run against a made-up
  `sqlconf.php` and a scratch MariaDB. Grep the script for any table other than `globals`
  (none). Use a reset or throwaway OpenEMR, never one another worker is using.
- [x] Check OF13 (how OpenEMR's `install` command is run, if at all) and note it.
- **Done when:** connect, pull and send against the local test OpenEMR run from the CLI alone,
  except enabling the clients and the sign-in, done in a browser; the setup script turns the
  settings on in a fresh 8.6.0 and 7.0.0 container.

### P8-E · Packaging

- [ ] Runner image: `firstline.mjs` and `/usr/local/bin/firstline` (sets `FIRSTLINE_CONNECT_URL`
  to the local port); the same file at `/cli/firstline.mjs`; `proxy.ts` entry with a comment;
  a named volume for the CLI config in `docker-compose.web.yml`.
- [ ] Image size before and after in the log; `node firstline.mjs --version` on Node 20 and 22.
- **Done when:** on the test install, `docker exec <web> firstline doctor` runs, and a laptop
  downloads the file from the server and pairs.

### P8-F · End to end

- [ ] `phase-8.ts` on a scratch stack and the local test OpenEMR: pair through the admin route,
  the Done-when list, `--json` parsed for each command, exit codes 3, 5, 10, 130 forced once each,
  a grep of the dev server log and the CLI's output for the seed's made-up names (none outside the
  report labels the web also shows) and for `flc_` (none).
- [ ] `phase-8-test-install.sh`: on the test install, the server-side `docker exec` export to the
  host, and a laptop-side export over HTTPS.
- [ ] Rerun `phase-1.ts` … `phase-7.ts`.
- **Done when:** `phase-8.ts` passes twice in a row locally and once on the test install.

### P8-G · Docs

- [ ] `openemr/command-line.mdx` (IT and admins; may carry code; shots `fhircli-*`): what it is
  for, making a key, `firstline login`, the commands, `--help`, `--json` and exit codes, expiry
  warnings and notices, the automation examples, the recipe and the setup script, what it
  doesn't do, "a FHIR export isn't a backup".
  `<Source path="packages/shared/src/cli/exitCodes.ts" />` (name settled in P8-0).
- [ ] IT admin guide (the manual setup page, being written on `openemr-it-admin-guide`): a short
  "From the command line" section linking here, with the recipe.
- [ ] `admin/data-exchange.mdx`: the Command-line keys panel. `self-hosting/security-checklist.mdx`:
  who has keys, revoking. `self-hosting/backups.mdx`: keys aren't in backups.
- [ ] Status row "Run exports, imports and OpenEMR exchange from the command line" → Being built;
  flipped at the phase check.
- **Done when:** code-refs, shots and docs build pass; no dead internal links.

## Phase check (lead)

- [ ] Web types at baseline, web and shared tests, `apps/cli` tests, DB suites; `db:check`,
  `db:baseline:check`; commitlint.
- [ ] A DB migrated from `openemr` HEAD: no keys; every `/api/cli/*` route except `info` refuses;
  every data-exchange screen works as before (browser pass).
- [ ] `phase-8.ts` twice locally, then `phase-1` … `phase-7`.
- [ ] Deploy to the test install, `SOURCE_COMMIT` equal to HEAD, seed; `phase-8-test-install.sh`.
- [ ] Two web containers (deploy overlap): a CLI export across the redeploy finishes.
- [ ] No server log line holds a token, a key or a made-up patient name during the run.
- [ ] Edge cases above each have a test or a `testing.md` line; the lead adds them to the README.

## Done when

- An admin pairs a laptop from the web code, runs `firstline export all --out x.zip`, imports
  `x.zip` on another scratch server with preview and undo, and both runs show in Past runs and the
  log as theirs, "from the command line".
- `firstline openemr pull` and `send` work against the test OpenEMR, and an unattended pull with a
  possible duplicate stops with exit 10, leaving the job for the web with one admin notice that
  clears when an admin decides.
- The recipe's Docker lines turn the settings on in a fresh OpenEMR 8.6.0, and the setup script
  does so in 8.6.0 and 7.0.0 after a dry run and a confirm.
- A revoked key, an expired key, and a key whose owner lost admin rights all get exit 3 on their
  next command; a key in its last week warns on every command and admins get the 7-day, 3-day,
  24-hour and expiry notices once each.
- `firstline --help` lists every command and `firstline <command> --help` every option.

## Decisions from Kyle (eleventh round)

| # | Question | Decision | Where |
|---|---|---|---|
| Q142 | How admins get the CLI | One JS file served by each server, also inside the web image (Kyle, 2026-12-14) | CD1 |
| Q143 | How a machine gets access | A one-time code from Data exchange; the key stays on that machine (Kyle, 2026-12-14) | CD3 |
| Q144 | How long a key lasts | 90 days by default; 30, 90 or 365; no "never". Notices 7 days, 3 days, 24 hours before and at expiry (Kyle, 2026-12-14) | CD15 |
| Q145 | What a new key may do | Export ticked; Import and OpenEMR unticked until chosen (Kyle, 2026-12-14) | CD5 |
| Q146 | Unattended import or pull with possible duplicates | Stop, leave the job for an admin, never merge; plus an admin notice (Kyle, 2026-12-14) | CD8, CD16 |
| Q147 | Disconnect, automatic sending, API clients from the CLI | No, web only (Kyle, 2026-12-14). Kyle, 2026-12-15: opened (all four groups; the OpenEMR sign-in stays in a browser) | CD5, CD12 |
| Q148 | OpenEMR's side | Both: printed recipe and a setup script for the OpenEMR host (Kyle, 2026-12-14) | CD11 |
| Q149 | Show the address a key was last used from | Yes (Kyle, 2026-12-14) | CD18 |
| Q150 | Patient data to a terminal; help | Refused unless `--force`; `--help` lists every option (Kyle, 2026-12-14) | CD10, CD17 |

## Open questions (in questions.md)

None open for Phase 8. New ones go in `questions.md` with a default.

---
