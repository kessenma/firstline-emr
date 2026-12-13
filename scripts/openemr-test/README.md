# Local test OpenEMR

A throwaway OpenEMR 8.6.0 (the release image `openemr/openemr:8.6.0`, arm64 native) with
made-up patients and the two API clients Firstline uses. It answers the checks V1–V18 in
`docs/features/openemr-compatibility/fhir-mapping.md` → "Checked against the test server".

Everything binds to `127.0.0.1` only. The passwords in `docker-compose.yml` are test-only values
for this local stack; never reuse them. Made-up data only.

## Start, check, stop

Node and Bun are often not on `PATH`:
`export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH`.
Run from the repo root.

```sh
scripts/openemr-test/up.sh                      # start; waits on the health check
bun scripts/openemr-test/register-clients.ts    # register + enable clients, sign in once
bun scripts/openemr-test/seed.ts                # 10 made-up patients (skips existing ones)
bun scripts/openemr-test/verify.ts              # V1–V18 table + bulk export fixture
scripts/openemr-test/down.sh                    # stop (keeps data); --volumes to drop it
scripts/openemr-test/reset.sh                   # drop containers, volumes and .state/
```

- All four scripts can run again on a server that already has data: clients and the stored
  refresh token are reused, seeded patients are found by public id (`FLT-0001`…`FLT-0010`), and
  each `verify.ts` run writes its own test patient (`FLV-<run>`).
- `verify.ts` prints one line per check, writes the table to `.state/verify-results.md` (paste
  it into `fhir-mapping.md`), and rewrites `apps/web/lib/fhir/__fixtures__/openemr-8.6.0/`
  from a system-level `$export`, keeping only the seeded `FLT-*` patients. Use
  `--no-fixture` to leave the fixture alone. Capture the fixture from a fresh `reset.sh` run so it
  holds only seed data.
- `v8-old-image.sh` does the same on `openemr/openemr:7.0.0` (ports 8382/9382, own compose
  project `fl-openemr-test-v7`), writes `.state/v8.json` and the `openemr-7.0.x` fixture, and
  removes that stack when done. Run it before `verify.ts` so V8 shows in the table.
- First boot of 8.6.0 takes under a minute on this Mac (the image installs from a prepared
  database). `up.sh` gives up after 15 minutes (`OPENEMR_TEST_UP_TIMEOUT`).

| What | Where |
|---|---|
| Web UI | `https://localhost:9380/` (self-signed certificate) or `http://localhost:8380/` |
| FHIR base | `https://localhost:9380/apis/default/fhir` |
| OpenEMR's own API | `https://localhost:9380/apis/default/api` |
| OAuth (register, authorize, token) | `https://localhost:9380/oauth2/default/…` |
| Database (SQL from scripts) | `scripts/openemr-test/db.sh "SELECT …"` (container `fl-openemr-test-mysql-1`) |
| Ports | override with `OPENEMR_TEST_HTTP_PORT` / `OPENEMR_TEST_HTTPS_PORT` |

## Sign in to the web UI

User `admin`; the password is `OE_PASS` in `docker-compose.yml` (test-only). For a browser driven
by an agent, don't type it: run `bun scripts/openemr-test/web-session.ts`, which signs in over
HTTP and stores the session cookies and a `start_url` in `.state/web-session.json`. Set the
cookies for `http://localhost:8380` (CDP `Network.setCookie`) and open `start_url`: the tabbed UI
needs its one-time `token_main` and logs out without it. Then dismiss the registration prompt
("Ask again later"), and open a patient through the search box (top right); opening
`demographics.php?set_pid=` directly answers "Authentication Error".

Where things show in the chart (Patient → Dashboard): **Medical Problems**, **Allergies**,
**Medications** (the medication list), **Prescriptions** (what FHIR `MedicationRequest` writes),
**Surgeries** under the issues list (Patient → Issues), and **Documents** (Patient → Documents →
Medical Record). Screenshots for V3, V14 and V17 are in `screenshots/`.

## What the scripts set up

- `docker-compose.yml`: OpenEMR 8.6.0 and MariaDB 11.8, project `fl-openemr-test`. The image's
  entrypoint applies `OPENEMR_SETTING_*` variables to the `globals` table on every start
  (checked: `rest_api`, `rest_fhir_api`, `rest_system_scopes_api` = 1, `site_addr_oath` =
  `https://localhost:9380`). The 7.0.0 image does not; `v8-old-image.sh` sets them in SQL.
- `register-clients.ts` (keys, secrets and the refresh token go to the gitignored `.state/`):
  1. **backend** client: `private_key_jwt` with a generated RSA key (RS384), `system/*.rs` for
     the resources Firstline reads, `system/*.$export`, `system/*.$bulkdata-status`,
     `system/Binary.read`. Tokens come from `client_credentials` and last 60 seconds.
  2. **user** client: confidential, `client_secret_post`, authorization code + PKCE with
     `offline_access`, `api:fhir` with `user/<Resource>.rs` + `.cud`, and `api:oemr` with
     `user/patient.crus`, `user/document.crs`, `user/surgery.cruds`, `user/medical_problem.cruds`,
     `user/allergy.cruds`, `user/medication.cruds`, `user/encounter.crus`, `user/vital.crus`.
  Both are enabled in SQL (`oauth_clients.is_enabled`), the same as Admin → System → API Clients
  → Enable. The sign-in posts OpenEMR's own login and consent forms (no browser needed); the
  redirect URI is never contacted, the code is read from the `Location` header.
- `seed.ts`: through OpenEMR's own API, 10 patients with 2 problems, 1–2 allergies and 2
  medicines each, a visit with vitals for two of them, a surgery for two, and a note document
  (UTF-8 text, Arabic or Ukrainian line) for two. A patient with a 1-letter last name is
  attempted and must be refused.

## Memory

Measured with `docker stats` after seeding and a verify run: OpenEMR about 200–300 MiB, MariaDB
about 200 MiB (limits 2 GiB and 1 GiB). The image is 3.7 GB on disk. Stop it when idle.

## Test install

(P0-F)
