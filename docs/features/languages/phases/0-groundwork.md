# Phase 0: groundwork (no visible change)

Goal: everything later phases stand on. With `UI_LANGUAGES` unset the apps behave and render
exactly as on `main`.

Read first: `workers.md`, `contract.md`. Findings and decisions: `README.md`.

Order: **A** (lead, alone) → **B, C** side by side → **D, E** side by side.

## A. Contract package (lead) · `lang-p0-contract`

Owns every single-writer file of this phase, so B to E touch none.

Steps:

1. Dependencies. As built: no new package. `packages/shared` got `typescript` (the marker
   parses with it), `react` and `@types/react` as dev dependencies, at the versions the web app
   already uses, and `react` as an optional peer. No Lingui and no Babel (`contract.md` → The
   facade says why). One lockfile change of 9 lines.
2. Facade under `packages/shared/src/i18n/` with the signatures in `contract.md`: `core.ts`,
   `index.ts`, `auto.ts`, `auto.server.ts`, `numbers.ts`, `dates.ts`, `pluralRules.ts`, and as
   built also `engine.ts`, `react.ts`, `rich.ts`. The shared package's exports gained `./i18n`,
   `./i18n/react`, `./i18n/auto` (with the `react-server` condition), `./i18n/auto.server` and
   three entries under `./i18n-tools/`.
3. Marker and loader under `packages/shared/i18n-tools/`, ported from the spike
   (`languages-spike/` in the lead's notes), with its tests: each kind it marks, each leftover
   reason, the skip rules, "inside functions only", and that marked output parses.
4. Wire the loader: Turbopack rules and a webpack `pre` rule in `apps/web/next.config.mjs`; an
   rspack `pre` rule in `apps/mobile/rspack.config.mjs`. Both only when `UI_LANGUAGES` lists
   more than English.
5. `apps/mobile/jest.config.js`: no change. The three lines from `spike.md` S2 were for
   Lingui's ESM files; the facade's tests pass under the phone's jest as it is.
6. `apps/web/lib/i18n/logicalCss.cjs` and its line in `apps/web/postcss.config.js`, only when
   the setting is on.
7. `.gitattributes`: union merge for the one-entry-per-line generated files (the three
   catalog files; not the review files).
8. Empty generated files so B has a place to write: `source.jsonl`, `ar.json`, `de.json`,
   `ar.csv`, `de.csv`, `status.json`.

Tests it adds (shared, `bun test`; the facade ones also under the phone's jest):

- No catalog: `t`, `plural`, `<T>` return the English with values filled.
- Message compiler is set (F8): a missing message in a "production" engine still fills values.
- Plural stand-in equals `Intl.PluralRules` for en, ar, de over 0 to 1200.
- `parseClinicalNumber`: `1.5`, `1,5`, `١٫٥`, `۱٫۵` → 1.5; `1.500`, `1,500`, `1.5.2`, `abc` →
  refused; empty → `null`. It must agree with `parseMeasureNumber` in
  `packages/shared/src/visits/units.ts` on that function's own test cases.
- `clinicalNumber` and `clinicalDate` print Latin digits for all three languages, with the
  device formatter stubbed to return Arabic digits.
- Isolates: a value in an Arabic message is wrapped; English fallback is wrapped; `stripIsolates`.

Done when:

- [x] Every check in `workers.md` gives the same failing suite names as the base.
- [x] With the setting unset: `next build` output and the phone bundle hold no lookup call,
      and the HTML of seven pages (sign-in, home, a chart, admin, the intake form, the patient
      dashboard, new patient) is equal to the base once the build id is replaced. The phone
      bundle is the same bytes as the base's.
- [x] With the setting on: both builds pass; the web's production build (about 4,600 calls
      in the browser chunks) and the phone's `rock bundle` (2,988) hold the lookup calls.
      `recon.md` R8 has 3,852 and 2,936 for the spike's marker.
- [x] `tsc` over the real apps' marked sources: the base's one old web error, 0 on the phone.
- [x] `testing.md` T3, T5 filled in.

- [x] The facade broken on purpose three ways (values not filled, wrong plural form, isolates
      dropped), and the marker and the number parser six more ways: each time a test fails.
      Then put back.

Results, commands and what was not checked: `testing.md` → Phase 0, A.

Stop if: the marker cannot run in the real web build without changing unmarked output, or the
Turbopack loader rule is not honoured for workspace packages. Then fall back to writing the
marks (`mark --write`) for a small area and report: that changes D3.

## B. Tool and review files · `lang-p0-tools`

Owns: `packages/shared/i18n-tools/cli.cjs` and new files beside it (not `automark.cjs`),
`packages/shared/src/i18n/catalogs/`, `packages/shared/src/i18n/review/`.

Steps: the commands `extract`, `export`, `import`, `status`, `check` as in `contract.md` →
The tool. `extract` also reads the patient tables (`recon.md` R2) through one small reader per
table shape, read-only.

Tests: the list in `contract.md` → "Tests that keep it honest", plus:

- Round trip: export, change two rows, import → only those two rows differ.
- A file saved by a spreadsheet (different quoting, CRLF, BOM kept or lost) imports the same.
- Arabic plural: six rows in, one ICU message out.
- A changed English text: the old row leaves, the new row is `new` with `previous` filled.

Done when:

- [x] `extract` on the branch lists the marker's strings and the hand-marked ones; counts are
      in the log next to `recon.md` R8's.
- [x] `status` prints per language and audience: new, machine, reviewed, and "draft: yes".
- [x] The review CSV opens in a spreadsheet with Arabic intact (`testing.md` T6; LibreOffice
      or Numbers on the Mac is enough, say which). LibreOffice Calc 7.4.7.2, headless: the
      saved files import to the same bytes. Numbers was not run, and nobody has looked at the
      sheet on a screen.

As built (2026-12-23):

- The tool is `cli.cjs` and ten small files beside it (`contract.md` → The tool).
- One reader covers every patient table shape found (language key above or below the text;
  strings, templates, functions, lists). 5 values in 2 files are not read.
- The patient tables' Arabic is shown to the reviewer in the note. Rows stay `new`;
  `extract --take-table-texts` turns those texts into drafts when the drafts package wants them.
- Also built: audience and safety classes, the reviewer's context (place in words, neighbour
  texts, values with examples, glossary words), rows kept aside when their text leaves, a guide
  for reviewers (`packages/shared/src/i18n/review/README.md`).
- Tests beyond the four above: every spreadsheet shape and reviewer slip in the guide's table,
  the ratchet, `check`'s refusals. Results, the on-purpose breaks and what was not checked:
  `testing.md` → Phase 0, B.

## C. Web wiring · `lang-p0-web`

Owns: new files under `apps/web/lib/i18n/` (not `logicalCss.cjs`) and
`apps/web/components/i18n/`; edits `apps/web/app/layout.tsx` and `apps/web/app/ClientLayout.tsx`.

Steps:

1. `requestI18n()` in `apps/web/lib/i18n/server.ts`: cookie `fl_lang`, then `Accept-Language`,
   then English. Per request, never module state (F9).
2. Root layout: `<html lang dir>`; `I18nProvider` with the language.
3. Catalog delivery: one cached script per language (contract → Web specifics).
4. `LanguagePicker`: shown only when `UI_LANGUAGES` has more than one entry; draft label from
   `status.json`.
5. Hand-wire the ten server pages that hold text (`recon.md` R7) with `t` from `requestI18n()`.

Done when:

- [ ] Setting unset: the five pages' HTML equals the base.
- [ ] Setting on, Arabic: the sign-in page is mirrored; picture in `testing.md` (T4).
- [ ] 60 requests at once in three languages: none answered in another language.
- [ ] A list of what looks wrong in right-to-left on five pages, for Phase 2. No fixes yet.

## D. Phone wiring · `lang-p0-phone`

Owns: new files under `apps/mobile/src/i18n/`; edits `apps/mobile/App.tsx` and the Settings
screen's language row only.

Steps:

1. Language store: MMKV, through the existing helper `apps/mobile/src/utils/mmkv.ts`. First
   start: device language if one of the three, else English.
2. Plural stand-in installed before anything formats.
3. Catalogs bundled; the active one loaded at start.
4. `direction.ts`: a pure function "language, current mode → what to do"; the effect
   (`I18nManager.forceRTL`, the "close and reopen" notice) in one place.
5. Picker in Settings, hidden unless enabled.

Done when:

- [ ] Jest: first-start choice, storage round trip, the direction function's table.
- [ ] `rock bundle` with the loader on builds; with the setting off the bundle has no lookup call.
- [ ] Nothing was run on a simulator or device; `testing.md` T1 and T2 stay open and say so.

## E. Glossary and first drafts · `lang-p0-glossary`

Owns: `packages/shared/src/i18n/glossary.csv`, `docs/features/languages/glossary.md`.

Steps: about 250 terms from the wording guards' lists, the patient tables' existing Arabic,
anesthesia and medication texts, chart section names, account types, statuses. D14 for tone.
Every row `machine`.

Done when:

- [ ] `check` accepts the file; no English term has two translations for one meaning.
- [ ] A list of terms the apps or the patient tables translate differently today.
- [ ] The never-translate list (units, routes of administration abbreviations, product name).

## Phase check (lead)

- [ ] All of A to E merged; every check on the merged tree; failing suite names as the base.
- [ ] `main` merged in once after the wave; the tool rerun; the diff is only generated files.
- [ ] Both clients render as `main` with the setting unset (the five-page HTML proof, the
      bundle grep).
- [ ] `testing.md` → "Not run yet" updated; any result against a finding logged.
