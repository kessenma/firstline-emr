# Easy install: testing checklist

What was checked while building the [easy install plan](easy-install-plan.md), and what still
needs a person. Newest first within each section.

## Environments

| Environment | Why | Where |
| --- | --- | --- |
| Shared test server (existing Coolify 4.7, Traefik, other apps running) | The common case: an admin who already runs Coolify | `*.testing.firstline.care`, driven by `scripts/install/test/` |
| Short-lived Hetzner server (fresh Ubuntu 24.04, x86, 2 vCPU / 4 GB) | No Coolify yet: the installer installs it | Hetzner `test` project, deleted after the run |
| Local Docker (this Mac) | Fast loop for the starter compose file | `docker compose -f docker-compose.yaml` with a hand-written env file |
| Local `next dev` + scratch Postgres | Setup code, health route, Server Setup screen | port 3330, scratch DB on 5499 |

## Checked automatically

- **Coolify login gate, patient bot prompt (installer 0.2.0):** second fresh `cx23` run in tmux (a
  real terminal). A fake patient bot token was rejected by Telegram and asked again; Enter skipped it
  with a warning. The red "log in to Coolify now" box appeared right after Coolify installed and the
  installer waited. A curl login with the one-time password landed on Coolify's
  `/force-password-reset` page; after the password was changed (through tinker, standing in for that form) the installer went on by itself
  ("Logged in to Coolify, with your own password") and finished in 6 minutes of build. The install
  file then holds no Coolify password. `--check-only --domain` printed the IP and the two A records.
  Not checked: a real bot token end to end (the getMe parsing was checked with stubbed answers).

- **Fresh Ubuntu, no Coolify, x86 (S4, S6):** `install.sh` on a new Hetzner `cx23` (2 vCPU, 4 GB, no
  swap): added 4 GB swap, installed `jq`, waited for DNS, installed Coolify with a predefined admin,
  switched the proxy to Caddy, deployed Firstline; about 12 minutes from start to "Firstline is
  ready". Both certificates issued, storage routed through Caddy with no proxy file, installer token
  deleted and Coolify's API switched back off. The server and its two DNS records were deleted
  afterwards.
- **Old Coolify (S8):** on Coolify 4.0.0-beta.463 the installer stops with "too old, update
  Coolify first" and changes nothing. Then Coolify was updated to 4.7.10 on the test server; its
  other apps kept running.
- **Existing Coolify, Traefik, other apps on the server (S2, S3):** `install.sh` → project, resource,
  build, Let's Encrypt certificate, `/api/health` 200, in about 2.5 minutes on 4 vCPU. Coolify
  filled in every generated value (database password, storage keys, NextAuth secret, TOTP key,
  service key, setup code); `NEXTAUTH_URL`, `WEBAUTHN_RP_ID`, `PUBLIC_URL` and the storage
  endpoint all came out right from the two domains. The other apps on the server came back healthy
  after the session.
- **Re-run (S5):** running the installer again reused the project and resource, deployed the new
  commit, and every generated secret stayed the same.
- **Setup code (Phase 3):** wrong code → refused on `/setup` and on sign-up; right code → first
  account becomes admin; once a user exists the code is ignored and setup routes say so. Ten wrong
  codes from one address lock it out for 15 minutes (unit test).
- **File storage through the public domain:** bucket created by `storage-init`; Server Setup's
  bucket check passes over `https://<storage domain>`; uploading an organization logo and reading
  it back works.
- **Server Setup section:** all five checks green on the test install (database, storage,
  notifications server, public address, two-factor key); features show Ready / Half set up / Off;
  secrets show only a hint.
- **Sessions survive a web container restart** (same `NEXTAUTH_SECRET`).
- **Boot with only the required variables:** production build, scratch database, no `.env` file:
  `/api/health` 200, `/setup` 200, sign-up works.
- **Unit tests:** web 105 pass, shared 38 pass (TOTP key formats, setup code, registry ↔ code
  sync, Server Setup states and secret hints).
- **Smoke run of the test scripts:** hello-world behind Coolify's proxy, certificate in ~25 s,
  cleanup, paused apps back.

## For Kyle to check

- [ ] Open `https://t2.testing.firstline.care` (left running on the test server). Sign-in details
      are in `~/.hermes/cache/scratch/easy/t2-admin.txt` on the Mac mini. Look at Admin →
      Server Setup and the `/setup` screen wording.
- [ ] Read the installer's questions and summary (`scripts/install/install.sh`) for tone.
- [ ] Look at the /install page (`cd apps/site && pnpm build && npx serve out`, or after deploy at
      firstline.care/install). Things added beyond the ask: a pre-production note, a "download and
      read it first" block, a `/install.sh.sha256` file, "Skip to end" / "Expand all" buttons; the nav
      link says "Self-host" and is hidden on phones (the footer link isn't). The replay is written
      from the script's output with example values, not recorded from a run.
- [ ] Try the installer with a real staff bot token (the test runs skipped tokens: a fake token
      would make the notifications server retry Telegram all night).
- [ ] Decide when to remove the test install: `scripts/install/test/cleanup.sh` (deletes only
      `firstline-test-*` projects and test containers).
- [ ] Firstline prod: merging this branch redeploys `web` with the new healthcheck and without the
      unused variables (no value changes needed). Deploy-order note: none — every change is
      backwards compatible, and the setup code only applies when `FIRSTLINE_SETUP_CODE` is set.

## Found along the way

- Fixed: signed-out visitors couldn't open `/setup` (the proxy sent them to sign-in, which sent
  them back to `/setup`). Now `/setup` and `/api/health` are public.
- Fixed: `utils/s3-config.ts` turned `http://host:port` into `https://http://…`; it now uses a
  full URL as given, like the storage service.
- Fixed: RustFS 1.0.7 answers 403 on `/rustfs/health/live`; the image's healthcheck now uses
  `/health/live`.
- Fixed: the Go notifications server needs `?sslmode=disable` for the internal Postgres.
- Coolify 4.7's `config/constants.php` has several `'version'` keys; the installer asks Laravel's
  config instead of grepping.
- Seen once, not reproduced: right after the first sign-in, a redeploy seemed to sign the test
  admin out. A restart afterwards kept the session. Worth watching.

## Rerunning the checks

```sh
cd ~/ws/firstline-emr-easy-install
scripts/install/test/run.sh smoke                                  # DNS + TLS on the test server
scripts/install/test/run.sh install --keep -- --branch <branch>   # full install, left running
scripts/install/test/cleanup.sh && scripts/install/test/session.sh end
(cd apps/web && ~/.bun/bin/bun test) && (cd packages/shared && ~/.bun/bin/bun test src)
```
