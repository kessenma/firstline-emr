# Phase 8: a command line for exchange work (`firstline`)

> Planned 2026-12-14 from a read of `openemr` at 57b46b8, the OpenEMR 8.6.0 test container
> (`bin/console list`, run read-only) and OpenEMR's source at `e2066ce`. Questions Q142–Q150
> carry defaults. Built after Phase 7: it reuses P7-0's export filter, P7-A's key and assertion
> checks and P7-C's streaming read. Packages start after P8-0.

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
server, as Docker variables or SQL, so whoever runs OpenEMR can script them.

- Depends on: Phases 2 and 3 (job and connection routes), Phase 7 (P7-0 `ApiFilter` on export
  sources, P7-A key parsing and assertion checks, P7-C streaming read). The IT admin guide for
  the manual setup comes first (Kyle: "after we get the manual route setup").
- Read: README → D7, D10, D12, D19, F13, Flows; `phase-7-fhir-api.md` → RD2–RD5, RD9, RD12;
  `lib/fhir/jobs/{api,http,service,runner}.ts`; `lib/fhir/remote/api.ts`;
  `app/api/patient/[id]/export/fhir/route.ts`; `apps/web/Dockerfile`; `apps/web/proxy.ts`;
  `apps/docs/content/docs/openemr/connect.mdx`; `scripts/openemr-test/README.md` → "What the
  scripts set up"; skill `firstline-web-verify`.
- Not in this phase: anything outside data exchange (users, missions, backups, server settings);
  disconnecting OpenEMR, automatic sending settings, API clients, the document category (web only,
  Q147); a binary or npm release (Q142); running against the database; commands that run on the
  OpenEMR server.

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
| 1 | Turn on three API settings and the site address | OpenEMR → Admin → Config → Connectors | Four Docker variables or one SQL statement, printed by `firstline openemr recipe` |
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
- Whoever runs OpenEMR can set it up from a script, apart from enabling the two clients and the
  sign-in, which stay in OpenEMR's own screens on purpose.

## Non-goals

- A general admin CLI (users, missions, backups, settings, restarts).
- Writing to Firstline's database directly, or a mode that skips the routes.
- Running OpenEMR commands for the admin, or connecting to the OpenEMR server over SSH.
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
| OF8 | The official Docker image writes every `OPENEMR_SETTING_<name>=<value>` into `globals` on each start, so the variable wins over the screen after a restart. The 7.0.0 image doesn't. Firstline needs `rest_api`, `rest_fhir_api`, `rest_system_scopes_api` = 1 and `site_addr_oath` | `openemr.sh` step 7 in the 8.6.0 container; [Docker Hub](https://hub.docker.com/r/openemr/openemr); `scripts/openemr-test/README.md`, `v8-old-image.sh` | Recipe part 1 |
| OF9 | Enabling a client in **Admin → System → API Clients** sets `oauth_clients.is_enabled` and, for a client with FHIR write scopes, writes an OpenEMR audit event (`enable_fhir_write_client`); present in 8.6.0. SQL alone skips that event | `src/FHIR/SMART/ClientAdminController.php` (`handleEnabledAction`), `ClientRepository::saveIsEnabled` | Enabling stays in the screen (CD11) |
| OF10 | Password grant: "NOT RECOMMENDED for production", off by default; from 8.5.0 confidential clients must send their secret | [AUTHENTICATION.md](https://github.com/openemr/openemr/blob/master/Documentation/api/AUTHENTICATION.md) → Password Grant | Scripts against OpenEMR use a signed JWT for reads and the authorization code sign-in for writes, as Firstline does (O9) |
| OF11 | No FHIR bulk `$import`, no batch or transaction (O2). `$import` was discussed in 2021 and didn't go ahead | routes file (O2); [community thread](https://community.open-emr.org/t/offline-data-entry/16858) | Loading data into OpenEMR stays Firstline's per-record send |
| OF12 | `openemr-cmd` (openemr-devops) manages Docker development environments: tests, resets, random patients | [openemr-cmd README](https://github.com/openemr/openemr-devops/blob/master/utilities/openemr-cmd/README.md) | Developer tool; not part of the recipe |
| OF13 | OpenEMR's master (8.7.0-dev) has an experimental `install` command with `--enable-rest-api`, `--enable-fhir-api`, `--enable-system-scopes`, `--site-address`; the file is in the 8.6.0 image but not in its `bin/console list` | `src/Console/Command/InstallCommand.php`, `config/cli.php` | **Verify** at P8-D how it is run; if it ships, new OpenEMR installs can turn the APIs on at install time |
| OF14 | `openemr:create-client-credentials-assertion` prints a JWT assertion and the JWKS to register, for testing client credentials | `CreateClientCredentialsAssertionCommand.php` | Mentioned in the docs for IT staff who want to test OpenEMR's bulk export by hand |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| CD1 | **One bundled JS file.** Source in a new `apps/cli` workspace (TypeScript; only Node built-ins: `fetch`, `node:crypto`, `node:fs`, `node:zlib`), built with `bun build` to `firstline.mjs`, which runs on Node 20+ or Bun. Shipped two ways: in the web image with a `firstline` wrapper on `PATH` (`docker exec <web> firstline …`), and served by each server at `<server>/cli/firstline.mjs`, so the CLI always matches its server | CF8 (the image has `bun`), CF11; nothing to publish; no version drift | npm package (publish pipeline, versions drift from servers); Go binary (a second language for the same wire types, a release pipeline the repo lacks); `bun build --compile` binaries (tens of MB per platform, needs releases). Either can come later (Q142) |
| CD2 | **A client of the existing HTTP routes, never the database.** Same validation, preview, report, undo and log rows as the web | CF2, CF8; one code path to test | A container mode against the database (no sources in the image; would skip the routes' checks and logs; needs database credentials) |
| CD3 | **Command-line keys, paired from the web.** An admin creates a key in Data exchange (name, scopes, expiry) and gets a one-time code (a 4-character handle and a 10-character secret; 10 minutes, single use). `firstline login <server>` makes an ES384 key pair, prompts for the code (never a flag), and sends the public key with it. The private key stays in a file only its owner can read; the server keeps the public key (Q143) | No secret is ever shown or stored on the server; the code moves from a signed-in admin to the terminal, so nobody can get an admin to approve someone else's key | Device-flow approval in the browser (approving a key someone else started can be phished; needs unauthenticated pending rows); pasted bearer tokens (long-lived secrets in shell history and cron files); mobile login with a password in the terminal (a 30-day session with every right the user has); the service key (CF9; no person in the log); Phase 7 API clients (read-only by design, D18, and no admin behind them) |
| CD4 | **5-minute tokens from signed assertions.** The CLI signs a JWT (`iss` = `sub` = key id, `aud` = the token URL, `exp` ≤ 5 minutes, `jti`) and posts it to `POST /api/cli/token`; the answer is an opaque `flc_`-prefixed token, stored hashed. P7-A's key and assertion checks are reused; the route and tables are its own (nothing shared with `/api/oidc` or `/api/fhir/auth/token`). Every request re-reads the key and its user | CF14; RD2's reasoning; revocation and losing admin rights apply at once | Long-lived tokens; reusing the Phase 7 token route (mixes system clients with admin rights) |
| CD5 | **Tokens work only on data-exchange routes that ask for a scope.** `withAdmin(request, handler, { cliScope })` checks a `flc_` bearer first, then the session as today. Scopes: `export`, `import`, `openemr`; listing and reading jobs needs any. Every other admin route refuses a CLI token | Least privilege: a backup host holds `export` only (Q145) | One "admin" scope for everything |
| CD6 | **A CLI run acts as the key's admin.** `created_by`, log user and report are that person; Past runs and the log add "from the command line (<key name>)" | One audit story with the web | A separate "system" actor (nobody to ask afterwards) |
| CD7 | **The CLI steps its own jobs**: step, honour `Retry-After`, repeat until done, waiting for a decision, or failed. Ctrl-C stops stepping and leaves the job (`firstline jobs watch <id>` or the web continues it). Network errors and 5xx retried with backoff for up to 2 minutes, then exit 8 with the resume line | CF3; D7 unchanged; a deploy loses nothing | A worker process (F13); cancelling on Ctrl-C (an interrupted apply should finish, not vanish) |
| CD8 | **Import and pull keep the preview.** Interactive: the preview is printed and the admin confirms; possible duplicates are asked one by one (merge or new), with the same labels as the web. Not interactive: applies only when there are no possible duplicates, or when `--duplicates new` is given; otherwise exit 10 and the job waits for an admin (Q146). `--dry-run` previews and cancels. Nothing merges without a person | README Flows ("nothing merges on its own") | `--yes` merging everything; applying with duplicates silently treated as new |
| CD9 | **Logged like the web (D19).** `data_exchange_log.cli_key_id` and `fhir_jobs.cli_key_id`; new actions `cli_key_created`, `cli_key_paired`, `cli_key_revoked`, and failed pairing attempts counted per hour. No patient content; tokens and keys never printed or logged | CF13 | One log row per CLI request (floods the log; Phase 7 RD13 counts instead) |
| CD10 | **Output.** Human text on stdout, progress on stderr, `--quiet` for errors only. `--json` prints one JSON object: the `JobView` and report shapes of `lib/fhir/jobs/api.ts` plus a `cli` block (command, exit code, files written). Exit codes below. Files are written owner-only, never over an existing file without `--force`; patient data isn't written to a terminal (Q150) | Scripts read one shape; the shapes already exist | A new report format for the CLI |
| CD11 | **OpenEMR's side is documented and printed, not shipped as a script that changes OpenEMR.** `firstline openemr recipe` prints, for the connected server: the four `OPENEMR_SETTING_*` lines for Docker, or one `UPDATE globals` for other installs and 7.x, and the screen steps to enable both clients and add the prescription permission. Enabling stays in OpenEMR's screen because it writes OpenEMR's own audit entry (OF9) | OF3, OF8, OF9; the OpenEMR server usually belongs to someone else (Q148) | Running commands on the OpenEMR server from the Firstline CLI (other credentials, other owner); SQL enabling for real servers (skips OpenEMR's audit; our test harness uses it, CF15); OpenEMR's developer commands (OF4, OF5) |
| CD12 | **OpenEMR commands are thin**: each calls one connection route. The OpenEMR sign-in stays in a browser: the CLI prints the Firstline link, then polls the status for up to 10 minutes. Not in the CLI: disconnect, automatic sending settings, API clients, document category (Q147) | CF2; fewer ways to break a connection from a script | Re-implementing the sign-in in a terminal (OpenEMR's login and consent forms; that is what our test harness does, not something to ship) |
| CD13 | **Version handshake.** `GET /api/cli/info` (no sign-in, no data): CLI contract version and the server's short commit. A CLI with a different contract major stops with "Download the CLI again: <server>/cli/firstline.mjs" (exit 2) | CD1 serves the matching file | Silent mismatches |
| CD14 | **Nothing new is reachable without a key.** The token route refuses unknown keys; pairing needs a code a signed-in admin made. No env var needed (D12) | D12 | A server switch for the CLI |

## Commands

Global options: `--server <url>` (or `FIRSTLINE_SERVER`; default: the only paired server),
`--config <dir>` (or `FIRSTLINE_CONFIG`), `--json`, `--quiet`, `--no-color`, `--help`,
`--version`. `--yes` answers "yes" to confirmations; it never chooses for duplicates (CD8).

| Command | What it does | Calls | Scope |
|---|---|---|---|
| `firstline login <server>` | Asks for the code, makes the key pair, saves the config | `POST /api/cli/pair`, `GET /api/cli/info` | — |
| `firstline logout` | Revokes the key on the server and deletes it here | `DELETE /api/cli/keys/self` | any |
| `firstline whoami` | Server, admin name, key name, scopes, expiry | `GET /api/cli/keys/self` | any |
| `firstline doctor` | Read-only checks (below) | several reads | any |
| `firstline export patient <id or record no.> [--out file.json\|-]` | One chart as a FHIR Bundle, the same file as **Export → FHIR** | `GET /api/admin/data-exchange/patients/{ref}/bundle` (new) | export |
| `firstline export all [--mission <id or name>]… [--types Patient,Condition] [--out file.zip\|dir/\|-]` | Export-all job, stepped to the end, files downloaded; zip by default (the import accepts it) | `POST /jobs` (`export_all`, new options), step, files (`?stream=1`) | export |
| `firstline import <file> [--mission <id or name>] [--dry-run] [--duplicates ask\|new] [--yes]` | Upload, preview, confirm, apply, report | `POST /jobs` (multipart), step, confirm | import |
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
| `firstline openemr pull [--mission …] [--dry-run] [--duplicates ask\|new] [--yes]` | Pull job with the import's preview rules | `POST /connection/pull`, step, confirm | openemr |
| `firstline openemr readiness (--patients <ids or record nos.> \| --mission …)` | Who can be sent and why not | `POST /connection/readiness` | openemr |
| `firstline openemr send (--patients … \| --mission …) [--overwrite-changed] [--yes]` | Readiness, then a send job, stepped; per-patient results | `POST /connection/send`, step | openemr |
| `firstline openemr recipe [--docker\|--sql]` | Prints the OpenEMR-side steps for this connection (below) | `GET /connection` | openemr |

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
| 10 | Needs a decision: possible duplicates; the job waits in Data exchange |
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

- Documented on the docs page and printed by the command; no script that writes into OpenEMR
  ships with Firstline (CD11, Q148).
- The SQL needs the OpenEMR database user; OpenEMR's own guide for configuration changes uses the
  same tools ([Configuration_Export_Import.md](https://github.com/openemr/openemr/blob/master/Documentation/Configuration_Export_Import.md)).
- The password grant stays off: nothing here needs it (OF10).
- If OF13's `install` command ships, a new OpenEMR can turn the APIs on at install; P8-D checks
  and adds it to the recipe then.

## Security

- **Where credentials live.** One file per server under `$XDG_CONFIG_HOME/firstline/` (or
  `--config`), mode 600, holding the server URL, key id and private key. The CLI refuses a file or
  folder others can read (exit 3, like SSH). The server stores only the public key.
- **Nothing secret on the command line.** No option takes a code, token or key. The pairing code
  is read from the terminal; pairing without a terminal reads it from stdin
  (`firstline login <server> < code.txt`), for provisioning scripts. Tokens live in memory only.
- **Least privilege.** Scopes per key (CD5), expiry 90 days by default, 365 at most (Q144); one
  key per machine; revoke in the web or with `firstline logout`. Losing admin rights, being
  deactivated or deleted stops every key at once (CD4).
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
| `scopes` | text array: `export`, `import`, `openemr` |
| `public_jwk`, `fingerprint` | null until paired |
| `pair_handle`, `pair_secret_hash`, `pair_expires_at`, `pair_failures` | cleared once paired |
| `expires_at` | required (Q144) |
| `created_by_id`, `created_at`, `paired_at`, `last_used_at`, `last_cli_version` | for the list |
| `revoked_at`, `revoked_by_id` | revoked rows stay listed, greyed |

`cli_tokens` (server-only): `token_hash` (primary key), `key_id` (cascade), `scopes`, `expires_at`,
`created_at`. `cli_assertions`: `key_id`, `jti` (unique together), `expires_at`. Both pruned in
bounded batches on the next token request, like Phase 7.

Changes: `fhir_jobs.cli_key_id` and `data_exchange_log.cli_key_id` (uuid, set null).

Checklist (README → "Checklist for every new table"): migration and journal, baseline: yes.
`TABLE_COLUMN_MAPS` and restore: no for the three tables (a restore must not bring back a revoked
key; say so in `lib/backup/tables.ts`); the two columns ride along. **Verify** in P8-0 what a
restore does to `cli_keys` rows whose user is restored or removed. Sync rules, phone schema,
upload route: no. Patient cascade: none. Seed: none. PDF, mapper, `support.ts`: no.

## Routes

| Route | Auth | Notes |
|---|---|---|
| `GET /api/cli/info` | none | `{ contract, commit }`; no counts, no names |
| `POST /api/cli/pair` | pairing code | `{ code, publicJwk, cliVersion }` → `{ keyId, server, scopes, expiresAt }` |
| `POST /api/cli/token` | signed assertion | `client_credentials`-style form, as RD5; answers `{ access_token, expires_in: 300, scope }` |
| `GET`, `DELETE /api/cli/keys/self` | CLI token | whoami, logout |
| `GET`, `POST /api/admin/data-exchange/cli-keys`, `DELETE …/cli-keys/{id}` | web admin only | list, create (answers the code once), revoke |
| `GET /api/admin/data-exchange/patients/{ref}/bundle` | admin or CLI `export` | one chart by id or record number; the same builder and log row as the chart route |
| `GET /api/admin/data-exchange/lookup?mission=…` | admin or CLI any | mission id by exact name; patient ids by record numbers |
| `POST /api/admin/data-exchange/jobs` | + CLI `export`/`import` | `export_all` gains optional `missionIds` and `types` (P7-0 filter) |
| `GET …/jobs/{id}/files/{type}?stream=1` | + CLI `export` | streamed through the app (P7-C), no signed link |

Every existing data-exchange route gets its `cliScope` in P8-A; the web keeps working unchanged.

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
  → possible duplicates and neither → exit 10; the job waits in Data exchange for an admin
```

## Admin screen

A **Command-line keys** panel in Data exchange, under API clients:

- List: name, admin, scopes, created, last used, CLI version, expires, state (waiting for
  pairing, active, expired, revoked).
- **New key**: name; what it may do (Export ticked; Import and OpenEMR unticked, Q145); expiry
  (30, 90 or 365 days; 90 chosen). Saving shows the code once, the command to type, and a line
  pointing to the docs page. A key not paired within 10 minutes shows "Code expired"; make a new
  one.
- **Revoke** (confirm naming the key). Admins see every admin's keys and may revoke any; each
  admin creates keys only for themselves.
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
| | Admin loses admin rights, is deactivated or deleted | Next token request refused, exit 3; deleted user's keys go with them | A |
| | Key file copied to a second machine | Works (it is a credential); docs say one key per machine and to revoke a lost one; the list shows last use and CLI version | A, G |
| | Config file readable by others | Refused, exit 3, with the `chmod` to run | B |
| | CLI host clock off by more than a minute | Token refused "check the clock"; `doctor` shows the difference | A, B |
| | Server address changes | `aud` no longer matches: exit 3 "run firstline login again"; keys stay valid on the server | A, B |
| | Backup restored | Keys aren't in backups; on a new server the admin pairs again (**verify** same-server behaviour in P8-0) | 0 |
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
| Import | Possible duplicates, not interactive | Exit 10; the job waits (CD8, Q146) | C |
| | `--dry-run` | Preview printed, job cancelled, uploaded file deleted | C |
| | Same file imported twice | Matched, nothing new (README Flows) | C |
| OpenEMR | `FHIR_CONNECTION_KEY` not set | Exit 6 naming the setting | D |
| | Sign-in expired or revoked | Exit 9 with `firstline openemr sign-in` | D |
| | Trusted certificate changed | Exit 9 with the reason the web shows (Q35) | D |
| | `connect --trust-certificate` without a terminal or `--fingerprint` | Refused, exit 2; a fingerprint is never accepted blindly | D |
| | Automatic sending on, CLI sends the same patient | Phase 6's patient lock; no duplicate | D |
| | OpenEMR 8.4 or older | `send` refused with the version it found, as the web | D |
| Versions | CLI from another contract version | Exit 2 "Download the CLI again" (CD13) | B, E |
| | Node older than 20 | The file says which version it needs and stops | E |

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P8-0 | Contract: tables, scopes, wire types, guard shape, routes as stubs, lookup, export options, `apps/cli` skeleton | lead | after the Phase 7 check | schema, migration, baseline, `lib/backup/tables.ts` comment, `packages/shared/src/cli/` (types, scopes, exit codes, contract version), `lib/fhir/jobs/http.ts` (`cliScope` option; the CLI branch a stub), `app/api/cli/**` stubs (501), `lookup` and `patients/[ref]/bundle` routes, `export_all` options, `apps/cli/package.json` + `src/main.ts` (argument parsing, help) |
| P8-A | Keys: create, pair, token, revoke, guard, admin panel | auth + web UI | after 0 | `lib/cli/keys/**` (reusing P7-A's `lib/fhir/api/auth/**` checks), `app/api/cli/**`, `app/api/admin/data-exchange/cli-keys/**`, `cliScope` on every data-exchange route, `components/adminDashboard/sections/data-exchange/CliKeys*.tsx`, ViewModel |
| P8-B | CLI core: config, login, token cache, HTTP client, output, exit codes, step loop, `jobs`, `doctor`, `whoami`, `logout` | cli | after 0 | `apps/cli/src/{config,auth,http,output,jobs,doctor}.ts` and tests |
| P8-C | Export and import commands | cli | after B's HTTP client lands (or a stub) | `apps/cli/src/commands/{export,import}.ts`, zip writer on `node:zlib` (no new dependency; confirm CRC support on Node 20), `?stream=1` on the files route |
| P8-D | OpenEMR commands and the recipe | cli | with C | `apps/cli/src/commands/openemr.ts`, recipe text; OF13 check |
| P8-E | Packaging | build | after B | `apps/web/Dockerfile` (bundle and wrapper in the runner image), `public/cli/firstline.mjs` built in the image, `proxy.ts` `publicRoutes` entry and test (CF12), `docker-compose.web.yml` named volume for the CLI config, `/api/cli/info` |
| P8-F | End to end | test infra | after A–E | `scripts/openemr-test/e2e/phase-8.ts`, `phase-8-test-install.sh`; reports for `testing.md` |
| P8-G | Docs | docs | with F | `openemr/command-line.mdx`, IT admin guide section, admin data-exchange line, security checklist and backups lines (below) |

A and B at once; C and D after B's HTTP client; E after B; F after all; G with F.

### P8-0 · Contract (lead)

- [ ] Tables and columns above; one migration; baseline; `db:check`.
- [ ] `packages/shared/src/cli/`: `CliScope`, `CLI_CONTRACT`, `ExitCode`, `CliInfo`,
  `PairRequest`/`PairResponse`, `TokenResponse`, `CliKeyView`, `CliResult` (the `--json` shape:
  `JobView` + `cli` block). Types only.
- [ ] `withAdmin(request, handler, { cliScope })`: the option and the `flc_` branch as a stub that
  answers 401; behaviour without a CLI token unchanged (route tests still pass).
- [ ] Lookup route; `patients/{ref}/bundle` reusing the chart route's builder and log row;
  `export_all` options passed to P7-0's filter (export-all with no options byte-identical).
- [ ] `apps/cli` workspace (lead adds it; `package.json` is single-writer): `bun build` script,
  `main.ts` with the command table and `--help` only.
- **Done when:** merged; types at baseline; tests pass; `firstline --help` lists every command.

### P8-A · Keys

- [ ] Create (code: a 4-character handle and a 10-character secret from a 32-letter alphabet
  without look-alikes; the secret stored hashed), pair,
  token (RD5 checks via P7-A's code; 300 s; `jti` table), revoke, `keys/self`; rate limits in the
  database; log rows (CD9).
- [ ] The `flc_` branch in `withAdmin`; `cliScope` on every data-exchange route (a test lists the
  routes and fails on one without a scope).
- [ ] Panel per "Admin screen"; browser pass light and dark, as admin and non-admin (403).
- [ ] Tests: wrong code ×5; expired code; reused code; revoked key; expired key; user no longer
  admin; missing scope → 403; replayed `jti`; token on a non-exchange admin route → 401.
- **Done when:** a key made in the panel pairs from a script and calls `GET /jobs`; revoking it
  stops the next call.

### P8-B · CLI core

- [ ] Config per server (600, refuse wider), login (prompt or stdin), token cache in memory,
  retries (CD7), human and `--json` output, exit codes, step loop, `jobs`, `doctor`, `whoami`,
  `logout`.
- [ ] Unit tests against a fake server (`Bun.serve`): every exit code, `Retry-After`, Ctrl-C.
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

- [ ] `status`, `connect` (CA file, trusted certificate with fingerprint), `test`, `sign-in`
  (print and poll), `pull`, `readiness`, `send`, `recipe`.
- [ ] Recipe checked on a fresh test OpenEMR 8.6.0 container: the Docker lines turn the four
  settings on after a restart (read back from `globals`); the SQL on the 7.0.0 image.
- [ ] Check OF13 (how OpenEMR's `install` command is run, if at all) and note it.
- **Done when:** connect, pull and send against the local test OpenEMR run from the CLI alone,
  except enabling the clients and the sign-in, done in a browser.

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
  for, making a key, `firstline login`, the commands, `--json` and exit codes, the automation
  examples, the recipe, what it doesn't do, "a FHIR export isn't a backup".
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
  possible duplicate stops with exit 10, leaving the job for the web.
- The recipe's Docker lines turn the settings on in a fresh OpenEMR 8.6.0.
- A revoked key, an expired key, and a key whose owner lost admin rights all get exit 3 on their
  next command.

## Open questions (in questions.md)

| # | Question | Default being used | Needed by |
|---|---|---|---|
| Q142 | How admins get the CLI | One JS file served by each Firstline server (`/cli/firstline.mjs`, Node 20+ or Bun) and the same file inside the web container (`docker exec … firstline`). No npm package or binaries for now | P8-0 |
| Q143 | How a machine gets access | A key made in Data exchange shows a one-time code; `firstline login` asks for it and keeps its private key on the machine. No passwords or pasted tokens | P8-A |
| Q144 | How long a key lasts | 90 days by default; 30, 90 or 365; no "never" | P8-A |
| Q145 | What a new key may do | Export ticked; Import and OpenEMR unticked until chosen | P8-A |
| Q146 | Unattended imports and pulls with possible duplicates | Stop (exit 10) and leave the job for an admin; `--duplicates new` only when given; never merge without a person | P8-C |
| Q147 | Should the CLI also disconnect OpenEMR, change automatic sending, manage API clients or the document category? | No, web only | P8-D |
| Q148 | OpenEMR's side: ship a script that changes OpenEMR, or document it? | Document it and print it (`firstline openemr recipe`): settings as Docker variables or SQL; enabling the two clients stays in OpenEMR's screen so OpenEMR keeps its own audit entry | P8-D |
| Q149 | Show the address a key was last used from? | No: last used time and CLI version only | P8-A |
| Q150 | Writing patient data to a terminal (`--out -` with no file or pipe) | Refused unless `--force` | P8-C |

---
