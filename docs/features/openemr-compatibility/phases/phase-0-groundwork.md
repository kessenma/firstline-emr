# Phase 0: groundwork

No behaviour change for users. After this phase there is a test OpenEMR, a tested FHIR core, a
verdict on every OpenEMR finding, and a docs overview page.

- Depends on: nothing.
- Branch: `openemr` (packages on `openemr-p0-<slug>`).
- Read: README (all of it, once), `agents.md`, `fhir-mapping.md`.

## Packages

| Id | Title | Lane | Runs | Owns |
|---|---|---|---|---|
| P0-A | Start the branch, baseline, schema | lead | first | single-writer files |
| P0-B | Test OpenEMR and the checks V1–V18 | test infra | after A | `scripts/openemr-test/` |
| P0-F | Test install runbook | test infra | after A | `scripts/openemr-test/README.md` (its "Test install" part) |
| P0-C | FHIR core library | server | after A | `apps/web/lib/fhir/` |
| P0-D | Second test partner | test infra | after A | `scripts/fhir-validate/` |
| P0-E | Docs overview page | docs | after A | `apps/docs/content/docs/openemr/` |

B, C, D, E and F run in parallel.

### P0-A · Start the branch, baseline, schema (lead)

- [x] `wt new firstline-emr openemr`. Move this folder (it is untracked in the main checkout)
  into the worktree and commit it alone: `docs: add OpenEMR compatibility plan`.
- [x] Run every check in `agents.md` → Checks. Record counts and pre-existing failures in
  `log.md`.
- [x] Add `@types/fhir` to `apps/web` as a dev dependency.
- [x] Schema: `external_identifiers` and `data_exchange_log` in a new
  `apps/web/db/schema/dataExchange.ts` (columns in README → Data model). Unique index on
  (`resource_type`, `local_id`, `system`) and on (`system`, `resource_type`, `external_id`).
  Generate the migration, baseline. Neither table goes in the sync rules or the backup map yet
  (decide the backup question in Phase 2 and log it).
- [x] Confirm how history lists are joined today (newline, comma, semicolon) by reading the five
  writers in F11 and the seed. Write the answer in `phases/phase-1-clinical-lists.md` → P1-0.
- **Done when:** the branch is pushed, checks match the baseline, `pnpm db:baseline:check`
  passes with the two new tables.

### P0-B · Test OpenEMR and the checks V1–V18

Goal: one command brings up OpenEMR 8.6.0 with made-up patients and the API clients Firstline
will use; a second command answers every question in `fhir-mapping.md` → "Checked against the
test server".

- [x] `scripts/openemr-test/docker-compose.yml`: `openemr/openemr:8.6.0` and MariaDB, on
  localhost-only ports that don't clash with the dev stack. Model it on
  `~/ws/openemr/docker/production/docker-compose.yml`.
- [x] Turn on the standard API, the FHIR API and system scopes, and set the site address.
  `~/ws/openemr/docker/development-easy/docker-compose.yml` does this with `OPENEMR_SETTING_*`
  variables; confirm the release image honours them, otherwise set the globals through the
  database container.
- [x] `up.sh` / `down.sh` / `reset.sh`. `up.sh` waits on the health check, not a sleep.
- [x] `register-clients.ts`: registers (1) a backend-services client with a generated key pair
  and the system read and export scopes, (2) a confidential client for the authorization-code
  flow with `offline_access`, the FHIR `user/` write scopes, and the scopes of OpenEMR's own API
  for documents, surgeries and reading a patient (`fhir-mapping.md` → Auth); enables both. Keys and secrets go to a
  gitignored `.state/` folder. See `~/ws/openemr/Documentation/api/AUTHENTICATION.md`.
- [x] `seed.ts`: about ten made-up patients through OpenEMR's own API, each with a few problems,
  allergies and medicines, two with a visit and vitals, one with a 1-letter last name attempt
  (expect refusal, V9).
- [x] `verify.ts`: runs V1–V18 and prints a table. V13, V14, V16 and V17 decide how notes and
  surgeries are sent: look at the results in the OpenEMR web UI too, and keep a screenshot of an
  uploaded note document in the chart for Kyle. Paste the results, with the image version and
  date, into `fhir-mapping.md`. Where a result contradicts a finding (O1–O10), fix the README
  row and tell the lead under "Mismatches".
- [x] Capture a bulk export of the seeded server into
  `apps/web/lib/fhir/__fixtures__/openemr-8.6.0/` (NDJSON, made-up data only). Phase 2 imports it.
- [x] If a 7.0.x image runs on this machine, repeat the export there (V8) and keep that fixture
  too. If it doesn't, say so; don't spend more than an hour.
- [x] `README.md` in the folder: how to start, stop, sign in to the OpenEMR web UI, memory used.
- **Done when:** from a clean machine state, `up.sh && register-clients.ts && seed.ts &&
  verify.ts` runs through, and every V-row in `fhir-mapping.md` has a result and a date.
- Checks: the four scripts above, run twice in a row (second run must not fail on leftovers).

### P0-C · FHIR core library

Pure modules, no database import, so they unit-test without a server.

- [x] `apps/web/lib/fhir/types.ts` (re-exports from `@types/fhir`), `systems.ts` (code system
  and category URIs), `ids.ts` (uuid v5 helper, reference helpers), `dates.ts` (timestamp → FHIR
  date in UTC, FHIR date → stored value; F6), `text.ts` (cut to a length, keep the rest).
- [x] `support.ts`: the table from `fhir-mapping.md` → "What moves" as a typed constant (D11).
  A unit test fails if the Markdown table and the constant disagree on any row's three statuses.
- [x] Mappers, each a pair of pure functions (`toFhir`, `fromFhir`) with fixtures:
  Patient, Organization (from `organization_profile`), Location (missions), Practitioner
  (`toFhir` name only; `fromFhir` to the `imported_practitioners` shape).
- [x] `bundle.ts`: build a `collection` Bundle; read a Bundle or NDJSON lines into resources.
- [x] Tests: date of birth round trip for `YYYY-MM-DD` and ISO inputs in two time zones; every
  gender value; a patient with all optional fields empty; no Telegram field ever appears in the
  output (assert on the serialized JSON).
- **Done when:** `pnpm --filter web test` passes with the new tests; `check-types` at baseline.
- Checks: web types, web tests.

### P0-D · Second test partner

- [x] Pick one and record why in `log.md`: (a) the HL7 validator jar run in a Java container, or
  (b) a HAPI FHIR server container that the Bundle is posted to. There is no Java on the Mac, so
  either way it runs in Docker.
- [x] `scripts/fhir-validate/validate.sh <file>`: exit code 0 on no errors; prints errors only.
- [x] Run it on P0-C's fixture outputs once C has merged. Report errors to the lead; warnings
  about missing US Core profiles are expected and can be listed once.
- **Done when:** the script validates a Patient, an Organization and a Bundle from P0-C's
  fixtures and the result is in `testing.md`.

### P0-F · Test install runbook

Kyle's test server already runs a Firstline test install. Phase checks use it (`agents.md` →
Where to test). This package proves the loop once and writes it down.

- [x] Find the harness config (`scripts/install/test/.env.local`, gitignored; it may live in
  another worktree). Copy it into this worktree; never commit it. Nothing on the
  install is real data (Kyle): redeploy and seed freely.
- [x] Deploy `openemr` to the test install with the harness, confirm `SOURCE_COMMIT`, run the
  demo seed inside the web container, and sign in on the web with a made-up account.
- [x] Point the iOS simulator build and the Pixel at the test install and sign in. Note what
  each needed. (Simulator: signed in. Pixel: the app builds only on `openemr-android-build`
  (Q22); it installed and started there, but the phone stays locked, so signing in on it is a
  check for a person.)
- [x] Bring the test OpenEMR up on the same server behind its proxy under a test hostname, with
  memory limits; confirm `/fhir/metadata` over HTTPS from the Mac; then stop it. Phase 3 starts
  it again. Check free memory before and after, and that the server's other apps stayed up.
- [x] Write the steps into `scripts/openemr-test/README.md` → "Test install", with no host
  names, addresses or secrets.
- **Done when:** another agent can redeploy the branch, seed it and sign in on web and phone
  from the runbook alone.

### P0-E · Docs overview page

Follow `docs-section.md` → "Phase 0". Lives on the `openemr` branch; Kyle decides when it goes to
`main`.

- [x] `apps/docs/content/docs/openemr/index.mdx` and `meta.json`. (`what-moves` waits for
  Phase 2, when there is something that moves.)
- [x] Root `meta.json` entry and the roadmap rows are single-writer: list them under "Needs from
  lead".
- [x] `node apps/docs/scripts/code-refs.mjs`, `pnpm --filter docs shots`, `pnpm --filter docs
  build`; check the page in light and dark themes in a browser.
- **Done when:** the docs build passes and the page renders.

## Phase check (lead)

- [x] All packages merged; all checks at baseline or better.
- [x] `fhir-mapping.md` has no empty V-rows. Each **verify** mark in the plan is either replaced
  by a result or still honestly open with a reason.
- [x] The branch is deployed on the test install and its sign-in page loads (P0-F).
- [x] Any finding that changed is fixed in the README, and later phase files that relied on it
  are corrected in the same commit.
- [x] `testing.md` and `log.md` updated; Tracking set; pushed.

## Done when

- A new agent can run the test OpenEMR from the folder's README without help.
- The plan's OpenEMR facts are checked facts, with dates.
- No user-visible change in the web or phone app.
