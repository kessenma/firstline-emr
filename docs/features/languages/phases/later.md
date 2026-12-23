# Later phases (outlines)

The lead expands each outline into packages before its wave. Early results change them.
Each expanded phase starts with a contract package for whatever its packages share.

## Phase 2: sign-in, shell, profile and settings

Why first: every person passes these screens, they are small, and they prove direction end
to end on both clients.

- Web (`lang-p2-web-shell`): `components/auth`, `components/nav`, `components/user-profile`,
  `components/notifications`, `app/auth`, `app/oidc`. About 760 UI strings (`recon.md` R1).
- Phone (`lang-p2-phone-shell`): `LoginScreen`, `screens/signup`, `screens/forgot-password`,
  `screens/settings`, `screens/user-profile`, navigation. About 650 UI strings.
- Per package: resolve the marker's leftovers in its area by hand marks; `msg()` for its label
  lists; machine drafts for its rows; a right-to-left pass with pictures; the icons-that-point
  helper; date and number call sites in its area moved to the clinical formatters.
- First simulator pass of the phone in Arabic (when builds are allowed): fills `testing.md` T1.
- Docs (English only): one page on choosing a language, what "draft" means and what is never
  translated, written by the package that ships the picker. Pictures stay English.
- Caution: `components/auth` is touched by 6 unmerged branches (28%). Hand marks there are the
  likeliest conflicts; keep them few.

## Phase 3: clinical screens, quiet areas first

Order by merge pressure (`recon.md` R6) and by risk:

1. Phone `screens/messages`, `components/calls`, `components/form`; web `components/start-here`,
   `components/messages`, `components/calls` (quiet).
2. Patient list and create patient (web `patient-dashboard`, `create-patient`; phone
   `components/create-patient`, `screens/patient-dashboard`).
3. The chart: web `components/patient-chart` (890), phone `components/patient-chart` (1,078).
   Split by chart section. Includes the chart export and print views (`recon.md` R9).
4. Anesthesia last, reviewed first: every row `safety = yes`. The grid, timers and drug panels
   never mirror. Shared `anesthesia` labels (133) get `msg()`.

Each area: stored values get label functions (F14); typed text gets `dir="auto"`; numbers
typed go through `parseClinicalNumber` (207 call sites to visit, F13).

## Phase 4: admin dashboard

- Web `components/adminDashboard` (2,788) and phone `components/admin` (890): the largest and
  the most changed area. Split by section.
- Sections only IT reads stay English by default (Q6): server settings, sync, backups, data
  exchange, translation service, image storage, server setup. The tool marks them audience `it` and leaves them out
  of the counts that decide "draft".
- Shared `server-config` (113) and `admin` (80) labels follow the same rule.

## Phase 5: server-made text, and the one database change

- Contract first: the code list for error answers (`area.what`), `codeMessage()`, `i18nFor(lang)`
  for server-side senders.
- Start with the reading the count could not do: which of the 519 client lines show a server
  text to a person (`recon.md` R9). Only those routes get codes.
- Push and in-app notifications (39 call sites), e-mails (3 templates), staff bot texts (67),
  the Go bot's own texts (18): written in the receiver's language.
- The database change, alone in its own push to the branch: `user_settings.ui_language`
  (nullable, **not** in the sync rules; read and written over the settings route),
  `organization_profile` default UI language and the draft switches. No backfill (null means
  "device decides").
- `user_settings` is sent to phones. Proof to bring: on a database built and seeded from the
  base, every `user_settings` row has the same row version and change time before and after
  the migration, and the new column is in none of the four column lists of the sync rules.
  If that cannot be shown, use a small new table read over the API instead.
- Admin screen: default language; per draft patient language the switch and the count of
  unread rows.
- Renumber rule: the migration is generated last before the merge, as the next free number
  after the latest merge of `main`; after every later merge of `main` that adds one, it is
  regenerated (never renumbered by hand).

## Phase 6: phone native

- iOS: `CFBundleLocalizations` (en, ar, de), `knownRegions`, translated permission texts
  (`InfoPlist.strings`). Android: `localeConfig`, `values-ar` and `values-de` for the few
  native strings.
- Decide with T1's result whether the in-app choice also sets the system's per-app language.
- Simulator and device pass in Arabic on both platforms: sheets, modals, navigation gestures,
  keyboards, number pads, the anesthesia screens, calls.
- A store build. Nothing here ships as JavaScript only.

## Phase 7: review round

- `export ar --only patient,safety` and the same for `de`: the first files to native speakers.
- Import what comes back; rows marked `question` go to the owner.
- The tool's verdict lifts "draft" per language (D7). Then the remaining audiences.
- A short guide for reviewers (one page, in the review file's first sheet or beside it):
  what the columns mean, what never to change (placeholders, numbers, units).

## Phase 8: only if the owner says so (Q1)

- `mark --write` over the tree: the marks become part of the source; the build-time marker is
  switched off. One mechanical commit per app, each verified by "the bundle's lookup calls are
  the same set as before".
- The agent guides gain the wording proposals in `workers.md`.
- Then the feature can go to `main` behind `UI_LANGUAGES` (D20).
