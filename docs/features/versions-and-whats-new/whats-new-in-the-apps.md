# What's new in the phone app, the web app and the docs: plan (Phase 3 of the versions plan)

Status: plan only, on branch `docs/whats-new-apps-plan`. Nothing built. Kyle answered all ten
questions on 29 Dec 2026, every one with the recommended choice (Decisions from Kyle below). Code facts read on
`origin/main` at `e1d39d10` (29 Dec 2026); Die Kartei read on its `origin/main` the same day,
read-only. Questions board: https://questions.testing.firstline.care/b/whats-new-apps (ids Q1 to Q10 below).

This plan carries **Phase 3** of [plan.md](plan.md) ("What's new in the apps"). It does not change
the parent plan's decisions (D7 `CHANGELOG.md`, D8 the script, D9 where What's new shows); it
says how to build them, and ports what works in Die Kartei.

## Goal

Kyle, 29 Dec 2026: take Die Kartei's What's New sheet and its logic over to Firstline, and since
Firstline has a web app, keep a changelog: in the docs, in the phone app and somewhere in the web
app.

## Why this is needed

- `CHANGELOG.md` and `scripts/release/changelog.ts` are on `main` (Phase 2, PR 97). `build` writes
  `packages/shared/src/whatsNew/whats-new.generated.json` (not committed). The web build, the docs
  build and every Fastfile lane that archives already run `build` first.
- Only the docs read it so far: `about/whats-new` (`apps/docs/components/whats-new.tsx`). Nothing in
  `apps/web` or `apps/mobile` imports the generated file yet (`packages/shared/src/whatsNew/` holds
  no code).
- The roadmap still lists "read What's new" as Planned (`apps/docs/content/docs/about/roadmap.mdx`).

## What Die Kartei does, and what carries over

| Die Kartei (`origin/main`) | Where | Firstline |
| --- | --- | --- |
| A sheet once at launch after an update; Settings → About → What's New any time | `Services/WhatsNewService.swift`, `Features/Settings/WhatsNewView.swift` | Same: phone sheet once per new phone version, Profile → What's new (W4, W5) |
| Fresh install: version stamped silently, no sheet. No stored key on an existing install = an update, so it shows | `WhatsNew.launchPrompt(isFreshInstall:)` | Same rule, as a pure function with tests (W4) |
| A build with no notes for its own version stays quiet and never nags later | same | Same, per person: no phone lines for your role = no sheet (W4) |
| Current version expanded, older versions folded into accordions; date under each | `WhatsNewView` | Same layout, on phone and web (W5) |
| An icon per bullet (SF Symbol; a typo falls back to `sparkles`) | `resolvedSymbol` | An icon per group (Added, Changed, Fixed…), no format change (W5, Q5) |
| Debug builds show `unreleased` as "In progress"; Release builds drop it | `WhatsNew.releases` | TestFlight and dev builds show `[Unreleased]` as "In testing"; App Store builds never (W3, Q3) |
| `-whatsNew.debugForce 1` raises the sheet on a simulator | launch argument | A DEBUG row in Settings and a dev-only MMKV key (W4) |
| One file, `unreleased` on top, nobody types versions or dates; `check`, `render`, `stamp` | `scripts/whats_new.py` | Already built as `CHANGELOG.md` + `changelog.ts` (parent plan D7, D8) |
| Rule: one bullet per feature, a follow-up folds into the existing bullet | `CLAUDE.md` "What's New maintenance" | Not in Firstline's rule yet; Kyle said yes, proposed for `CLAUDE.md` (W10, Q8) |
| Pain in its git log: four commits trimming bullets to fit the 4000-character store cap | `git log -- whats_new.json` | Firstline's store text takes only phone lines and `check` enforces the limit in CI, so the cap bites later; W10 keeps it that way |
| Android keeps its own notes file (`whats_new_android.json`) | `DieKarteiAndroid/` | Not copied: one file, the `phone` tag covers both; Android isn't published yet |

Not copied: Die Kartei's German · English titles (Firstline lines are one plain sentence) and its
single-version keying for TestFlight (Firstline has testers on unreleased builds; Q3).

## Outcome we want

- Phone: a What's new sheet once after an update, and Profile → What's new any time.
- Web: a What's new page for each person, reached from the side menu, with a dot until read.
- Admins: Server Setup shows what the running release means for IT, and later what newer releases
  bring.
- Docs: the existing page stays the full changelog; the apps link into it.
- Each person sees only lines meant for them.

## Non-goals

- Changing `CHANGELOG.md`'s format (Q5: no titles).
- Translating changelog lines (the languages work decides; screen chrome goes through its helper).
- A pop-up on the web (Q1): clinicians mid-shift get a dot, not a dialog.
- A "Tell my staff" announcement button (Q10: not now).
- Push notices about releases.
- Release automation (parent plan Phase 4).

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The generated file isn't committed, and CI's mobile jest job and `bun test` jobs don't run `build` | `.gitignore`, `.github/workflows/tests.yml` | Shared code takes the data as an argument; tests use a committed fixture; only each app's thin loader imports the real file (W1) |
| F2 | The phone's dev start doesn't run `build` (only Fastfile lanes do) | `apps/mobile/scripts/start.sh`, `run-android.sh` | Importing the file would break `pnpm start` on a fresh clone. 3A adds `build` to both scripts |
| F3 | Lines carry `group`, `audience` (`staff`, `admins`, `it`), `platforms` (`web`, `phone`, `server`) and `text`; releases carry `version`, `date`, `phoneVersion`, `unreleased`, `upgradeNotes` | `toWhatsNew` in `scripts/release/changelog.ts` | Enough to filter by role and platform with no format change |
| F4 | The phone's marketing version is `1.0.141` today and the first release will be phone `1.0.0` (Q32 of the parent plan) | `apps/mobile/ios-version.json`, parent plan "First numbers" | The seen check can't compare versions, or the first release never shows: it compares lines (W11) |
| F5 | `react-native-device-info` is installed and tells TestFlight from App Store installs (sandbox receipt) and gives the first install time | `apps/mobile/src/hooks/useAppVersion.ts`, `EnvironmentUtil.m` in the package | No native module needed for W3 or the fresh-install check |
| F6 | MMKV is the phone's key-value store; "remove this phone's data" rewrites it but keeps entries that were not removed | `apps/mobile/src/utils/mmkv.ts`, `services/localLeftovers.ts` | The seen key survives sign-out unless it is put on a removal list; keep it off (it holds no patient data) |
| F7 | `user_settings` syncs to phones by an explicit column list | `apps/powersync-server/config/sync-rules.yaml` | A new web-only column stays on the server as long as it isn't added there; no sync rule change, no phone download |
| F8 | App start runs through several full-screen gates (server choice, sign-in, waiting room, Update required, too old) | `apps/mobile/App.tsx` | The sheet shows only on the main screens, after every gate (W4) |
| F9 | The web's side menu is one list in `userDrawer.tsx` | `apps/web/components/ui/userDrawer.tsx` | One new row with a dot (W6) |
| F10 | The docs page already gives each release an anchor (`v1.2.0`, `not-released-yet`); docs-link files with tests exist for other features | `apps/docs/components/whats-new.tsx`, `packages/shared/src/patient-portal/docsLinks.ts` | Apps link to the release's anchor through one links file (W8) |
| F11 | Server Setup's version card shows the version and commits behind; nothing shows IT lines or upgrade notes in the app | `VersionCard.tsx`, `apps/web/lib/server-config/version.ts` | W7; the "newer releases" half needs tags (parent D10), so it waits for `v1.0.0` |
| F12 | Lines already mark beta work in the text ("(beta)") | `CHANGELOG.md` | The apps show it as a small Beta tag instead of plain text (W5) |

## Architecture decisions

- **W1. One reader in the shared package, the data passed in.** `packages/shared/src/whatsNew/`
  (`types.ts`, `select.ts`, `index.ts`, export `./whatsNew` in `packages/shared/package.json`)
  holds pure functions only: filter lines, pick the current release, decide the launch sheet,
  keep the seen set (W11). Each app has a two-line loader that imports the generated file
  (`apps/mobile/src/whatsNew/data.ts`, `apps/web/lib/whatsNew/data.ts`). Tests use
  `packages/shared/src/whatsNew/fixture.json` (committed). The types repeat `toWhatsNew`'s shape;
  a test builds a sample with `changelog.ts` and checks it against them, so the two can't drift.
  Rejected: importing the generated file inside the shared package (breaks every test job, F1).
- **W2. Who sees which lines.** Staff: `staff` lines. Admins: `staff` and `admins` lines. `it`
  lines and upgrade notes: Server Setup and the docs only. The phone shows `phone` lines; the web
  page shows `web` and `phone` lines with a small "phone" / "web" tag, so a clinician reading on
  the web also learns what changed on the phone.
- **W3. Which release is current.** Phone: the release whose `phoneVersion` equals the app's
  marketing version. App Store builds never show `[Unreleased]`; TestFlight and dev builds show it
  on top as "In testing" (F5). Web: the release whose version equals the server's version
  (`serverVersion.ts`); a server running commits after its release (test servers on `main`) also
  shows `[Unreleased]` as "Not released yet", like the docs page. Neither app shows an empty
  section.
- **W4. The phone sheet, ported from Die Kartei's `launchPrompt`.** A pure function
  `launchPrompt({ stored, current, isFreshInstall, isDemo, forced })`:
  - shows once per new phone version, only on the main screens after every gate (F8), and not
    while a call or a sheet is open (it waits for the next time Home is shown);
  - shows when the current release has a `phone` line for this person that isn't in the seen
    set (W11). That needs no version order, so the first release taking the phone from 1.0.141
    to 1.0.0 still shows (F4). Every path that returns nothing marks the lines seen, so it asks
    once;
  - fresh install (no stored key and no server chosen yet): stamp, no sheet;
  - no `phone` lines for this person's role in the current release: stamp, no sheet;
  - demo servers: never (every visitor is new);
  - TestFlight and dev builds (Q3): `[Unreleased]` is the current release, shown as "In
    testing"; a new build with new lines shows the sheet once, for the new lines;
  - dev: a "Show What's new" row under Profile → Settings → DEBUG clears the key and raises it.
- **W5. One look on phone and web, from Die Kartei's `WhatsNewView`.** The current release open,
  lines grouped (Added, Changed, Fixed, …) each with the group's icon (`lucide-react-native` /
  `lucide-react`: sparkles, refresh, wrench, shield, minus; no titles, Q5), a "New" tag on lines
  not in the seen set (W11, Q4; web page and Profile list, not the launch sheet, where every
  line is new), "(beta)" shown as a Beta tag, the
  release date under it; earlier releases folded below, newest first; at the bottom "The full
  changelog" linking to the docs page, and on the phone "Changes on the web" linking to the
  server's `/whats-new` (Q6: the phone lists phone lines only). The phone sheet uses the app's
  bottom sheet pattern (`BottomSheetManagerContext`) with a Done button; Profile pushes the same list.
- **W6. Web: a page and a dot.** `/whats-new` (any signed-in person), a "What's new" row in the
  side menu with a dot while a line this person can see isn't in their seen set (W11). Read =
  the person opened the page; the lines they saw keep their "New" tag until the next visit.
  Stored per person in a new web-only `user_settings.whats_new_seen` column (the W11 set),
  written through the existing settings route
  (`PATCH /api/user-settings/[id]`); not added to the sync rules (F7). No pop-up (Q1).
- **W7. Server Setup.** Now: a "This release" card under the version card: the running release's
  `it` and `admins` lines and its upgrade notes, from the server's own build. After `v1.0.0`:
  "Newer releases" with their notes, from the daily check (parent D10). Admin only, as Server
  Setup is today.
- **W8. Links into the docs from one file.** `packages/shared/src/whatsNew/docsLinks.ts` builds
  `https://docs.firstline.care/about/whats-new/#v<version>`; a docs test fails when the page or
  the anchor scheme changes (same pattern as `patient-portal/docsLinks.ts`).
- **W9. Words.** Screen text through the languages helper once it is on `main` (until then plain
  English strings in one file per app); changelog lines stay English, read left to right inside a
  right-to-left screen.
- **W10. The writing rule from Die Kartei.** Add to the changelog rule: one line per feature, not
  per change; a follow-up or fix to something still under `[Unreleased]` edits that line instead
  of adding one. The rule is in the root `CLAUDE.md`
  ("Changelog", applied with Kyle's OK on 2 Jan 2027), people's version in
  `developers/contributing` ("The changelog"). Kyle said yes (Q8).
- **W11. Seen lines, not seen versions (from Q4).** Each line's key is a short hash of its text
  (FNV-1a, 8 hex characters, plain JavaScript in the shared package). Text only, not the
  version, so the release step renaming `[Unreleased]` to `1.0.0` doesn't make tested lines new
  again. The seen set holds the keys of lines in the releases the app shows open (the current
  one and `[Unreleased]`) and drops keys that leave them, so it stays the size of one release.
  The dot (web), the launch sheet (phone) and the "New" tags all read it. Rejected: one
  fingerprint per release (can't say which lines are new, and a TestFlight tester would see
  every line again at the release).

## Data model

- One column: `user_settings.whats_new_seen text` null (web only): a JSON array of line keys
  (W11), a few hundred characters. Additive migration, so the deploy check applies it.
- Side lists for the new column: sync rules: **not added** (F7); demo: `user_settings` is already
  in the reset plan and has `demoSpace`, so each visitor's dot is their own; backups and export:
  the table is already covered; account deletion: cascades with the row.
- Phone: MMKV `whatsNew.seenLines`, the same JSON array (W11; a device fact, not personal; F6).
  Dev only: `whatsNew.debugForce`.

## Flows

```
Phone start → gates pass → main screens shown
  → launchPrompt(seen set, current release, fresh?, demo?, forced?)
      nil     → mark seen, done
      release → mark seen, then open the sheet (Done closes it)
Profile → What's new → same list, any time (current open, earlier folded)

Web side menu → "What's new" (dot when one of my lines isn't in my seen set)
  → /whats-new (unseen lines tagged New) → PATCH user-settings { whatsNewSeen } → dot gone
Admin → Server Setup → Version card → "This release" (IT lines, upgrade notes)
                                    → "Newer releases" (after v1.0.0)
```

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| First release takes the phone from 1.0.141 to 1.0.0 | Seen lines, no version order (W11, F4) | 3C |
| A TestFlight tester read the lines as "In testing", then the release stamps them `1.0.0` | Same text, same keys: nothing new, no sheet (W11) | 3A, 3C |
| The same sentence in two releases | Same key: the second shows as seen. Rare and harmless; accepted | 3A |
| Staff phone updated from a build without this feature | No stored key but a server is set: counts as an update, the sheet shows (Die Kartei's rule) | 3C |
| Fresh install | Stamped, no sheet; Profile has it | 3C |
| Sign-out with "remove this phone's data" | Seen set kept (F6); the next person on the phone sees no repeat | 3C |
| The app is opened from a push straight into a chart | Sheet waits until Home is next shown | 3C |
| Update required / too old / waiting room screens | No sheet on any gate (F8) | 3C |
| A release with only web or server lines | Phone: stamped silently. Web: dot as usual | 3B, 3C |
| A typo fixed in an already-read line | New key: the line shows "New" once and the dot comes back. Accepted | 3B, 3C |
| Test server on `main` gets new `[Unreleased]` lines every day | The dot comes back each time there is a new line for you: that is the point on a test server | 3B |
| Demo visitor | Phone: no sheet. Web: the visitor's own row, reset with the space; reading the page must not count as a change that forces a reset (check `POSTS_THAT_ONLY_READ` in `apps/web/lib/demo/policy.ts`) | 3B, 3C |
| Generated file missing | App builds already fail (Phase 2); tests use the fixture (F1); dev start runs `build` (F2) | 3A |
| A line in an unknown group in an old app build | The reader shows unknown groups under "Other", never crashes | 3A |
| Arabic screens (right to left) | Lines stay English, laid out left to right in their row (W9) | 3B, 3C |
| Old phone builds | Untouched: they never read the file | none |
| Fresh install closed before signing in (a server is chosen by then) | The stamp is written at the first start, before any server can be chosen, and holds every phone line an admin could read: the first sign-in later shows nothing | 3C |
| After a first sign-in, Data Preferences opens by itself | The sheet waits until it is done (on a demo there is none, and no sheet either) | 3C |
| A staff call or a video call is up when Home shows | The sheet waits and opens after the call, while Home is still in front | 3C |
| Any other bottom sheet is open over Home | The sheet waits for it to close | 3C |
| The DEBUG row, pressed in Settings (a sheet) | Settings closes first; the sheet opens once it has left (no sheet over a sheet) | 3C |
| A staff person signs out and an admin signs in on the same phone | The seen set follows the last reader: the admin's own lines show once | 3C |
| Android release builds | Never "In testing": Play gives no testing-track signal, only dev builds count as test builds | 3C |
| Profile's "New" tags after the sheet showed | Tags compare with the seen set the run started with, so they stay until the app is started again | 3C |

## Phases

Order: the shared reader, then web and phone side by side (they share no file), then Server
Setup, then the optional extras. Each phase adds its own line to `CHANGELOG.md` under
`[Unreleased]` and changes only its own Tracking row.

### 3A: the shared reader (no visible change)

- [x] `packages/shared/src/whatsNew/` (`types.ts`, `select.ts`, `docsLinks.ts`, `index.ts`,
      `fixture.json`) and the `./whatsNew` export; `bun test` for every rule in W2 to W4 and the
      edge table (unknown group, empty sections, no version order).
- [x] A test that runs `toWhatsNew` from `scripts/release/changelog.ts` on a sample and checks it
      against `types.ts`.
- [x] Loaders `apps/mobile/src/whatsNew/data.ts` and `apps/web/lib/whatsNew/data.ts`; jest maps
      the generated file to the fixture.
- [x] `lineKey` and the seen-set helpers (W11), with tests for the edge rows marked 3A.
- [x] `apps/mobile/scripts/start.sh`, `run-android.sh` and `pnpm ios` run `changelog.ts build` first
      (F2), through `apps/mobile/scripts/build-whats-new.sh`.
- [x] Docs: `developers/contributing` ("The changelog") gets the one-line-per-feature rule (W10,
      Q8).
- **Done when:** shared, web and mobile test jobs pass on a clean clone without the generated
  file; `pnpm start` works on a clean clone.
- **Built (29 Dec 2026):** shared 43 tests (the `whatsNew` folder), web `bun test` 5141 pass,
  mobile jest 2846 pass, web and phone type checks clean, all without the generated file. The
  import is declared as `unknown` in `apps/web/types/whats-new-generated.d.ts` and
  `apps/mobile/src/types/whats-new-generated.d.ts`, so type checks never need the file; the
  loaders check it with `parseWhatsNew`. `build-whats-new.sh` ran (Bun, and the Node command on
  its own); `pnpm start` itself and a Metro bundle were not run (nothing imports the phone loader
  until 3C).

### 3B: the web page and the dot

- [ ] Migration for `user_settings.whats_new_seen`; the settings route accepts it.
- [ ] `/whats-new` page (W5 look, W2 filter, W3 current, "New" tags), "What's new" row with a
      dot in `userDrawer.tsx`.
- [ ] Demo: reading the page doesn't force a reset; a test.
- [ ] Docs: `about/whats-new` says where it shows in the apps; `clinicians/getting-started`
      ("Your profile" neighbourhood) one line on the menu row; one screenshot.
- **Done when:** on a seeded local server, a staff account sees the dot, opens the page with its
  lines tagged New, and after a reload the dot and the tags are gone; an admin sees admin lines a staff account doesn't; the demo test passes.

### 3C: the phone sheet and Profile (needs a phone release)

- [x] What's new list and sheet; Profile → What's new row (next to `AppVersionFooter`) with
      "New" tags; `launchPrompt` wired after the gates; TestFlight "In testing"; the "Changes on
      the web" link (Q6); the DEBUG row.
- [x] Docs: `clinicians/mobile-app` ("Your profile"): the row and the once-after-update sheet;
      screenshots from the simulator.
- **Done when:** on a simulator, a build with a stored older version shows the sheet once and not
  after a relaunch; a fresh install shows none; Profile opens it any time; jest covers every
  `launchPrompt` path.
- **Built (2 Jan 2027, `feat/whats-new-3c`):** rules in `apps/mobile/src/whatsNew/` (`rules.ts`
  reader and `launchStep`, `launchController.ts` timing, `launchState.ts` start of the run,
  `seenStore.ts` the MMKV key, `testBuild.ts`, `signals.ts`); `components/whats-new/` (list,
  sheet, the host mounted in `MainNavigator`); `WhatsNewScreen` in the Profile stack. What differs
  from the plan:
  - The host sits in `MainNavigator`, which `App.tsx` draws only past every gate, rather than a
    check in each gate; Home says when it is in front (`useFocusEffect`).
  - A fresh install is read while `App.tsx` loads (nothing stored, no server chosen) and is stamped
    at once with every phone line an admin could read, so closing the app before signing in
    doesn't turn the first sign-in into an "update".
  - No `whatsNew.debugForce` key: the DEBUG row raises the sheet directly (it doesn't clear the
    stored set either; `forced` ignores it).
  - TestFlight: react-native-device-info's `getInstallerPackageNameSync()` on iOS ("TestFlight",
    or "Other" for a simulator and ad hoc or development installs, counts as a test build;
    "AppStore" doesn't). Android release builds never count: no clear signal.
  - Profile's "New" tags compare with the seen set as the run started (like the web page's tags
    lasting until the next visit).
  Checks: phone types 0 errors, jest 529 suites / 6238 tests, shared `bun test` 3170, web
  `bun test` 6127 pass, 0 fail. Simulator (iPhone 18 Pro Max, the live demo with the host's demo
  check switched off in a look-only bundle): fresh install no sheet; an older stored set shows it
  once and not after a relaunch; Profile lists it any time, with New tags; the DEBUG row raises it.

### 3D: Server Setup

- [ ] "This release" card (W7, now).
- [ ] "Newer releases" (after `v1.0.0`, with parent D10).
- [ ] Docs: `self-hosting/running-your-server` (Updating), `self-hosting/updating`.
- **Done when:** an admin on a local server sees the running release's IT lines and upgrade notes;
  after the first tag, a test server one release behind lists the newer one.

### 3E1: docs page filter and feed (Q9)

- [ ] A filter on `about/whats-new`: everyone, staff, admins, IT (client side; the page stays
      static and shows every line without JavaScript).
- [ ] An Atom feed of releases for IT at `/about/whats-new/feed.xml`, built with the docs (one
      entry per release with a version, its lines and upgrade notes; `[Unreleased]` left out),
      linked from the page and from `self-hosting/updating`.
- Links from the apps to each release's anchor are W8 (3A), not here.
- **Done when:** the built docs site serves a feed a reader (or `xmllint`) accepts, and the filter
  shows only IT lines when IT is picked.

### 3E2: what the update brings, on "Update Firstline" (Q7; after the parent plan's Phase 1)

- [ ] When the phone shows "Update Firstline" (`apps/mobile/src/screens/UpdateRequiredScreen.tsx`,
      `AppTooOldScreen.tsx`), list the `phone` lines of the releases newer than this build, from
      the server's own copy of the changelog. Tasks are written when Phase 1 settles how the
      phone learns what the server needs.

Not planned: a "Tell my staff" announcement button in Server Setup (Q10: not now).

## Open questions

None open.

## Decisions from Kyle

All answered on 29 Dec 2026 on the `whats-new-apps` board, each with the recommended choice.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Web: where and how loud? | Side-menu row with a dot and a `/whats-new` page; no pop-up |
| Q2 | Phone: when does the sheet show? | Once per new phone version, after sign-in, on Home, never on a fresh install or demo |
| Q3 | TestFlight and test servers: show unreleased lines? | Yes, as "In testing"; a new TestFlight build with new lines shows the sheet once |
| Q4 | Mark lines that are new since your last look? | Yes, a small "New" tag on the web page and the Profile list (W11) |
| Q5 | Icons and titles per line? | Group icons only; no titles (no format change) |
| Q6 | Phone list: also show web lines from your server? | No; a link to the web page and the docs instead |
| Q7 | "What the update brings" on the phone's Update Firstline screen? | Yes, after the parent plan's Phase 1 |
| Q8 | Add Die Kartei's "one line per feature" rule? | Yes (W10) |
| Q9 | Docs page extras | All three: a filter (staff, admins, IT), an Atom feed for IT, links from the apps to each release (3E1, W8) |
| Q10 | Server Setup: "Tell my staff" button that sends a release's staff lines as an announcement? | Not now |

## Rules for agents working on this

- One phase per branch off `origin/main`. 3B and 3C can run side by side (web worktree, phone
  worktree); 3A goes first and alone.
- Don't edit `CLAUDE.md`, `AGENTS.md` or the parent plan's decisions; proposed edits go to
  `claude-md-changes.md`.
- Don't change `CHANGELOG.md`'s format or `changelog.ts`'s output shape (Q5: no titles).
- Never type a version or date into `CHANGELOG.md`; add your phase's line under `[Unreleased]`.
- Docs pages travel with their phase (rules in `apps/docs/CLAUDE.md`); the sidebar and "What
  leaves your server" are single-writer for the lead. Add new edge cases to the table in the same
  pull request.

## Coordinating with

- **Parent plan** ([plan.md](plan.md)): Phase 3 points here. D10 (the update check counting
  releases) gates 3D's second half; Phase 1's update banner gates Q7.
- **Languages** (`feat/languages`, docs/features/languages/ on that branch): screen text goes
  through its helper once its groundwork reaches `main`; don't hard-code English in more than one
  file per app.
- **Sessions plan**: admins seeing each person's app version pairs with Q7.

## Tracking

| Phase | Status |
| --- | --- |
| 3A Shared reader | Built on `feat/whats-new-3a`, not merged |
| 3B Web page and dot | Not started |
| 3C Phone sheet and Profile | Built on `feat/whats-new-3c`, not merged |
| 3D Server Setup | Not started; second half after `v1.0.0` |
| 3E1 Docs filter and feed | Not started |
| 3E2 Update screen lists the update | Not started; after the parent plan's Phase 1 |

Next task: merge 3A; then 3B (web) and 3C (phone), side by side.

## Sources

- Die Kartei (local, read-only, `origin/main`): `german-ai-flashcards/Services/WhatsNewService.swift`,
  `german-ai-flashcards/Services/WhatsNewRelease.swift`, `german-ai-flashcards/Features/Settings/WhatsNewView.swift`,
  `scripts/whats_new.py`, `CLAUDE.md` ("What's New maintenance"),
  `DieKarteiAndroid/Sources/DieKartei/WhatsNewService.swift`.
- Firstline: [plan.md](plan.md), `CHANGELOG.md`, `scripts/release/changelog.ts`,
  `apps/docs/lib/whats-new.ts`.
- react-native-device-info: `getInstallerPackageName()`, `getFirstInstallTime()`
  (https://github.com/react-native-device-info/react-native-device-info).
