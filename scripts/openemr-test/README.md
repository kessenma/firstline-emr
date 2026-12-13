# OpenEMR test environment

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

### When you're done

- `scripts/install/test/session.sh status` shows "no open session" and the other apps running.
- Leave the install up for the next phase check. `scripts/install/test/cleanup.sh` deletes it,
  database included: ask Kyle first.
