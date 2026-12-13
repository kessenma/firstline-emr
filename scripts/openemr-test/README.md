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

## Phase 5 end to end

`e2e/phase-5.ts` replays the phone's list uploads with the phone's own code (`listItemUpload.ts`,
`uploadRoutes.ts`' batch order, the shared `syncRowFromInput` / `syncColumnsFromUpdate`): create,
create again with the same id, edit, a stale offline edit after a web edit (later edit wins per
field), stop and restart a medicine, remove, "no known allergies", refused and retried answers,
a patient created offline with an item in the same batch, and the old app's text `PATCH` and
create. It checks rows and summary columns in the database. With `POWERSYNC_URL` it also reads
PowerSync's `/sync/stream` with the login's PowerSync token and checks that `clinical_lists`
matches the database, gets a new row and an edit, and drops a removed one.

- Run on the local stack with PowerSync (`powersync/up.sh`, its dev server):
  `BASE_URL=http://localhost:<web port> DATABASE_URL=<stack db> POWERSYNC_URL=http://localhost:<ps port>
  bun scripts/openemr-test/e2e/phase-5.ts`. Without `POWERSYNC_URL` the stream checks are skipped.
- Sign-in as phase-1.ts (`E2E_EMAIL` / `E2E_PASSWORD`). It deletes its own patients at the end.

## Phase 3 end to end

`e2e/phase-3.ts` connects a Firstline dev server to the test OpenEMR, pulls, sends two made-up
patients, sends again, pulls again, checks "changed in OpenEMR" and a revoked sign-in, then
undoes its own pulls (`E2E_KEEP_PULLED=1` keeps them). It resets the OpenEMR first
(`E2E_RESET=skip` doesn't) and writes the time to the reset log, so tell anyone sharing it.

- Start the dev server with `FHIR_CONNECTION_KEY` set. No `NODE_EXTRA_CA_CERTS`: the script first
  connects without the local OpenEMR's certificate (refused, with the reason), then pastes it as
  the organization's own certificate authority (`scripts/openemr-test/.tls/server.cert.pem`, a
  self-signed CA:TRUE certificate kept across resets; `.tls/` is gitignored). A server started with
  `NODE_EXTRA_CA_CERTS` still passes; only the refusal check is skipped.
- Run: `BASE_URL=http://localhost:<port> DATABASE_URL=<scratch db> E2E_SERVER_LOG=<dev log>
  bun scripts/openemr-test/e2e/phase-3.ts`. Staff sign-in comes from `E2E_EMAIL` /
  `E2E_PASSWORD` (or `DEMO_PASSWORD`). Without `DATABASE_URL` only the API-level checks run.
- `E2E_EXPECT_NO_KEY=1` checks a server started without `FHIR_CONNECTION_KEY`: the connection
  routes answer 503 naming the setting, other admin sections work.
- On a test install, against the OpenEMR on the test server (`remote-up.sh` first):
  `TEST_ENV_FILE=<harness .env.local> scripts/openemr-test/e2e/phase-3-test-install.sh t2`.
- Screenshots of the OpenEMR web UI: `p3-web-session.ts` signs in and stores the cookies and a
  one-time start URL in `.state/[remote/]web-session.json` (remote: `remote-run.sh
  p3-web-session.ts`). Set the cookies in the browser and open the start URL first.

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
- The harness turns on offline sync the way a self-hoster does (`install.sh --sync-domain`):
  PowerSync runs as the starter stack's `powersync` service at `https://t2-sync.$TEST_DOMAIN`, with
  its own storage database, and the web advertises that address in `/api/org/profile`, where the
  app reads it. The run passes only when `/probes/liveness` answers there over HTTPS.
  `--no-sync` (before `--`) leaves it off. It uses about 370 MiB on the server.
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

Run it from the worktree root: `bash scripts/openemr-test/seed-test-install.sh t2` (about 1
minute). It prints the demo accounts, not the password.

The script is `scripts/openemr-test/seed-test-install.sh`.

Expected output: 54 or more migrations recorded, "Demo data seeded", ten staff accounts and 16
patients. Anyone signed in before the wipe has to sign in again.

### 3. Read the sync stream from this machine

`scripts/openemr-test/powersync/measure-buckets.ts` signs in through `/api/auth/mobile-login`,
takes the PowerSync token the phone gets and reads `/sync/stream` up to the first checkpoint:

```sh
set -a; . scripts/install/test/.env.local; set +a
BASE_URL="https://t2.$TEST_DOMAIN" POWERSYNC_URL="https://t2-sync.$TEST_DOMAIN" \
  E2E_PASSWORD="$TEST_DEMO_PASSWORD" bun scripts/openemr-test/powersync/measure-buckets.ts \
  --email james@demo.firstline.local
```

After the seed: `reference_data` with 16 patients and `clinical_lists` with the seeded list items
(29). Admins (omar, amira) also get `global`. Wrap it in a script so the password isn't echoed.

### 4. Sign in on the web

Open `https://t2.$TEST_DOMAIN/`. It redirects to `/auth/login`. Sign in as
`amira@demo.firstline.local` (triage and admin) with `$TEST_DEMO_PASSWORD`; "Login with Password"
opens `/home` ("Welcome back, Amira!"), and `/patient-dashboard` lists the made-up patients.
Script the browser so it reads the password from `.env.local` and never prints it. Every demo
account in the seed output uses the same password.

### 5. Sign in on the iOS simulator

Build a Release simulator app. It carries its own JS bundle, so Metro isn't needed:

```sh
pnpm install --frozen-lockfile
UDID=$(sim-pick --type iPhone --for <your-task>)
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
(cd apps/mobile/ios && pod install)
(cd apps/mobile/ios && xcodebuild -workspace FajrEMR.xcworkspace -scheme FajrEMR \
  -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$TMPDIR/dd-ios" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
  IPHONEOS_DEPLOYMENT_TARGET=16.0 CODE_SIGN_IDENTITY=- build > "$TMPDIR/xcodebuild.log" 2>&1)
git checkout apps/mobile/ios/Podfile.lock     # only after the build
xcrun simctl install "$UDID" "$TMPDIR/dd-ios/Build/Products/Release-iphonesimulator/FajrEMR.app"
xcrun simctl launch "$UDID" care.firstline
```

- About 6 minutes with Pods cached. `ARCHS=arm64` is required (CTranslate2 is arm64 only).
  `CODE_SIGN_IDENTITY=-` gives the app simulated entitlements: without them the Keychain fails and
  PowerSync never opens its database (no patients).
- A new install asks for "Your organization's address" first. Type `https://t2.$TEST_DOMAIN`,
  then tap Continue. "Is this your organization?" shows the host: tap Continue again.
- On the sign-in screen, type the demo email and `$TEST_DEMO_PASSWORD`, then tap Sign In. The
  home screen says "Welcome back, Amira!" with the Triage and Administrator badges. Collapse the
  Data Preferences sheet with its chevron.
- Drive it with idb (`idb ui describe-all`, `tap`, `text`). The email and password fields have
  no labels, so find them by position in describe-all. Type in 4-character chunks from a script
  that reads `.env.local` and prints only lengths.
- When done: `idb disconnect`, `sim-pick --release "$UDID"`, `rm -rf "$TMPDIR/dd-ios"` (about 4 GB).

### 6. Sign in on the Pixel

The Android build works on branch `openemr-android-build` only (not merged into `openemr`). Build
from `apps/mobile/android` with `./gradlew :app:assembleRelease` and:

- JDK 17. `android/gradle.properties` points `org.gradle.java.home` at a JDK that isn't installed
  here; pass `-Dorg.gradle.java.home=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home`.
- A signing key for release builds. There's no `release.keystore`, so sign with the debug key:
  `-PROCK_UPLOAD_STORE_FILE=debug.keystore -PROCK_UPLOAD_STORE_PASSWORD=android
  -PROCK_UPLOAD_KEY_ALIAS=androiddebugkey -PROCK_UPLOAD_KEY_PASSWORD=android`, and
  `-PreactNativeArchitectures=arm64-v8a` for a Pixel-only build. Gradle installs NDK 27.0.12077973
  on the first run.
- Node on PATH (the build runs `node` to find `hermesc`) and `JAVA_HOME` set to the same JDK.
- The branch's fixes: a pnpm patch for `react-native-audio-api` 0.8.4 (React Native 0.84 removed
  `CxxModuleWrapper.h`), `hermesCommand` pointing at the `hermes-compiler` package, icon XML
  comments without `--`, and R8 off for release (no keep rules yet; it stripped ExecuTorch classes).
- Output: `app/build/outputs/apk/release/app-release.apk` (~100 MB). Delete `app/build` and
  `.gradle` after, and stop the daemon with `./gradlew --stop`.

Then `adb install` the release APK, open it, type the server address and the demo sign-in
as on iOS, and take the screenshot with `adb exec-out screencap -p > shot.png`. The Pixel is Kyle's
own phone. Restore every setting you change (`adb reverse --remove-all` if you used it), leave
other apps alone, and uninstall only what you installed. While the Pixel is locked the app still
starts (check `adb logcat | grep ReactNativeJS`), but `screencap` returns a black frame: screenshots
and sign-in need Kyle to unlock it.

### Known gaps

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
