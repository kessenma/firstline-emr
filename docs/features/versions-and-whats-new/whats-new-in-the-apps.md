# What's new in the phone app, the web app and the docs: plan (Phase 3 of the versions plan)

Status: plan only, on branch `docs/whats-new-apps-plan`. Nothing built. Code facts read on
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
| Rule: one bullet per feature, a follow-up folds into the existing bullet | `CLAUDE.md` "What's New maintenance" | Not in Firstline's rule yet; proposed (W10, Q8) |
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

- Changing `CHANGELOG.md`'s format (unless Kyle picks titles in Q5).
- Translating changelog lines (the languages work decides; screen chrome goes through its helper).
- A pop-up on the web (unless Q1 says so): clinicians mid-shift get a dot, not a dialog.
- Push notices about releases.
- Release automation (parent plan Phase 4).

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The generated file isn't committed, and CI's mobile jest job and `bun test` jobs don't run `build` | `.gitignore`, `.github/workflows/tests.yml` | Shared code takes the data as an argument; tests use a committed fixture; only each app's thin loader imports the real file (W1) |
| F2 | The phone's dev start doesn't run `build` (only Fastfile lanes do) | `apps/mobile/scripts/start.sh`, `run-android.sh` | Importing the file would break `pnpm start` on a fresh clone. 3A adds `build` to both scripts |
| F3 | Lines carry `group`, `audience` (`staff`, `admins`, `it`), `platforms` (`web`, `phone`, `server`) and `text`; releases carry `version`, `date`, `phoneVersion`, `unreleased`, `upgradeNotes` | `toWhatsNew` in `scripts/release/changelog.ts` | Enough to filter by role and platform with no format change |
| F4 | The phone's marketing version is `1.0.141` today and the first release will be phone `1.0.0` (Q32 of the parent plan) | `apps/mobile/ios-version.json`, parent plan "First numbers" | The seen check must use "different from", not "newer than", or the first release never shows |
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
  make the seen fingerprint. Each app has a two-line loader that imports the generated file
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
  - stored key `whatsNew.lastSeen` in MMKV, compared with "different from" (F4); every path that
    returns nothing stamps the current value, so it asks once;
  - fresh install (no stored key and no server chosen yet): stamp, no sheet;
  - no `phone` lines for this person's role in the current release: stamp, no sheet;
  - demo servers: never (every visitor is new);
  - TestFlight: see Q3 (default: the stored value is the version plus a fingerprint of the lines
    shown, so a new TestFlight build with new lines shows them once);
  - dev: a "Show What's new" row under Profile → Settings → DEBUG clears the key and raises it.
- **W5. One look on phone and web, from Die Kartei's `WhatsNewView`.** The current release open,
  lines grouped (Added, Changed, Fixed, …) each with the group's icon (`lucide-react-native` /
  `lucide-react`: sparkles, refresh, wrench, shield, minus), "(beta)" shown as a Beta tag, the
  release date under it; earlier releases folded below, newest first; at the bottom "The full
  changelog" linking to the docs page. The phone sheet uses the app's bottom sheet pattern
  (`BottomSheetManagerContext`) with a Done button; Profile pushes the same list.
- **W6. Web: a page and a dot.** `/whats-new` (any signed-in person), a "What's new" row in the
  side menu with a dot while the newest lines this person can see are unread. Read = the person
  opened the page. Stored per person in a new web-only `user_settings.whats_new_seen` column
  (varchar, the W4 fingerprint), written through the existing settings route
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
  of adding one. Proposed text for `CLAUDE.md` goes into
  [claude-md-changes.md](claude-md-changes.md) (agents don't edit `CLAUDE.md`), people's version
  into `developers/contributing` ("The changelog").

## Data model

- One column: `user_settings.whats_new_seen varchar(128)` null (web only). Additive migration,
  so the deploy check applies it.
- Side lists for the new column: sync rules: **not added** (F7); demo: `user_settings` is already
  in the reset plan and has `demoSpace`, so each visitor's dot is their own; backups and export:
  the table is already covered; account deletion: cascades with the row.
- Phone: MMKV `whatsNew.lastSeen` (device fact, not personal; F6). Dev only:
  `whatsNew.debugForce`.

## Flows

```
Phone start → gates pass → main screens shown
  → launchPrompt(stored, current release, fresh?, demo?, forced?)
      nil    → stamp, done
      release → stamp, then open the sheet (Done closes it)
Profile → What's new → same list, any time (current open, earlier folded)

Web side menu → "What's new" (dot when seen ≠ fingerprint of my newest lines)
  → /whats-new → PATCH user-settings { whatsNewSeen } → dot gone
Admin → Server Setup → Version card → "This release" (IT lines, upgrade notes)
                                    → "Newer releases" (after v1.0.0)
```

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| First release takes the phone from 1.0.141 to 1.0.0 | "Different from", not "newer than" (F4) | 3C |
| Staff phone updated from a build without this feature | No stored key but a server is set: counts as an update, the sheet shows (Die Kartei's rule) | 3C |
| Fresh install | Stamped, no sheet; Profile has it | 3C |
| Sign-out with "remove this phone's data" | Key kept (F6); the next person on the phone sees no repeat | 3C |
| The app is opened from a push straight into a chart | Sheet waits until Home is next shown | 3C |
| Update required / too old / waiting room screens | No sheet on any gate (F8) | 3C |
| A release with only web or server lines | Phone: stamped silently. Web: dot as usual | 3B, 3C |
| A typo fixed in an already-read line | Fingerprint changes, the dot comes back once. Accepted; Q4's line markers would show it as unchanged if picked | 3B |
| Test server on `main` gets new `[Unreleased]` lines every day | The dot comes back each time there is a new line for you: that is the point on a test server | 3B |
| Demo visitor | Phone: no sheet. Web: the visitor's own row, reset with the space; reading the page must not count as a change that forces a reset (check `POSTS_THAT_ONLY_READ` in `apps/web/lib/demo/policy.ts`) | 3B, 3C |
| Generated file missing | App builds already fail (Phase 2); tests use the fixture (F1); dev start runs `build` (F2) | 3A |
| A line in an unknown group in an old app build | The reader shows unknown groups under "Other", never crashes | 3A |
| Arabic screens (right to left) | Lines stay English, laid out left to right in their row (W9) | 3B, 3C |
| Old phone builds | Untouched: they never read the file | none |

## Phases

Order: the shared reader, then web and phone side by side (they share no file), then Server
Setup, then the optional extras. Each phase adds its own line to `CHANGELOG.md` under
`[Unreleased]` and changes only its own Tracking row.

### 3A: the shared reader (no visible change)

- [ ] `packages/shared/src/whatsNew/` (`types.ts`, `select.ts`, `docsLinks.ts`, `index.ts`,
      `fixture.json`) and the `./whatsNew` export; `bun test` for every rule in W2 to W4 and the
      edge table (unknown group, empty sections, "different from").
- [ ] A test that runs `toWhatsNew` from `scripts/release/changelog.ts` on a sample and checks it
      against `types.ts`.
- [ ] Loaders `apps/mobile/src/whatsNew/data.ts` and `apps/web/lib/whatsNew/data.ts`; jest maps
      the generated file to the fixture.
- [ ] `apps/mobile/scripts/start.sh` and `run-android.sh` run `changelog.ts build` first (F2).
- **Done when:** shared, web and mobile test jobs pass on a clean clone without the generated
  file; `pnpm start` works on a clean clone.

### 3B: the web page and the dot

- [ ] Migration for `user_settings.whats_new_seen`; the settings route accepts it.
- [ ] `/whats-new` page (W5 look, W2 filter, W3 current), "What's new" row with a dot in
      `userDrawer.tsx`.
- [ ] Demo: reading the page doesn't force a reset; a test.
- [ ] Docs: `about/whats-new` says where it shows in the apps; `clinicians/getting-started`
      ("Your profile" neighbourhood) one line on the menu row; one screenshot.
- **Done when:** on a seeded local server, a staff account sees the dot, opens the page, the dot
  is gone after a reload; an admin sees admin lines a staff account doesn't; the demo test passes.

### 3C: the phone sheet and Profile (needs a phone release)

- [ ] What's new list and sheet; Profile → What's new row (next to `AppVersionFooter`);
      `launchPrompt` wired after the gates; TestFlight "In testing"; the DEBUG row.
- [ ] Docs: `clinicians/mobile-app` ("Your profile"): the row and the once-after-update sheet;
      screenshots from the simulator.
- **Done when:** on a simulator, a build with a stored older version shows the sheet once and not
  after a relaunch; a fresh install shows none; Profile opens it any time; jest covers every
  `launchPrompt` path.

### 3D: Server Setup

- [ ] "This release" card (W7, now).
- [ ] "Newer releases" (after `v1.0.0`, with parent D10).
- [ ] Docs: `self-hosting/running-your-server` (Updating), `self-hosting/updating`.
- **Done when:** an admin on a local server sees the running release's IT lines and upgrade notes;
  after the first tag, a test server one release behind lists the newer one.

### 3E: extras Kyle picks on the board (Q4 to Q10)

Each picked item becomes its own lettered phase (3E1, 3E2…) with tasks written when picked.

## Open questions

All on the `whats-new-apps` board, recommended answer first.

| # | Question | Recommended default |
| --- | --- | --- |
| Q1 | Web: where and how loud? | Side-menu row with a dot and a `/whats-new` page; no pop-up |
| Q2 | Phone: when does the sheet show? | Once per new phone version, after sign-in, on Home, never on a fresh install or demo |
| Q3 | TestFlight and test servers: show unreleased lines? | Yes, as "In testing"; a new TestFlight build with new lines shows the sheet once |
| Q4 | Mark lines that are new since your last look? | Yes, a small "New" tag on the web page and the Profile list |
| Q5 | Icons and titles per line? | Group icons only; no titles (no format change) |
| Q6 | Phone list: also show web lines from your server? | No; a link to the web page and the docs instead |
| Q7 | "What the update brings" on the phone's Update Firstline screen? | Yes, after the parent plan's Phase 1 |
| Q8 | Add Die Kartei's "one line per feature" rule? | Yes (W10) |
| Q9 | Docs page extras | A filter (staff, admins, IT) and an Atom feed for IT |
| Q10 | Server Setup: "Tell my staff" button that sends a release's staff lines as an announcement? | Not now |

## Rules for agents working on this

- One phase per branch off `origin/main`. 3B and 3C can run side by side (web worktree, phone
  worktree); 3A goes first and alone.
- Don't edit `CLAUDE.md`, `AGENTS.md` or the parent plan's decisions; proposed edits go to
  `claude-md-changes.md`.
- Don't change `CHANGELOG.md`'s format or `changelog.ts`'s output shape (Q5 decides).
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
| 3A Shared reader | Not started |
| 3B Web page and dot | Not started |
| 3C Phone sheet and Profile | Not started |
| 3D Server Setup | Not started; second half after `v1.0.0` |
| 3E Extras | Waiting for the board |

Next task: Kyle answers the `whats-new-apps` board; then 3A.

## Sources

- Die Kartei (local, read-only, `origin/main`): `german-ai-flashcards/Services/WhatsNewService.swift`,
  `german-ai-flashcards/Services/WhatsNewRelease.swift`, `german-ai-flashcards/Features/Settings/WhatsNewView.swift`,
  `scripts/whats_new.py`, `CLAUDE.md` ("What's New maintenance"),
  `DieKarteiAndroid/Sources/DieKartei/WhatsNewService.swift`.
- Firstline: [plan.md](plan.md), `CHANGELOG.md`, `scripts/release/changelog.ts`,
  `apps/docs/lib/whats-new.ts`.
- react-native-device-info: `getInstallerPackageName()`, `getFirstInstallTime()`
  (https://github.com/react-native-device-info/react-native-device-info).
