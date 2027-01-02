# Versions, phone and server compatibility, and What's new: plan

Status: Phase 0 is on `main` (pull request 93); Phase 2 is on `main` (pull request 97);
Phase 3 is planned in [whats-new-in-the-apps.md](whats-new-in-the-apps.md); Phases 0B, 1, 3 and 4 not started. Kyle
answered its questions on 24 Dec 2026 and Q23 on 27 Dec 2026 (Decisions, below); his answer on Q19
changed the changelog to `CHANGELOG.md` (D7, D8), and Q23 decided what installs follow (D11).
Code facts were read on `main` at `55398347` (23 Dec 2026); App Store Connect was read with `asc`
the same day. Die Kartei and PocketDev were read from their local checkouts (Die Kartei at
`20829f1e`, 11 Dec 2026; PocketDev at `2f6a6ac`, 24 Nov 2026), read-only. Sources are at the end.

## Goal

Every Firstline server and phone build has a version number people can read, the server enforces a
written rule about which phone builds it serves, database changes stay readable by the previous
phone release, and one changelog feeds the app's What's new, the docs and the store notes. Kyle on
compliance Q31: "add a 'what's new' like feature where we can keep track of a change log", and a
table of which phone versions work with which server versions, "as the tables and sql schemas keep
changing ... an entire version control plan ... very needed to keep this project stable long term."

## Why this is needed

- A server is identified only by the commit and branch it runs (`SOURCE_COMMIT`, `COOLIFY_BRANCH`;
  `apps/web/lib/server-config/version.ts`). `apps/web/package.json` says `1.0` and never moves.
- The iPhone build's marketing version is `1.0.141` with build `142`
  (`apps/mobile/ios-version.json`): the patch number is raised on every build, so it works as a
  build counter, not a version. Android says `1.0` / `1` (`apps/mobile/android/app/build.gradle`);
  Android is not published yet (`publishing/index` docs page).
- Compatibility exists as one number, the data shape (`DATA_SHAPE = 1` in
  `packages/shared/src/user/dataShape.ts`, built on 22 Dec). The server refuses a phone whose
  number is lower (HTTP 426, `APP_TOO_OLD`); the phone refuses a server whose number is lower
  ("This server has not been updated yet."). So both must be equal: the first time the number
  moves, every phone and every server has to change on the same day.
- There is no release-level changelog. The docs keep a per-page history and collect it at
  `/changelog/` (84 history files, `apps/docs/content/history/`), which is for IT and developers.
  TestFlight builds go up with the fixed text "Automated build via Fastlane"
  (`apps/mobile/ios/fastlane/Fastfile`).

## What the two other projects do

| | Die Kartei | PocketDev |
| --- | --- | --- |
| Changelog | `german-ai-flashcards/Resources/whats_new.json`: an `"unreleased"` entry on top, one highlight per user-visible change; nobody types versions or dates | none found |
| Script | `scripts/whats_new.py` (`check`, `render`, `stamp`); `scripts/deploy.py` renames `unreleased` to the shipping version and sends the same text to TestFlight ("What to Test") and to the App Store's What's New (4000 characters at most) through `asc` | none |
| In the app | A sheet once at launch after an update (last seen version kept on the device), and Settings → About → What's New; Debug builds preview `unreleased` | Settings shows the phone app's version and the server agent's version |
| Compatibility | Not applicable (no server) | `agent-compat.json` with one row (`mobile 1.0.0`, `agent_stable 0.2.0`); no code reads it |
| Server updates | Not applicable | The agent checks for updates every 6 hours and can roll back to an archived version (`docs/agent/update-system.md`) |
| Play Store | The Android app has its own `whats_new_android.json`; no Play Store notes step was found in the local checkout | Not applicable |

Lessons taken: Die Kartei's single file with an `unreleased` entry, a checking script and stamping at
release work well and stop hand-typed versions. Firstline keeps that idea in Markdown instead of
JSON (Kyle on Q19), with a build step that turns it into data. PocketDev shows that a compatibility table nobody's
code reads goes stale after one row: Firstline's table must be read by the server and checked by a
test.

## Outcome we want

- Server releases have SemVer numbers (tags on `main`); the server shows its version, not only a
  commit. Installs follow a `stable` branch that moves only to release tags; test servers follow
  `main` (D11).
- Phone releases have SemVer marketing versions with a separate build number.
- A compatibility window: each phone release works with the current and the previous data shape,
  and each server serves phones of the current and the previous shape, unless a release says it is a
  clean break.
- Database changes follow "add first, remove a release later", so the previous phone keeps working.
- One changelog file feeds the phone's What's new sheet, a What's new page on the web, the docs, the
  admin's "what's new since your version", and the store notes.
- A written release checklist.

## Non-goals

- Automatic server updates. Servers update when their operator redeploys, as today.
- Supporting phone builds older than the window, or the older App Store listing (below) beyond what
  the window gives it.
- Translating the changelog in this plan (the languages work decides; see Coordinating with).
- Changing the per-page docs history; it stays for IT and developers.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Server Setup shows how many commits the server's branch is behind, with feat/fix titles; it asks GitHub once a day and sends only repository, branch and commit; `FIRSTLINE_UPDATE_CHECK=off` turns it off | `apps/web/lib/server-config/version.ts`, `self-hosting/running-your-server` docs | Releases replace "commits behind" with "releases behind" (D10); the same single request |
| F2 | The data shape check is equality in practice (Why) | `apps/web/lib/sessionToken.ts`, `apps/web/lib/dataShape.ts`, `apps/mobile/src/utils/dataShape.ts` | D3 turns it into a window |
| F3 | Phone builds already released compare the numbers themselves: a server whose profile states a higher number shows them the full "too old" screen | `apps/mobile/src/screens/AppTooOldScreen.tsx`, `ServerConfirmCard.tsx` | The phone that understands the window must be released before any server raises its number (D3) |
| F4 | App Store Connect, 23 Dec 2026: "Firstline Care" (`care.firstline`) is in internal TestFlight only, latest build 1.0.141 (142) from 22 Dec; its App Store version 1.0 waits for submission. An older listing, "Fajr Mission EMR" (`com.fajr.emr`), has version 1.2 live on the App Store; it was built before this repository and sends no data shape | `asc apps list`, `asc status` | That old build counts as shape 1. It is served while the window includes 1 and gets the full "too old" answer after |
| F5 | Which builds a given server's staff use is per server: `push_devices.app_version` | `apps/web/db/schema/pushDevices.ts` | Could not be found out from here. The sessions plan stores the app version per session, which makes it visible to admins |
| F6 | The deploy check applies only migrations that add; drops, renames, type changes and backfills stop the deploy for the operator to apply by hand | `apps/web/scripts/check-migrations.ts`, `self-hosting/updating` docs | "Add first, remove later" (D4) already matches the check; the remove step stays a reviewed, manual step listed in the upgrade notes |
| F7 | A change to the sync rules makes every phone download its data again | `apps/mobile/src/services/powersync/CLAUDE.md` | Release notes must say so (an `it` note) |
| F8 | The CLI has its own contract number and is downloaded from the server it talks to | `packages/shared/src/cli/contract.ts` | The CLI needs no row in the compatibility table |
| F9 | The docs site may read repository files at build time but not import workspace packages | `apps/docs/CLAUDE.md` | The docs read the table and the changelog's generated JSON by path (D8) |
| F10 | HTTP 426 is defined for protocol upgrades and RFC 9110 §15.5.22 says the server must send an `Upgrade` header with it; the sign-in's 426 has none | `apps/web/app/api/auth/mobile-login/route.ts` | Small thing: clients use the body's code; add the header or move to another status in Phase 1 |

## Architecture decisions

- **D1. Server versions are SemVer tags on `main`.** `vMAJOR.MINOR.PATCH`: MAJOR for a clean data
  shape break or a required manual upgrade step, MINOR for features and additive migrations, PATCH
  for fixes (SemVer 2.0.0). The build records the nearest tag next to the commit
  (`FIRSTLINE_VERSION`, like `FIRSTLINE_BUILD_COMMIT`); between tags the server shows "1.5.0 plus 12
  commits (abc1234)". `apps/web/package.json`'s version follows the tag.
- **D2. Phone versions are SemVer marketing versions with a separate build number (decided, Q17:
  one number each, tied by the table).** The bump script
  (`apps/mobile/scripts/bump-ios-version.js`) raises only the build number per upload; the marketing
  version moves at a release. Android uses the same version name and the build number as its
  `versionCode`, which must only grow (Android versioning docs).
- **D3. The data shape becomes a window.** Each side states the oldest shape it still works with:
  the server `OLDEST_PHONE_SHAPE`, the phone `OLDEST_SERVER_SHAPE`, next to `DATA_SHAPE`. The server
  serves a phone whose shape is at least its oldest; the phone uses a server whose shape is at least
  its oldest. Default window: the current and the previous shape (oldest = current − 1). A release
  may declare a clean break (oldest = current) when keeping the old shape would cost too much
  (decided, Q16).
  Order rule: the phone release that understands the window ships before any server raises its
  number (F3).
- **D4. Database changes: add, move, then remove.** A release that changes a shape adds the new
  tables or columns and keeps the old ones filled (by the server, or by a database-kept copy where
  rows change in many places), so the previous phone reads and writes what it knows. The release
  after the window closes removes the old ones; that migration is a reviewed manual step (F6) named
  in the upgrade notes. Sync rule changes are named too (F7). The developer page on migrations gets
  this rule with a worked example.
- **D5. A compatibility table the code reads.** `packages/shared/src/version/compat.json`: one row
  per data shape with the first server version, the first phone version, the oldest shapes each
  side accepts, the date and a note. A test fails when `DATA_SHAPE` or the oldest constants do not
  match the top row, or when a stamped release's versions are missing from it. The docs render it
  on a new IT page; the server's public profile (`/api/org/profile`, which already carries
  `dataShape`) adds `version`, `oldestPhoneShape` and the phone version needed, so the "too old"
  screen can say "Update Firstline to 1.6 or later".
- **D6. What an old phone sees.** Inside the window but not the newest: a small banner "An update
  is available" that can be dismissed for that version. Outside the window: today's full screen,
  now naming the version needed. A phone newer than its server and outside the window: today's
  "This server has not been updated yet.", now naming the server's version.
- **D7. One `CHANGELOG.md`, Keep a Changelog style (decided, Q19).** At the repository root, read
  easily on GitHub. An `## [Unreleased]` section on top, then one section per release, newest
  first, with Keep a Changelog's groups (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`,
  `Security`) and one Firstline group, `Upgrade notes`, for IT. Two Firstline rules on top of the
  format:
  - Each line starts with who it is for and where: `- [staff] [phone, web] Notes keep your draft
    when the app closes.` Audiences: `staff`, `admins`, `it`. Platforms: `web`, `phone`, `server`.
    So clinicians never see server notes, and store notes take only phone lines.
  - A released section has a heading `## [1.2.0] - 2027-01-20` (the server's version, a tag on
    `main`) and one line under it that the script writes: `Phone 1.2.0 · data shape 1` (the phone
    release that went with it, if any, and the data shape).
  The rule for every pull request with a change people notice: one line under `[Unreleased]` in
  the right group; never a version or a date. The release script stamps them.
- **D8. A build step and a release script that read it.** `scripts/release/changelog.ts` (run with
  bun, tested with bun test), one parser shared by every command:
  - `check`: the file parses; one `[Unreleased]`, on top; versions descending and matching tags;
    only the known groups; every line has an audience and a platform; the data shape lines match
    `compat.json`; store length limits. Runs in CI.
  - `build`: turns `CHANGELOG.md` into `packages/shared/src/whatsNew/whats-new.generated.json`
    (not committed). The phone sheet, the web menu and Server Setup import it when their apps are
    built; the docs page reads it by path (F9). Each of those builds runs `build` first and fails
    loudly when the file is missing, so a build can't ship an empty What's new.
  - `render <version> --for testflight|appstore|play|github|docs`: one section as text for that
    place. Store notes keep only `staff` and `admins` lines with `phone`, without the tags, within
    the store's limit; `github` is the whole section, which becomes the GitHub release text that
    Server Setup reads for newer releases (D10).
  - `stamp <version> [--phone <version>]`: renames `[Unreleased]` to the version with today's
    date, writes the `Phone … · data shape …` line from `DATA_SHAPE`, puts a new empty
    `[Unreleased]` on top and updates the compare links at the bottom of the file. It refuses an
    empty `[Unreleased]` unless told it is a fixes-only release.
- **D9. Where What's new shows (decided, Q18: all four).** Phone: a sheet once after an update (not on a fresh install) and
  Profile → What's new, staff and admin highlights by role. Web: "What's new" in the user menu with a
  dot until read, remembered per person in their settings. Admins: Server Setup lists what newer
  releases bring before they redeploy. Docs: a What's new page from the same file. Store notes come
  from `render`. The phone finds "what's new since the version I last showed" through the `Phone …`
  lines (D7).
- **D10. The update check counts releases.** When the server runs a tagged release, the daily check
  compares tags instead of commits and fetches the newer releases' notes from the same repository.
  It still sends only the repository and the server's version, and the same setting turns it off.
- **D11. Installs follow `stable`; test servers follow `main` (decided, Q23, 27 Dec 2026).**
  Releases stay tags on `main` (D1). A branch named `stable` points at the newest release tag and
  at nothing else: it gets no commits of its own and only ever moves forward, by fast-forward, to
  the next release tag. New installs and the fork guide follow `stable`; Kyle's test servers keep
  following `main`, like Coolify's Nightly channel
  ([release channels research](release-channels-research.md)). Coolify follows a branch and
  redeploys it, so "releases only" needs no change to Coolify, and Server Setup's daily check
  (F1) then counts the commits of newer releases instead of work in progress.
  - **Who moves `stable`:** only the release steps. Until Phase 4 that is the hand-run list in
    [Release steps](#release-steps-the-checklist-phase-4-automates); from Phase 4 on, the one
    release command: `stamp`, tag `v<version>` on `main`, move `stable` to that tag with a
    fast-forward only (`git push origin v<version>^{commit}:refs/heads/stable`, which the remote
    refuses when it is not a fast-forward; never `--force`), then the GitHub release. If the
    fast-forward is refused, `stable` holds a commit that is not on `main`: the command stops
    and a person looks; it never resets the branch.
  - **An urgent fix while `main` holds unreleased work:** a patch branch cut from the release tag,
    released as a patch tag, `stable` fast-forwarded to it, the fix merged back into `main`
    (research, recommendation 3). `stable` itself never takes a commit.
  - **How an install switches:** in Coolify, the **firstline** resource → **Configuration** →
    **Git Source** → **Branch**, set to `stable` (or `main`), **Save**, then **Redeploy**
    (Coolify's configuration overview names that page; check the label on the running Coolify
    version when Phase 0B writes the docs). The quick install
    sets the same field: `--branch <name>` (or `FIRSTLINE_BRANCH`), and a re-run sets it again,
    so a re-run without `--branch` moves an install to the installer's default.
  - **The installer's default** (`BRANCH="${FIRSTLINE_BRANCH:-main}"` in
    `scripts/install/install.sh`) stays `main` until the first tag and `stable` exist; it changes
    to `stable` in Phase 0B, not before (a default pointing at a missing branch breaks every new
    install).
  - **`stable` missing** (a fork made with GitHub's default "copy the main branch only", a fresh
    copy of the repository, or any time before Phase 0B): when nobody chose a branch, the
    installer looks for `stable` in the repository it deploys and, if it is not there, follows
    `main` and prints one line saying so ("This repository has no stable branch; following
    main."). A branch chosen with `--branch` or `FIRSTLINE_BRANCH` is never replaced: if it does
    not exist the installer stops with that message before touching Coolify. This keeps the
    plan's rule for forks and untagged commits (they show "plus N commits" and the update check
    falls back to commits, edge table).
  - The window (D3) is still what makes an update safe when a server reaches a release before
    the matching phone release passes store review.
- **D12. Where the server's version comes from (Phase 0).** Docker builds have no `.git`
  (`.dockerignore` leaves it out), Coolify builds from a clone it makes itself, and the deploy
  workflow (`.github/workflows/deploy.yml`) only asks the server to redeploy, so no deploy step
  can run `git describe` for the image. The server therefore takes the first of:
  1. `FIRSTLINE_VERSION`, a build argument of `apps/web/Dockerfile` baked into the image as
     `FIRSTLINE_BUILD_VERSION` (the way `SOURCE_COMMIT` becomes `FIRSTLINE_BUILD_COMMIT`), written
     by `scripts/release/version.sh` (`1.2.0` on a tag, `1.2.0+12.abc1234` twelve commits after
     it, `0.0.0-abc1234` with no tag). Local builds, CI builds and anyone building their own
     image pass it. It is not in the compose files, and the server does not read a run-time
     `FIRSTLINE_VERSION`, on purpose: a value typed into Coolify once would stay the same through
     every later update and name the wrong version.
  2. The version stamped into `apps/web/package.json` by the release steps, when it is a full
     `x.y.z`. Every commit `stable` points at is a release commit, so an install following
     `stable` shows its exact release with nothing passed. A test server on `main` shows the
     last release it contains, with its commit next to it in Server Setup.
  3. `0.0.0-<short commit>` from `SOURCE_COMMIT` (Coolify) or the image's build commit, and
     `0.0.0-unknown` when there is neither. `apps/web/package.json` says `1.0` today, which is not
     a full version, so every server shows `0.0.0-<commit>` until the first release.
  Rejected: running `git` at start-up (no `.git` in the image), and a version file the deploy
  writes (the server-side deploy command takes only an app name).

## Data model

No database tables. Two repository files, one generated file and one setting each side:

- `packages/shared/src/version/compat.json` (Phase 0): `{ about, rows }`, rows `{ dataShape,
  oldestPhoneShape, oldestServerShape, firstServerVersion, firstPhoneVersion, date, note }`,
  newest first. First row: shape 1, both oldest 1, both versions `null` until "Turning on
  releases" fills the server's and the phone's first release fills its own.
- `CHANGELOG.md` (D7), edited by hand under `[Unreleased]` only.
- `packages/shared/src/whatsNew/whats-new.generated.json`, written by `changelog.ts build`, not
  committed: `{ releases: [{ version, date, phoneVersion, dataShape, unreleased, lines: [{ group,
  audience, platforms, text }], upgradeNotes: [string] }] }`.
- Server: `FIRSTLINE_VERSION` baked at build as `FIRSTLINE_BUILD_VERSION`, else the release
  number in `apps/web/package.json` (D12). Phone: version and build from the bundle.
- Per person: the last What's new version read on the web, in `user_settings` (a synced table: the
  column is added only if the phone does not need it, otherwise kept on the device; Phase 3 decides
  and records which).

## Release steps (the checklist Phase 4 automates)

1. Every merged change people notice has its line under `[Unreleased]` in `CHANGELOG.md` (CI
   `check`).
2. If the data shape moves: compat row added, oldest constants set, migrations follow D4, upgrade
   notes written. The phone release goes to TestFlight first.
3. `stamp <version> [--phone <version>]`: `[Unreleased]` becomes the version with today's date,
   `apps/web/package.json`'s version becomes `<version>` (D12) and the compat row gets its
   versions; commit; tag `v<version>` on `main`; move `stable` to the tag with a fast-forward only
   (D11); GitHub release text from `render --for github`.
4. Phone: build with the bumped marketing version; TestFlight "What to Test" from
   `render --for testflight`; at submission, the App Store's What's New from `render --for appstore`
   (4000 characters at most). Android, once published: Play release notes from `render --for play`
   (Play Console limits notes per language; check the current limit when Android ships).
5. Docs deploy picks up the What's new page and the table.
6. Servers see "a new release" in Server Setup at their next daily check.

## Small things

- **The update check on "What leaves your server"** (Kyle approved on Q31): one row on
  `leadership/data-and-privacy` saying the server asks GitHub at most once a day for newer
  versions, what it sends, and that `FIRSTLINE_UPDATE_CHECK=off` turns it off. Not edited in this
  plan. Since 23 Dec 2026 the row is on `main` (commit `79b8d7db`, the "GitHub" row); D10 changes
  its wording when releases land (the server's version instead of branch and commit).
- TestFlight builds carry the `[Unreleased]` phone lines as "What to Test" instead of the fixed
  sentence (`render --for testflight` reads them before stamping).
- The 426 answer gets an `Upgrade` header or another status (F10).
- Admins see each person's app version (from the sessions plan) so they know who must update.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Server updated before the matching phone release passes review | Inside the window: old phones keep working (D3, D11) | 1 |
| A phone build released before the window code, against a server whose number moved | It shows its full "too old" screen (F3). Avoided by shipping the window phone first; the release checklist says so | 1, 4 |
| The older App Store listing (F4) | Counts as shape 1; served while 1 is in the window; afterwards the full answer with the version needed | 1 |
| A server several releases behind | Phones newer than its window say "This server has not been updated yet." with its version; Server Setup lists what it misses | 1, 3 |
| A server on a fork or an untagged commit | Shows "plus N commits"; the update check falls back to commits as today | 0 |
| A clean break release | MAJOR version, both oldest = current, upgrade notes say every phone must update on the day | 1 |
| Removing old columns | Manual, reviewed step after the window (F6, D4) | 2 |
| Sync rules changed | Release notes say phones download again | 2 |
| `[Unreleased]` empty at release | `stamp` refuses unless told it is a fixes-only release | 2 |
| Lines longer than a store allows | `check` fails with the length and the limit | 2 |
| A line without audience or platform tags, or in an unknown group | `check` fails and names the line | 2 |
| Someone edits a released section by hand | Allowed for typos; `check` still requires the heading, date and data shape line | 2 |
| An app built without running `build` first | Its build fails: the generated file is missing | 2 |
| A release rule broken (a date in the future, a missing link, a line too long for a store) when an app builds | `build` still writes the file; `check` in CI reports it, so a slip in the notes never stops a deploy | 2 |
| The newest release before its tag exists (the stamped file is merged, then tagged) | `check --tags` allows the newest section without a tag; every older one needs its tag | 2 |
| The docs image builds with Node and has no Bun | The script is plain TypeScript with Node's built-in modules (Node 22.18 or later); the docs Dockerfile copies `CHANGELOG.md` and the script into the pruned tree | 2 |
| A push to `main` that changes only `CHANGELOG.md` | The Deploy workflow rebuilds the docs; the web image takes the new notes at its next deploy (Phase 3 decides whether such a push redeploys the web app) | 2, 3 |
| What's new on a fresh install | Not shown; available in Profile | 3 |
| Demo server | Same rules; the demo's phone entry already states its shape | 1 |
| `stable` missing in the repository an install deploys (a fork, a fresh copy) | Installer follows `main` and prints one line saying so; a branch chosen by name is never replaced (D11) | 0B |
| `stable` holds a commit that is not on `main` | The release step's fast-forward is refused; it stops for a person and never resets the branch (D11) | 4 |
| Re-running the installer on a test server after the default becomes `stable` | Moves it to `stable` unless `--branch main` is passed; the docs say so | 0B |
| An image built without `FIRSTLINE_VERSION` | The version stamped in `apps/web/package.json`, else `0.0.0-<commit>` (D12) | 0 |
| `FIRSTLINE_VERSION` typed into Coolify by hand | At run time the server ignores it: it reads only the image's `FIRSTLINE_BUILD_VERSION` (D12). Whether Coolify also hands it to the build was not checked, so the docs say not to set it on a Coolify resource | 0 |
| A shallow clone builds an image (CI's default checkout) | `git describe` finds no tag: `0.0.0-<commit>`. Builds that want the version fetch tags (`fetch-depth: 0`) | 0 |

## Phases

Order: server and docs first, the phone release once the window code is ready, automation last.

### Phase 0: version numbers (no behaviour change)

Built on `feat/versions-p0` (27 Dec 2026), on `main` since pull request 93.

- [x] `FIRSTLINE_VERSION` from the nearest tag at build; shown in Server Setup and in
      `/api/org/profile` (D12). `scripts/release/version.sh` writes it, `apps/web/Dockerfile`
      keeps it as `FIRSTLINE_BUILD_VERSION`, `apps/web/lib/server-config/serverVersion.ts` reads
      it (then `apps/web/package.json`, then `0.0.0-<commit>`); the diagnostic report lists it.
      The first tag is not made in this phase: see "Turning on releases" below.
- [x] Phone Profile shows version and build (`AppVersionFooter`, "Firstline 1.0.141 (142)"; the
      same format replaces "v1.0.141 (142)" on Settings, sign-in, server choice and the too-old
      screen); the bump script raises only the build number (`bump` / `bump build`; `patch`,
      `minor`, `major` for a release), and the Fastfile lanes use it.
- [x] `compat.json` with one row and its test (`packages/shared/src/version/compat.test.ts`;
      helpers in `@firstline/shared/version`).
- **Done when:** a locally built image reports its tag; the phone shows "1.x.y (build)"; the test
  fails when the constants and the table disagree.
- **Checked:** an image built with a stand-in `FIRSTLINE_VERSION` reported it in
  `/api/org/profile`, Server Setup and the report; one built without reported `0.0.0-<commit>`;
  one built from a tree whose `apps/web/package.json` said `1.4.0` reported `1.4.0`. A run-time
  `FIRSTLINE_VERSION` changed nothing. `compat.test.ts` failed when `DATA_SHAPE` was raised, an
  oldest shape was set to 0 and a key was misspelled. The phone line was checked by jest only
  (no device or simulator build in this phase).

### Turning on releases (by hand, after Kyle picks the first version number)

The lead does this once, after Phase 0 is on `main`; no phase branch creates tags or `stable`.

1. A pull request to `main` that sets `apps/web/package.json`'s `version` to the chosen number
   (D12) and fills `firstServerVersion` in the top row of `compat.json`. Merge it.
2. Tag that merge commit: `git tag -a v<version> -m "Firstline <version>" <commit>` and
   `git push origin v<version>`.
3. Create `stable` at the tag: `git push origin v<version>^{commit}:refs/heads/stable`.
4. Check: `scripts/release/version.sh` on a fresh clone of `main` prints `<version>`; a test
   server redeployed from `main` shows `<version>` in Server Setup and `/api/org/profile`.
5. Phase 0B.

The phone's marketing version moves at its own first release, not in these steps
(`pnpm version:ios:bump:minor` turns `1.0.141` into `1.1.0`), and that release fills
`firstPhoneVersion`.

### Phase 0B: installs follow `stable` (after the first tag)

- [ ] `scripts/install/install.sh`: default branch `stable`; when no branch was chosen and the
      repository has no `stable`, follow `main` and print the line from D11; a chosen branch that
      does not exist stops the installer before Coolify is touched. Tests in
      `scripts/install/test/`.
- [ ] Kyle's test servers: re-runs of the installer there pass `--branch main` from now on (a
      re-run without it moves them to `stable`).
- [ ] Docs: `self-hosting/quick-install` (`--branch`, the default, the fallback line),
      `self-hosting/running-your-server` (Updating: Redeploy brings the newest release),
      `self-hosting/updating` (forks: sync `stable`, or keep following `main` on purpose).
- **Done when:** the installer's test run shows `stable` chosen on a repository that has it, the
  fallback line on one that does not, and a stop for a missing chosen branch.

### Phase 1: the compatibility window

- [ ] `OLDEST_PHONE_SHAPE` and `OLDEST_SERVER_SHAPE` (both 1 for now) in the shared package; the
      server's checks (`lib/sessionToken.ts`, `lib/dataShape.ts`) and the phone's
      (`utils/dataShape.ts`) use the window; profile fields; "too old" and "server not updated"
      screens name versions; the update banner; F10.
- [ ] Docs: new `self-hosting/versions` page with the table; `self-hosting/updating`,
      `self-hosting/mobile-app`.
- **Done when:** with stand-in numbers (the existing test-only override), a phone at shape N works
  with servers at N and N+1 and is refused by N+2; the same from the phone's side; released builds'
  behaviour is unchanged while every number is 1.

### Phase 2: CHANGELOG.md and the script

Built on `feat/versions-p2` (28 Dec 2026), not merged.

- [x] `CHANGELOG.md` with an `[Unreleased]` section; `scripts/release/changelog.ts` (`check`,
      `build`, `render`, `stamp`) with tests; `check` in CI; `build` run by the web, phone and docs
      builds; the generated file in `.gitignore`; the "one line per change" rule in `CLAUDE.md`'s
      neighbour docs (proposed edit to `CLAUDE.md` written to a file for Kyle, not applied); the
      migrations rule (D4) on `developers/database-and-migrations`.
      `check` runs in the Checks workflow with `--tags` (each release tag has a section, each
      section but the newest has its tag), then `bun test scripts/release`. `build` refuses only
      a file it can't read (unknown group, missing tags, a broken heading); the release rules
      (order, dates, links, data shapes, store limits) are `check`'s, so a slip there never stops
      an app build. Where `build` runs: `apps/web/package.json`'s build scripts and the web image
      (`apps/web/Dockerfile`, with `CHANGELOG.md` and the script let through `.dockerignore`), the
      docs' `build` and `dev` scripts and the docs image's pruned tree (Node, no Bun: the script
      is plain TypeScript with Node's built-in modules), and every Fastfile lane that archives
      (`build_whats_new!`, Bun set up in `deploy-ios.yml`). The docs page stops the docs build
      when the file is missing; the web app and the phone read it only from Phase 3, so until
      then their builds make it and nothing in them fails without it. `stamp` also sets
      `apps/web/package.json`'s version and fills the empty versions of `compat.json`'s top row
      (Release steps, 3). Agents read the rule in the root
      `CLAUDE.md` ("Changelog", applied with Kyle's OK on 2 Jan 2027); people read the rule on
      `developers/contributing` ("The changelog").
- [x] Docs: What's new page read from the generated file (`about/whats-new`, `<WhatsNew />` in
      `apps/docs/components/whats-new.tsx`); the Deploy workflow rebuilds the docs when
      `CHANGELOG.md` or the script changes.
- **Done when:** `check` fails on each broken case in the edge table and passes on the real file;
  `build` output matches a hand-checked sample; the docs build shows the page.

### Phase 3: What's new in the apps

Planned in detail in [whats-new-in-the-apps.md](whats-new-in-the-apps.md) (phases 3A to 3E,
ported from Die Kartei's What's New); that file's Tracking is the status.

- [ ] Phone sheet and Profile entry (app release); web user menu entry with the unread dot; Server
      Setup "what newer releases bring".
- **Done when:** after installing a newer build on a simulator the sheet shows once; a web user
  sees the dot after the server updates and not after reading; Server Setup on an older test
  server lists the newer releases.

### Phase 4: release automation

- [ ] `stamp`, tag, `stable` moved by fast-forward only (D11) and GitHub release in one command;
      TestFlight notes in the iOS workflow
      (`.github/workflows/deploy-ios.yml`, `Fastfile`); App Store What's New with `asc` at
      submission; Play notes once Android is published.
- [ ] Docs: `publishing/` pages get the release steps.
- **Done when:** a dry run produces the tag text, the TestFlight text and the App Store text from
  one stamped entry, all within their limits.

## Coordinating with

- **Specialties plan** (`docs/features/specialties-and-demo-entry/README.md`, D27 and phase G2): it
  made the data shape number. This plan widens it into a window; it does not change what a shape
  means.
- **Sessions plan**: Phase 3 there tells phone builds apart by what they state at sign-in; it stores
  the app version per session.
- **Encryption plan**: its Phase 2 adds a setting servers need; it goes in the upgrade notes.
- **Languages work** (`docs/features/languages/` on the languages branches): changelog lines are
  user-facing text; leave room for translations in the generated file's shape (the Markdown stays
  English) and do not hard-code English in the sheet.
- The sidebar (`apps/docs/content/docs/meta.json`) and "What leaves your server" are single-writer
  pages for the lead.

## Decisions

Kyle answered Q16 to Q19 on the "security-plans" board on 24 Dec 2026 (P16 to P20 in earlier
drafts). Q20's answer was cut off; the default was used until Q23 (27 Dec 2026) settled it.

| # | Question | Decided (Kyle) |
| --- | --- | --- |
| Q16 | How wide is the compatibility window? | One release: current and previous shape; a release may declare a clean break (D3). 24 Dec |
| Q17 | One version number for server and phone, or one each? | One each (SemVer), tied by the table (D2, D5). 24 Dec |
| Q18 | Where What's new shows | All four: phone sheet, web menu, Server Setup, docs page (D9). 24 Dec |
| Q19 | Changelog file format | Changed from the plan's default: `CHANGELOG.md`, converted at build (D7, D8). 24 Dec |
| Q20 | Do installs keep following `main`? | Answer cut off; default used. His Q22 answer asked how Coolify and others do it, which led to [release-channels-research.md](release-channels-research.md) and Q23. 24 Dec |
| Q23 | What should installs follow once there are releases? | "A stable branch that moves only to release tags; test servers follow main" (D11). Phase 0 writes the steps only; the lead makes the first tag and `stable` after Kyle sees the version number. 27 Dec |
| Q32 | What should the first release be called? | "Now that there's going to be a new phone app we can make it 1.0 on both once I release it": `v1.0.0` and phone 1.0.0, tagged at that release |

## Rules for agents working on this

- One phase per branch off `origin/main`. Phase 1 changes who may sign in: Kyle approves before
  `main`.
- Never type a version or a date into `CHANGELOG.md`; write under `[Unreleased]` and let `stamp`
  do it.
- A data shape change needs its compat row, the oldest constants, upgrade notes and D4 migrations in
  the same pull request.
- Do not edit `CLAUDE.md` or `AGENTS.md`; write proposed edits to
  `docs/features/versions-and-whats-new/claude-md-changes.md` for Kyle.
- Docs pages travel with the phase. Add new edge cases to the table in the same pull request.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Version numbers | On `main` (pull request 93) |
| Turning on releases (first tag, `stable`) | `v1.0.0` (Q32), when Kyle releases the new phone app |
| 0B Installs follow `stable` | Not started; after the first tag |
| 1 Compatibility window | Not started |
| 2 Changelog file and script | On `main` (pull request 97) |
| 3 What's new in the apps | Planned in [whats-new-in-the-apps.md](whats-new-in-the-apps.md); not started |
| 4 Release automation | Not started |

Next task: merge Phase 2 (`feat/versions-p2`; no behaviour change for running servers or
phones). The first tag (`v1.0.0`, Q32) waits for the new phone app's release: then
`changelog.ts stamp 1.0.0 --phone 1.0.0`, the steps in "Turning on releases", and Phase 0B.
Phase 1 and Phase 3 can start beside it.

First numbers (Q32, decided 28 Dec 2026): **1.0.0 for both the server (`v1.0.0`) and the
phone**, tagged when Kyle releases the new phone app. Until then nothing is tagged, servers show
`0.0.0-<commit>` and `stable` does not exist. The two numbers are still tied by `compat.json`,
not by being equal (Q17); starting both at 1.0.0 is a choice for the first release only.

## Sources

- Semantic Versioning 2.0.0: https://semver.org/spec/v2.0.0.html
- Keep a Changelog 1.1.0 (an `Unreleased` section; Added, Changed, Deprecated, Removed, Fixed,
  Security): https://keepachangelog.com/en/1.1.0/
- Apple, App Store Connect API `AppStoreVersionLocalization` attributes (`whatsNew`):
  https://developer.apple.com/documentation/appstoreconnectapi/appstoreversionlocalization/attributes-data.dictionary
  (the 4000-character limit is the one Die Kartei's `scripts/whats_new.py` enforces)
- Android, "Version your app" (`versionCode`, `versionName`):
  https://developer.android.com/studio/publish/versioning
- Google Play Console help, prepare and roll out a release (release notes per language):
  https://support.google.com/googleplay/android-developer/answer/9859348
- RFC 9110, HTTP Semantics, §15.5.22 (426 Upgrade Required): https://www.rfc-editor.org/rfc/rfc9110
- Die Kartei (local, read-only): `scripts/whats_new.py`, `scripts/deploy.py`,
  `german-ai-flashcards/Services/WhatsNewService.swift`, `german-ai-flashcards/Resources/whats_new.json`
- PocketDev (local, read-only): `agent-compat.json`, `docs/agent/update-system.md`,
  `apps/mobile/src/components/settings-screen/AppCard.tsx`
