# Groundwork to main: the plan (replaced)

> **Replaced** on 2027-01-01 by [staff-side-to-main.md](staff-side-to-main.md): Kyle asked for
> everything to go to `main`, on by default, with `UI_LANGUAGES=en` to turn it off.
> This page is kept as it was for the record.

Kyle's answer to Q1 (2026-12-24): the groundwork may go to `main`, switched off; the
translations and the language picker stay on the languages branch. This page says how. No
code has moved. Written by package `lang-p6-settings`; the branch then held 45 commits of its
own over `main` 99f6d095 (merge base).

## The switch

| Switch | Where | Default on main | Effect when unset |
|---|---|---|---|
| `UI_LANGUAGES` | web server environment; the environment the phone's JS bundle is made in | unset | English only: the build-time marker does not run, no catalog is loaded, no picker is drawn, the profile has no `uiLanguages` field |
| `PATIENT_DRAFT_LANGUAGES` | web server environment | unset | German follows the admin switch (stays on the branch, see below) |
| Admin switches (D22, D23) | organization profile | Egypt and Gulf month names; all patient languages on | only matter where Arabic or the drafts exist |

Main never sets `UI_LANGUAGES`. The phone build lines of D24 (`ios/.xcode.env`,
`android/gradle.properties`, the `deploy-ios.yml` step) stay on the branch.

## What is groundwork (goes to main)

| Part | Files (on the branch) | Visible on main? |
|---|---|---|
| Facade, English only | `packages/shared/src/i18n/{core,index,engine,pluralRules,react,rich,auto,auto.server}.ts`, exports in `packages/shared/package.json` | no |
| Build-time marker and loader | `packages/shared/i18n-tools/{automark,automark-loader,classify,english,sources,storedValues,setting}.cjs`; the loader rules in `apps/web/next.config.mjs` and `apps/mobile/rspack.config.mjs`, active only when `UI_LANGUAGES` offers more than English | no |
| The translation tool, without translations | `packages/shared/i18n-tools/{cli,repo,rows,csv,checks,tables,returned,glossary,formatCalls}.cjs`, `packages/shared/src/i18n/catalogs/source.jsonl` (the list of English texts), `glossary.csv` | no (a developer tool) |
| Guards | `storedValues.guard.test.ts`, web `clinicalValues.test.ts`, `formatCalls.test.ts` (both apps), phone `keepsChoice.test.ts`, `neverMirrors.test.ts`, the web's logical-CSS checks | no (tests) |
| Number and date helpers | `packages/shared/src/i18n/{numbers,dates,formats,shown,formatLabels}.ts`, the typed-number readers (`visits/typedNumber.ts`, `anesthesia/reader.ts`, `messaging/reader.ts`, `parseClinicalNumber` in `i18n/numbers.ts`), the phone's `i18n/typedNumbers.ts`, `typedDigits.ts` | yes, see the PRs 3 and 5 |
| Value holders | `<Clinical>`, `ClinicalRow`, `RecordText`, `MeasureValue`; the screens that use them | no in English (left to right already) |
| Hand marks in screens | `t()`, `msg()`, `<T>` in about 190 web and 145 phone files; logical CSS (`ms-`/`me-` for `ml-`/`mr-`) | no in English (same text, same layout in left to right) |
| The settings of package 6 (D21) | `user_settings.number_format/date_format/time_format`, the route, the profile card, the phone's Settings rows and store, sync rules, the cookie | **yes**: new settings, and English dates show the month by name (Q12; `english-dates.md`) |

## What stays on the branch

- The catalogs and review files: `catalogs/ar.json`, `catalogs/de.json`, `review/*.csv`,
  `review/status.json`.
- The language picker, web and phone (`components/i18n/LanguagePicker.tsx`,
  `apps/mobile/src/i18n/LanguagePicker.tsx`, `LanguageRow.tsx`), and the right-to-left
  start-up on the phone (`direction*.ts`, `startAligned.tsx`).
- German as a patient language (every German entry of the patient text tables) and its
  switch.
- The phone build lines of D24.
- `docs/features/languages/` (main links to it once, from the docs index; wording for the lead).

Not groundwork, a decision for the lead: the machine-translation line and the switches for
Farsi, Pashto, Turkish, Urdu, Spanish and French (D23). They concern languages main already
serves, so main could take them on their own; they change patient pages.

## Order of small PRs

Each PR is from `main`, small enough to read in one sitting, and proven before the next.

| # | PR | Main changes for English? | Proof |
|---|---|---|---|
| 1 | Facade, English only, with its tests and exports | no | built files equal (method below); shared tests |
| 2 | Marker, loader and tool (no catalogs), wired off | no | built files equal with `UI_LANGUAGES` unset; with `UI_LANGUAGES=en,ar` once on scratch, the marker runs and the build passes |
| 3 | Number readers and helpers, strict reading of typed numbers | **yes, typing**: `1,5` and Arabic digits are read; `2,500` is refused with a message. What main does with those inputs today was not measured for this plan | reader tables (`numbers.cases.ts`); a run of every reader over a fixed list of inputs on base and head, JSON compared, differences listed |
| 4 | Value holders, hand marks, logical CSS, guards | no | built files compared module by module (a regroup is expected); served pages compared after removing chunk names; screenshots at 1280 and 390 px of 10 pages in left to right |
| 5 | Display formats (D21) with its migration (renumbered after main's last) | **yes** (approved: Q2, Q12) | the format x language table, round trip, the db test, the English date list (`english-dates.md`) checked against served pages |
| 6 | Optional, the lead's call: draft patient languages' line and switches (D23) | yes, patient pages in six languages | patient pages served in each language, the consent db test |

The branch then keeps only translations, the picker, German, D24 and the docs, and merges
`main` as it does now.

## How "equal for English" is proven

The method of `firstline-web-verify` → `build-output-equal.md`:

1. A scratch database on a free port, migrated and seeded with made-up data.
2. Build `main` and `main + PR` in the same folder with `UI_LANGUAGES` unset; hash every file
   under `.next/static` and `.next/server`; compare names and hashes, then module by module
   when chunks regroup.
3. Serve both builds; fetch a fixed list of pages (sign-in, dashboard, a chart, a visit, the
   prescription drawer, admin pages, the intake form, the patient's prescription page) and
   the JSON answers that matter (public organization profile, user settings); compare bytes
   after removing build ids and stream joints.
4. Phone: `rock bundle --minify false` with `UI_LANGUAGES` unset on base and head; compare
   modules by name.
5. Every difference is either listed as wanted (PRs 3, 5, 6) or a fault.

## Risks

- **Size of PR 4.** Hand marks touch about 335 screen files. Conflicts with main's ongoing
  work are likely; split by area (admin, chart, patient, phone) if needed.
- **Typing (PR 3).** A dose typed as `1,5` is read as 1.5 after the PR; what each field on
  main does with it today must be measured first (PR 3's JSON compare). A change in how people
  type either way; say it in the release notes.
- **English dates (PR 5).** Every screen's dates change form. Tests that pin English text
  change with it (`english-dates.md` lists the places).
- **The root layout.** The facade's providers are imported by the root layout: they add to
  the root chunk even when off. Measure and state the size in PR 1 and PR 4.
- **Migration numbers.** The branch's 0099 is regenerated against main's last migration when
  PR 5 is made.
- **Server-side per-request state.** The request translator is per render, the organization's
  patient-language switches are per process (one organization per server). A second
  organization on one server would need another design.

## Queued (later packages, not part of this move)

- **Q8:** the phone restarts itself after a change of direction. Needs an extra native library
  and a store build: a later package.
- **Q14:** chat translation between English and German as its own project (Kyle: "I know
  there are probably other libraries for that").
- **Q16:** a machine-written corrected Arabic privacy notice, on its own branch for the
  reviewer: a later small package.
