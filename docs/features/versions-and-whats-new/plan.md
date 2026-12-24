# Versions, phone and server compatibility, and What's new: plan

Status: plan only, nothing built. Branch: `docs/security-plans`. Kyle answered its questions on
24 Dec 2026 (Decisions, below); his answer on Q19 changed the changelog to `CHANGELOG.md` (D7, D8).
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
  commit.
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
- **D11. Servers keep following `main` (default used for Q20; Kyle may still change it).** His
  answer was cut off ("I'm not sure … I'm ok with"), so the recommended choice stands until he
  says otherwise. On Q22 he asked how other projects do it; the
  [release channels research](release-channels-research.md) recommends a `stable` branch that
  moves only to release tags (Q23, open). Releases are tags on `main`; installs keep
  redeploying the branch. The window (D3) is what makes this safe when a server updates before the
  matching phone release passes store review.

## Data model

No database tables. Two repository files, one generated file and one setting each side:

- `packages/shared/src/version/compat.json`: rows `{ dataShape, oldestPhoneShape, oldestServerShape,
  firstServerVersion, firstPhoneVersion, date, note }`, newest first. First row: shape 1, both oldest
  1, server version of the first tag, phone version of the first release that carries the window.
- `CHANGELOG.md` (D7), edited by hand under `[Unreleased]` only.
- `packages/shared/src/whatsNew/whats-new.generated.json`, written by `changelog.ts build`, not
  committed: `{ releases: [{ version, date, phoneVersion, dataShape, unreleased, lines: [{ group,
  audience, platforms, text }], upgradeNotes: [string] }] }`.
- Server: `FIRSTLINE_VERSION` baked at build. Phone: version and build from the bundle.
- Per person: the last What's new version read on the web, in `user_settings` (a synced table: the
  column is added only if the phone does not need it, otherwise kept on the device; Phase 3 decides
  and records which).

## Release steps (the checklist Phase 4 automates)

1. Every merged change people notice has its line under `[Unreleased]` in `CHANGELOG.md` (CI
   `check`).
2. If the data shape moves: compat row added, oldest constants set, migrations follow D4, upgrade
   notes written. The phone release goes to TestFlight first.
3. `stamp <version> [--phone <version>]`: `[Unreleased]` becomes the version with today's date;
   commit; tag `v<version>` on `main`; GitHub release text from `render --for github`.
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
| What's new on a fresh install | Not shown; available in Profile | 3 |
| Demo server | Same rules; the demo's phone entry already states its shape | 1 |

## Phases

Order: server and docs first, the phone release once the window code is ready, automation last.

### Phase 0: version numbers (no behaviour change)

- [ ] `FIRSTLINE_VERSION` from the nearest tag at build; shown in Server Setup and in
      `/api/org/profile`; first tag on `main`.
- [ ] Phone Profile shows version and build; the bump script raises only the build number.
- [ ] `compat.json` with one row and its test.
- **Done when:** a locally built image reports its tag; the phone shows "1.x.y (build)"; the test
  fails when the constants and the table disagree.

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

- [ ] `CHANGELOG.md` with an `[Unreleased]` section; `scripts/release/changelog.ts` (`check`,
      `build`, `render`, `stamp`) with tests; `check` in CI; `build` run by the web, phone and docs
      builds; the generated file in `.gitignore`; the "one line per change" rule in `CLAUDE.md`'s
      neighbour docs (proposed edit to `CLAUDE.md` written to a file for Kyle, not applied); the
      migrations rule (D4) on `developers/database-and-migrations`.
- [ ] Docs: What's new page read from the generated file.
- **Done when:** `check` fails on each broken case in the edge table and passes on the real file;
  `build` output matches a hand-checked sample; the docs build shows the page.

### Phase 3: What's new in the apps

- [ ] Phone sheet and Profile entry (app release); web user menu entry with the unread dot; Server
      Setup "what newer releases bring".
- **Done when:** after installing a newer build on a simulator the sheet shows once; a web user
  sees the dot after the server updates and not after reading; Server Setup on an older test
  server lists the newer releases.

### Phase 4: release automation

- [ ] `stamp`, tag and GitHub release in one command; TestFlight notes in the iOS workflow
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
drafts). Q20's answer was cut off; the default is used.

| # | Question | Decided (Kyle, 24 Dec) |
| --- | --- | --- |
| Q16 | How wide is the compatibility window? | One release: current and previous shape; a release may declare a clean break (D3) |
| Q17 | One version number for server and phone, or one each? | One each (SemVer), tied by the table (D2, D5) |
| Q18 | Where What's new shows | All four: phone sheet, web menu, Server Setup, docs page (D9) |
| Q19 | Changelog file format | Changed from the plan's default: `CHANGELOG.md`, converted at build (D7, D8) |
| Q20 | Do installs keep following `main`? | Default used; research for Kyle: [release-channels-research.md](release-channels-research.md) (his Q22 answer asked how Coolify and others do it). It recommends a `stable` branch that moves only to release tags and proposes Q23. Until he answers, releases are tags on `main` (D11) |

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
| 0 Version numbers | Not started |
| 1 Compatibility window | Not started |
| 2 Changelog file and script | Not started |
| 3 What's new in the apps | Not started |
| 4 Release automation | Not started |

Next task: Phase 0.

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
