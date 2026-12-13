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

A Firstline install on the shared test server, deployed from a branch with the install test
harness (`scripts/install/test/`). Phase checks run against it. It holds made-up data only, and
redeploying or reseeding it is fine. The server also runs other apps: they must keep running, and
their databases are never touched.

### Config

Everything that names the server lives in the gitignored `scripts/install/test/.env.local`. Copy it
from another worktree if yours has none. Never commit it or print its values.

| Variable | What it is |
|---|---|
| `TEST_SSH_HOST` | SSH alias of the test server |
| `TEST_DOMAIN` | Wildcard test domain. The install answers at `https://<name>.$TEST_DOMAIN` |
| `TEST_PAUSE_MATCH` | Container name parts of the other apps the harness pauses during a deploy |
| `TEST_DEMO_PASSWORD` | Password of the made-up demo staff the seed creates. If it's missing, add a random value |

The examples use the install name `t2`. Its Coolify project is `firstline-test-t2`.

### 1. Deploy the branch

```sh
export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH
git fetch origin openemr
scripts/install/test/session.sh status        # someone else's open session? Wait for it.
scripts/install/test/run.sh install --name t2 --keep -- --branch openemr
```

- Takes about 5 minutes, including pausing the other apps. Coolify builds the branch's head
  commit on GitHub, so push first.
- `--keep` leaves the session open, so the other apps stay paused. The install keeps running
  without the pause. End the session straight after the deploy:

```sh
scripts/install/test/session.sh end
scripts/install/test/session.sh status        # "no open session"; the other apps are running
```

Confirm the deployed commit before checking anything. Read env with a key allow-list only:
`FIRSTLINE_*` values are secrets.

```sh
set -a; . scripts/install/test/.env.local; set +a
ssh "$TEST_SSH_HOST" 'docker exec $(docker ps -q --filter label=coolify.projectName=firstline-test-t2 \
  --filter label=com.docker.compose.service=web) sh -c "printenv | grep -E \"^(SOURCE_COMMIT|COOLIFY_BRANCH)\""'
git rev-parse origin/openemr                  # must equal SOURCE_COMMIT
```

### 2. Seed made-up data

`apps/web/scripts/seed-demo.ts` only runs on an empty database, and the web image is a standalone
Next.js build without the seed's packages. The script below therefore wipes the install's
database, lets the `migrate` image of the same commit install the schema, and runs the seed in
that image with the seed's own files copied in. It touches only containers labelled
`firstline-test-<name>`. The password goes to the server over stdin into a root-only file and is
deleted afterwards.

Save it as `$TMPDIR/seed-test-install.sh` and run it from the worktree root:
`bash $TMPDIR/seed-test-install.sh t2` (about 1 minute). It prints the demo accounts, not the password.

```bash
#!/usr/bin/env bash
# Wipe a test install's database, reinstall the schema and load the demo seed.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
. scripts/install/test/.env.local
: "${TEST_SSH_HOST:?}" "${TEST_DEMO_PASSWORD:?set TEST_DEMO_PASSWORD in .env.local}"
NAME="${1:-t2}"
PROJECT="firstline-test-$NAME"
STATE=/root/firstline-install-test

printf '%s' "$TEST_DEMO_PASSWORD" | ssh -o BatchMode=yes "$TEST_SSH_HOST" \
  "umask 077; mkdir -p $STATE; cat > $STATE/demo-password"

# Files the migrate image lacks: the seed, its data import, the path aliases, @firstline/shared.
tmp="$(mktemp -d)"
mkdir -p "$tmp/scripts" "$tmp/packages"
cp apps/web/scripts/seed-demo.ts "$tmp/scripts/"
cp -R apps/web/data "$tmp/"
cp apps/web/tsconfig.json "$tmp/"
rsync -a --exclude node_modules packages/shared "$tmp/packages/"
COPYFILE_DISABLE=1 tar --no-xattrs -czf - -C "$tmp" . | ssh -o BatchMode=yes "$TEST_SSH_HOST" "cat > $STATE/seed.tgz"
rm -rf "$tmp"

ssh -o BatchMode=yes "$TEST_SSH_HOST" "PROJECT=$PROJECT STATE=$STATE bash -s" <<'REMOTE'
set -euo pipefail
q() { docker ps -aq --filter "label=coolify.projectName=$PROJECT" --filter "label=com.docker.compose.service=$1" | head -1; }
W="$(q web)"; PG="$(q postgres)"
[ -n "$W" ] && [ -n "$PG" ] || { echo "no running install for $PROJECT" >&2; exit 1; }
UUID="$(docker inspect "$W" --format '{{index .Config.Labels "coolify.applicationUuid"}}')"
IMG="${UUID}_migrate:$(docker exec "$W" printenv SOURCE_COMMIT)"
docker image inspect "$IMG" >/dev/null
umask 077
{ echo "DATABASE_URL=$(docker exec "$W" printenv DATABASE_URL)"
  echo "DEMO_PASSWORD=$(cat "$STATE/demo-password")"
  echo "NODE_ENV=development"; } > "$STATE/seed.env"
trap 'rm -f "$STATE/seed.env" "$STATE/seed.tgz" "$STATE/demo-password" "$STATE/seed.log"' EXIT

echo "== wipe database ($PROJECT)"
docker exec "$PG" sh -c 'psql -q -U "$POSTGRES_USER" -d postgres -c "drop database if exists firstline with (force)" -c "create database firstline"'
echo "== install schema"
docker run --rm --network "$UUID" --env-file "$STATE/seed.env" "$IMG" 2>&1 | tail -3
echo "== seed"
docker run --rm -i --network "$UUID" --env-file "$STATE/seed.env" "$IMG" sh -c '
  tar xzf - -C /app &&
  mkdir -p node_modules/@firstline && ln -sfn /app/packages/shared node_modules/@firstline/shared &&
  bun scripts/seed-demo.ts' < "$STATE/seed.tgz" > "$STATE/seed.log" 2>&1 \
  || { grep -viE password "$STATE/seed.log" | tail -20; exit 1; }
grep -viE password "$STATE/seed.log" | tail -25
echo "== restart web"   # drops cached settings and sessions from before the wipe
docker restart "$W" >/dev/null
for i in $(seq 1 30); do
  s="$(docker inspect "$W" --format '{{.State.Health.Status}}')"; [ "$s" = healthy ] && break; sleep 4
done
echo "web: $s"
REMOTE
```

Expected output: 54 or more migrations recorded, "Demo data seeded", ten staff accounts and 16
patients. Anyone signed in before the wipe has to sign in again.

### 3. Sign in on the web

Open `https://t2.$TEST_DOMAIN/`. It redirects to `/auth/login`. Sign in as
`amira@demo.firstline.local` (triage and admin) with `$TEST_DEMO_PASSWORD`; "Login with Password"
opens `/home` ("Welcome back, Amira!"), and `/patient-dashboard` lists the made-up patients.
Script the browser so it reads the password from `.env.local` and never prints it. Every demo
account in the seed output uses the same password.

### 4. Sign in on the iOS simulator

Build a Release simulator app. It carries its own JS bundle, so Metro isn't needed:

```sh
pnpm install --frozen-lockfile
UDID=$(sim-pick --type iPhone --for <your-task>)
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
(cd apps/mobile/ios && pod install)
(cd apps/mobile/ios && xcodebuild -workspace FajrEMR.xcworkspace -scheme FajrEMR \
  -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$TMPDIR/dd-ios" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
  IPHONEOS_DEPLOYMENT_TARGET=16.0 CODE_SIGNING_ALLOWED=NO build > "$TMPDIR/xcodebuild.log" 2>&1)
git checkout apps/mobile/ios/Podfile.lock     # only after the build
xcrun simctl install "$UDID" "$TMPDIR/dd-ios/Build/Products/Release-iphonesimulator/FajrEMR.app"
xcrun simctl launch "$UDID" care.firstline
```

- About 6 minutes with Pods cached. `ARCHS=arm64` is required (CTranslate2 is arm64 only).
- A new install asks for "Your organization's address" first. Type `https://t2.$TEST_DOMAIN`,
  then tap Continue. "Is this your organization?" shows the host: tap Continue again.
- On the sign-in screen, type the demo email and `$TEST_DEMO_PASSWORD`, then tap Sign In. The
  home screen says "Welcome back, Amira!" with the Triage and Administrator badges. Collapse the
  Data Preferences sheet with its chevron.
- Drive it with idb (`idb ui describe-all`, `tap`, `text`). The email and password fields have
  no labels, so find them by position in describe-all. Type in 4-character chunks from a script
  that reads `.env.local` and prints only lengths.
- When done: `idb disconnect`, `sim-pick --release "$UDID"`, `rm -rf "$TMPDIR/dd-ios"` (about 4 GB).

### 5. Sign in on the Pixel

Not possible yet: the Android build fails, so no Firstline app is on the Pixel. Building it needs:

- JDK 17. `android/gradle.properties` points `org.gradle.java.home` at a JDK that isn't installed
  here; pass `-Dorg.gradle.java.home=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home`.
- A signing key for release builds. There's no `release.keystore`, so sign with the debug key:
  `-PROCK_UPLOAD_STORE_FILE=debug.keystore -PROCK_UPLOAD_STORE_PASSWORD=android
  -PROCK_UPLOAD_KEY_ALIAS=androiddebugkey -PROCK_UPLOAD_KEY_PASSWORD=android`, and
  `-PreactNativeArchitectures=arm64-v8a` for a Pixel-only build. Gradle installs NDK 27.0.12077973
  on the first run.
- Two fixes in the repo, which block the build today:
  - `react-native-audio-api` 0.8.4 doesn't compile against React Native 0.84 on Android
    (`react/jni/CxxModuleWrapper.h` not found). It needs a version that supports 0.84, or a patch.
  - The JS bundle task can't find `hermesc`. React Native 0.84 ships it in the `hermes-compiler`
    package (`node_modules/hermes-compiler/hermesc/osx-bin/hermesc`), so set
    `react { hermesCommand = ... }` in `apps/mobile/android/app/build.gradle`.

Once it builds: `adb install` the release APK, open it, type the server address and the demo sign-in
as on iOS, and take the screenshot with `adb exec-out screencap -p > shot.png`. The Pixel is Kyle's
own phone. Restore every setting you change (`adb reverse --remove-all` if you used it), leave
other apps alone, and uninstall only what you installed.

### Known gaps

- The test install runs no sync service, so the phone signs in but shows 0 patients under Data
  Preferences. The web shows the seeded patients.
- Phone sign-in uses the password only. Passkeys work only on the domains in the app's
  entitlements.

### OpenEMR on the test server

From Phase 3, Firstline on the test install talks to a test OpenEMR over real HTTPS. The same
OpenEMR 8.6.0 runs on the test server as a plain compose project `fl-openemr-test` (not a Coolify
app), on Docker network `coolify` behind Coolify's proxy, at `https://oemr-test.$TEST_DOMAIN`
with a Let's Encrypt certificate. Memory limits: OpenEMR 1 GiB, MariaDB 512 MiB. No ports are
published. It holds made-up data only. Stop it when the check is done.

```sh
scripts/openemr-test/remote-up.sh [env-file]     # about 3 minutes, image pull included
scripts/openemr-test/remote-run.sh register-clients.ts
scripts/openemr-test/remote-run.sh seed.ts
scripts/openemr-test/remote-run.sh verify.ts --no-fixture
scripts/openemr-test/remote-down.sh [env-file]   # stops it and deletes its containers and volumes
```

- The env file is the harness config (default `scripts/install/test/.env.local`, or
  `TEST_ENV_FILE`). The scripts use `TEST_SSH_HOST` and `TEST_DOMAIN` from it.
  `OPENEMR_REMOTE_NAME` changes the host to `oemr-<name>.$TEST_DOMAIN`.
- `remote-up.sh` refuses to start when the server has less than 2000 MiB available
  (`OPENEMR_REMOTE_MIN_FREE_MB`). It prints `free -m` before and after, waits on the container's
  health check, then on `/apis/default/fhir/metadata` from this machine **without** `--insecure`,
  so a pass means the certificate is valid. A new host name can take a minute for its certificate.
- The admin and database passwords are generated on the first start and kept in the gitignored
  `.state/remote.env` (mode 600). On the server they sit in a root-only `.env` next to the compose
  file (`/root/fl-openemr-test/`), which `remote-down.sh` deletes. Never print either file.
- `remote-run.sh` points the TypeScript scripts at the test server (`OPENEMR_TEST_BASE`,
  `OPENEMR_TEST_ADMIN_PASS`, and `db.sh` over SSH) and keeps their keys and tokens in
  `.state/remote/`, apart from the local stack's. Pass `--no-fixture` to `verify.ts`: the fixture
  comes from the local stack.
- It doesn't use the harness session: the other apps keep running alongside it. Check they are
  still up afterwards (`remote-down.sh` lists the running containers).
- Measured after seeding and a verify run: OpenEMR about 120–160 MiB, MariaDB about 200–220 MiB;
  the server's available memory dropped by about 400 MiB and came back after `remote-down.sh`.
- The first start pulls the 3.7 GB image. `remote-down.sh` leaves the image on the server for the
  next start; `docker image rm openemr/openemr:8.6.0 mariadb:11.8` there frees the disk.

### When you're done

- `scripts/install/test/session.sh status` shows "no open session" and the other apps running.
- The test OpenEMR is down: `remote-down.sh` ran, or nothing is labelled `fl-openemr-test` in
  `docker ps -a` on the server.
- Leave the install up for the next phase check. `scripts/install/test/cleanup.sh` deletes it,
  database included: ask Kyle first.
