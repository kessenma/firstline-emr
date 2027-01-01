# Languages: handoff log

Newest at the bottom. Format: `workers.md` → "`log.md` entries".

## 2026-12-23 · recon and plan · plan worker
Did:        Counted strings, layout, tests, server text and merge pressure on `main` 372df9cf
            (`recon.md`). Ran the library choice: Hermes `Intl`, the phone's jest, `bun test`,
            a Next 16 test app in three languages, the marker in a bundle of the real phone
            app, the CSS step on the real stylesheet (`spike.md`). Wrote this folder: README
            (F1-F26, D1-D20), contract, workers, phases 0 and 1 as packages, later phases as
            outlines, 15 questions, testing. Board file written for the questions site, not
            published.
State:      branch `feat/languages`, docs only, no app code. Nothing running.
Next:       lead publishes the board, takes baselines, builds `lang-p0-contract`, then the
            first wave (README → Work order).
Watch out:  the marker has not run inside the real web build yet (T3): 0A proves it first and
            has a stop rule. Nothing was seen on a phone (T1, T2). The CSS step was counted,
            not looked at on a real page (T4). German joining the patient language list
            changes what the patient portal's text test asks for (`workers.md` → note).

## 2026-12-23 · 0A contract package (`lang-p0-contract`) · package worker
Did:        The facade (`packages/shared/src/i18n/`), the marker and its loader
            (`packages/shared/i18n-tools/`), the loader and the CSS step wired into the three
            build configs behind `UI_LANGUAGES`, the setting in the server settings list, the
            empty catalog and review files, `.gitattributes`. Baselines taken and rerun: same
            failing names. Proofs for the setting unset and on, the marker's checks over both
            apps, the on-purpose breaks and the table of typed numbers: `testing.md` → Phase 0, A.
State:      branch `lang-p0-contract`, pushed, not merged. Nothing running.
Next:       lead checks and merges into `feat/languages`; then 0B and 0C.
Watch out:  No Lingui (D4 changed): the facade formats messages itself and reads no
            `selectordinal` and no `, number` / `, date` / `, time`. `contract.md` lists every
            change, marked (0A). Call the marker with the real path of a file, or its
            compared-text rule is off. In a web build the lookup functions are renamed, so
            `grep __t` finds nothing in either build. Tailwind reads tests under `apps/web`
            too: a class name spelled in a new file changes the stylesheet. The web image does
            not pass `UI_LANGUAGES` to its build yet. No Arabic or German has been on a screen.

## 2026-12-23 · 0C web wiring package (`lang-p0-web`) · package worker
Did:        `requestI18n()` and `withRequestI18n()` (`apps/web/lib/i18n/server.ts`), the language
            choice and the `fl_lang` cookie (`languages.ts`, 15 tests), the catalog script route
            (`/api/i18n/<lang>.<hash>.js`), the provider and the picker
            (`apps/web/components/i18n/`), `<html lang dir>` in the root layout, six server pages
            wired by hand. Checks with the setting unset and on, the run of 3,600 requests in
            three languages, the caching table, hostile cookie values, the console in a real
            browser and the Arabic screens: `testing.md` → Phase 0, C.
State:      branch `lang-p0-web`, pushed, not merged. Nothing running.
Next:       lead decides on the Radix direction (below), then merges; Phase 2 takes the
            right-to-left list.
Watch out:  T4 came out against the plan: parts built on Radix stay left to right until a
            `DirectionProvider` is added, which needs a line in `apps/web/package.json`. On an
            Arabic chart a vital's unit shows before its number (`C° 37.1`): values with units
            need an isolate before any Arabic chart is shown to a user. A `t` taken at module
            level stays English; a server page that is not `async` needs `withRequestI18n()`.
            The setting must be given at build time and at run time. All Arabic and German seen
            so far is 41 hand-made strings.

## 2026-12-23 · 0B tool and review files (`lang-p0-tools`) · package worker
Did:        The tool `packages/shared/i18n-tools/cli.cjs` (extract, export, import, status,
            check) and its parts, the list of English texts, both review files, the status
            file, a guide for reviewers, tests. Counts on this branch, next to 0A's (web 4,572
            marks, phone 2,987) and `recon.md` R8's: the same marks; 3,159 and 2,146 distinct
            texts, 4,609 once merged, 696 in both apps; with 12 hand marks and 119 texts only
            the patient tables hold: 4,740. 24 have nothing to translate; 4,716 rows per
            language, all `new`. 245 groups of near duplicates (283 rows more than needed).
            Classes: patient 240, clinical 2,609, admin 1,138, it 729; safety 1,153; the first
            file for a reviewer (patient or safety) is 1,275 rows, 7,383 words.
            Details: `testing.md` → Phase 0, B.
State:      branch `lang-p0-tools`, pushed, not merged. Nothing running.
Next:       lead checks and merges; after each merge of `main`:
            `node packages/shared/i18n-tools/cli.cjs extract`, then `check`, commit.
Watch out:  The shared test "source.jsonl equals a fresh extract" fails after any merge that
            adds, removes or reclasses an English text, until `extract` is rerun: that is the
            ratchet. A changed line number alone does not fail it. Row ids hold the language:
            the Arabic file cannot be taken in as German. Rows stay `new`: the patient
            tables' Arabic is only shown in the note (`extract --take-table-texts` makes
            drafts of it). `status.json` says `draft: true` for both languages; the pickers
            read `languages.<lang>.draft`. The spreadsheet check ran in LibreOffice only;
            Numbers waits at a first-run screen that accepts a licence, Excel is not here.
            The glossary report in `check` is noisy (about one in three hits is real).
            `review/README.md` is the page to send with a file.

## 2026-12-23 · 0D phone wiring package (`lang-p0-phone`) · package worker
Did:        The phone's language store, direction rule and Settings row
            (`apps/mobile/src/i18n/`, nine files, 154 tests); two lines in `App.tsx`, one in
            `SettingsSheet.tsx`. The offered-languages rule ("build and server must agree"),
            what a failed start means, the direction rule and where each native build needs
            `UI_LANGUAGES`: `contract.md` → Phone specifics. Bundles with the setting unset
            and on for iOS and Android, the direction table, the start order, the storage
            keys, Arabic and German renders, the hand-pass counts for Phase 2 and the list
            for the first simulator pass: `testing.md` → Phase 0, D.
State:      branch `lang-p0-phone`, pushed, not merged. Nothing running.
Next:       lead decides who adds `uiLanguages` to the organization profile (server, shared
            type, the phone's profile reader); until then no phone shows the picker. Lead
            reruns the tool after the merge (three new English texts).
Watch out:  nothing was seen on a simulator or a device: T1 and T2 are open, and Android's
            own "is this phone right to left" check in React Native 0.84 does not read the
            phone's language, so its answer on a real phone is unknown. With the setting
            unset the bundle is no longer the base's bytes: it grows by 62 KB (the feature's
            files, the facade, the empty catalogs), with no lookup call. `startLanguage()`
            runs while `App.tsx` loads; in a build with languages it may read the device's
            language there, a native call the first simulator pass must see not crash. A
            build with marks cannot tell which languages its `UI_LANGUAGES` named.

## 2026-12-23 · 1A German on the patient side (`lang-p1-patient-german`) · package worker
Did:        German in 23 patient tables (202 texts, all machine drafts): intake form,
            prescription page, video-call page, access-denied page, page about registering,
            the bot texts the web writes, cancellation reasons, patient legal templates. The
            server setting `PATIENT_DRAFT_LANGUAGES` and one rule for it
            (`packages/shared/src/constants/patientDraftLanguages.ts`): unset, every reader of a
            patient's language answers English for German and every menu lists the eight
            languages. Tests for each way in, the setting-unset proofs and the browser look:
            `testing.md` → Phase 1, A.
State:      branch `lang-p1-patient-german`, pushed, not merged. Nothing running.
Next:       lead checks and merges; package B takes the patient pages right to left, the
            draft note and the English still written into components (list in `testing.md`).
Watch out:  `PATIENT_LANGUAGES` still holds eight languages: German is in
            `ALL_PATIENT_LANGUAGES`, against step 1 of the phase file. A new reader of a
            patient's language must go through `toPatientLanguage` or `normalizeLanguage`, or
            ask `isPatientLanguageSwitchedOn`; a new table with a German entry must be added
            to the list in `apps/web/lib/patientDraftLanguages.test.ts`. The browser learns the
            setting from the organization profile at first render; the phone does not learn
            it yet. The German texts are in the built files in both states. No native speaker
            has read any German. The prescription page is wider than a 390 px screen in every
            language.

## 2026-12-23 · 2 the phone learns the offered languages (`lang-p2-phone-offer`) · package worker
Did:        `GET /api/org/profile` carries `uiLanguages` when the server offers more than
            English (unset: the base's bytes). The phone's profile reader keeps it and
            `patientDraftLanguages`, known values only, and the profile store tells the
            patient-language rule. One build constant in `apps/mobile/rspack.config.mjs`
            tells a bundle its own languages; an English-only bundle leaves the catalogs, the
            status file and the language row out (+712 bytes against the base). Where a
            native build needs the variable: `contract.md` → Phone specifics → Builds. The
            route, the reader's table, offline behaviour, the Settings render, the bundles
            and 24 breaks: `testing.md` → Phase 2.
State:      branch `lang-p2-phone-offer`, pushed, not merged. Nothing running.
Next:       lead checks and merges. The first simulator pass can now see the picker:
            `testing.md` → Phase 0, D, items 14 to 23 first.
Watch out:  nothing was seen on a simulator or a device. The comment in `ios/.xcode.env` and
            the block at the end of `android/app/build.gradle` were never run (T12, T13); the
            Gradle block can be removed if it does not load. A phone set to Arabic is English
            on its first start, because no profile is cached yet. A phone build must be made
            with `UI_LANGUAGES` set or it shows no picker, whatever the server offers.

## 2026-12-23 · 2 web direction (`lang-p2-web-direction`) · package worker
Did:        Radix parts follow the page (`DirectionProvider` in `I18nProvider`, one new
            dependency, `@radix-ui/react-direction` 1.1.1). Clinical values on the staff chart,
            the print view, the anesthesia record and the prescription pages go through
            `<Clinical>`; rows of value fields through `ClinicalRow`. Style rules for
            right-to-left pages in `apps/web/lib/i18n/rtlCss.ts`: a block takes the direction of
            its first letter, pointing icons flip, sliding parts go the other way. A guard test
            for the value rule. The prescription card and the page about registering no longer
            run off a phone screen. What was read in Arabic, what is still wrong and the proof
            for English: `testing.md` → Phase 2, Web direction.
State:      branch `lang-p2-web-direction`, pushed, not merged. Nothing running.
Next:       lead checks and merges. Clinical-screen packages wrap every new value (see Watch
            out). Someone who reads Arabic looks at the pictures.
Watch out:  The paragraph rule is in the page only under `I18nProvider`: the patient pages with
            the setting unset do not get it. The anesthesia record was changed without being
            seen (the scratch seed has no case). A value can still break across two lines at a
            phone width. A native select does not take the paragraph rule. A new screen that
            draws a dose, a vital sign, a record number or a code: wrap it in `<Clinical>`; a
            string built in a helper is not seen by the guard test, so wrap it where it is
            drawn. Text a clinician typed beside a translated label: `<bdi>`.

## 2026-12-23 · 2 first iOS simulator pass (`lang-p2-phone-sim`) · package worker
Did:        Built the phone app for an iOS simulator with `UI_LANGUAGES=en,ar,de` (and once
            without), ran it against a local server that offers the three, and walked sign-in,
            home, the patient list, the chart, Add vitals, a prescription, messages, Settings
            and the sync sheet in Arabic, part of it in German on a small phone. T12 and the
            iOS halves of T1 and T2 are answered. Four fixes, JS only: clinical rows and three
            kinds of scroll view in right to left (`i18n/neverMirrors.ts`), and digits typed on
            an Arabic number pad (`i18n/typedDigits.ts`). Results, pictures by name and the
            open list: `testing.md` → Phase 2, first iOS simulator pass.
State:      branch `lang-p2-phone-sim`, pushed, not merged. Nothing running.
Next:       lead checks and merges. The next phone package takes the open list there, most
            serious first.
Watch out:  iOS simulator only; nothing on Android or a real phone, no dark theme, no reader
            of Arabic or German. The chart's tab strip keeps the English order in Arabic: a
            workaround, the cause was not found. Other mirrored scroll views were not looked
            at one by one. Text that fills its row sits on the left in Arabic. On this engine
            `toLocaleString` with `ar-EG` or `ar-SA` gives Arabic digits.

## 2026-12-23 · 3 the phone, seen in Arabic and German (`lang-p3-phone-seen`) · package worker
Did:        Marked by hand what the marker cannot reach on the most visible phone screens
            (hand marks 14 → 358), listed 97 labels kept in constants and drew them through a
            label helper, turned 32 hand plurals and 20 verb-plus-noun sentences into whole
            messages, routed 50 date calls through the clinical date helper, and drafted the
            new rows in both languages through the tool (machine drafts). Walked the app on an
            iOS simulator in Arabic and German, with a made-up anesthesia case. Direction
            fixes, JS only: text and typed text on the starting edge, the chart's tab strip
            from the right, 13 arrows, and the anesthesia page held left to right. Results:
            `seen-phone.md`; checks and pictures by name: `testing.md` → Phase 3.
State:      branch `lang-p3-phone-seen`, pushed, not merged. Nothing running.
Next:       lead checks and merges. The next phone package: the anesthesia record's labels
            and sentences (shared with the web), then the list "Left, and why" in
            `seen-phone.md`.
Watch out:  The anesthesia page must stay left to right: its graph is drawn from the left
            edge, and a mirrored header puts marks under other times. `Text` and `TextInput`
            are replaced once at start in a right-to-left run (`i18n/startAligned.tsx`); it
            can go when Arabic is declared to iOS. A label in a list of constants is listed in
            `i18n/words.ts` and drawn with `shown()`; the stored value never changes. The
            word for a triage account is not listed: the stored-word guard forbids it. No
            reader of Arabic or German has seen any of this.

## 2026-12-23 · 3 the web: a guard, the anesthesia record, dialogs, dates (`lang-p3-web-anes`) · package worker
Did:        A scan, run as a test, that fails when a translated text is stored, sent, compared
            or used as a key (`i18n-tools/storedValues.cjs`); five deliberate breaks fail it.
            The anesthesia record reads in Arabic and German: the builders in
            `packages/shared/src/anesthesia` take the reader's translator and give English
            without one (`reader.ts`); drug, dose, unit, route, time and mark are values held
            left to right. The chart's boxes and confirmations: sentences built from parts
            are whole messages. Dates the web formats itself go through `clinicalDateOr`.
            Merged `feat/languages` (the phone package) and took the drafts in again through
            the tool. Results: `seen-web.md`; checks: `testing.md`.
State:      branch `lang-p3-web-anes`, pushed, not merged. Nothing running.
Next:       lead checks and merges. Next web package: the prescription drawer and the lines
            made in `packages/shared/src/medications` and `messaging`, the print view of the
            chart, the admin pages' dates, then the leftovers the tool's `status` lists.
Watch out:  All drafts are machine drafts; nobody who reads Arabic or German as a first
            language has looked. The printed anesthesia sheet is English whole. `formatDay`
            follows the reader only when one is named. The guard allows four shapes of the
            phone's code by name (`notify`, `removedLocally`, `wordFitFontScale`,
            `ReadOnlyField value=`): a new function under one of these names is trusted.
            A running case, recovery rounds and a controlled-drug line were not seen.

## 2026-12-23 · 4 the web: prescriptions, print, admin, the rest (`lang-p4-web-rest`) · package worker
Did:        Prescriptions read in Arabic and German: the lines made in
            `packages/shared/src/medications` and `messaging` take the reader's translator and
            give English without one; drug, dose, frequency and typed text are values. The
            printed chart and the export box follow the screen (F23); the anesthesia sheet
            stays English (D15). Admin: section titles, groups, 84 table headers
            (`lib/i18n/tableHeaders.ts`), the setup checklist written for the reader the
            route names, account type and mission status through label functions.
            Notifications fits a phone's screen. 35 dates through `clinicalDateOr`. Create
            patient and messages: titles, tabs, list words. Lengths of time in the anesthesia
            record through one helper. Results: `seen-web.md`; checks: `testing.md`.
State:      branch `lang-p4-web-rest`, pushed, not merged. Nothing running.
Next:       lead checks and merges. Left: the stored choices of create patient (label
            functions and a read-back), the admin sections for IT (192 places), the profile
            page's sentences around an element, 62 dates in other shapes.
Watch out:  All drafts are machine drafts. One Arabic checklist row is not taken by the tool
            (it reads "8000 in" as inches) and stays English. The phone reads the checklist
            in English until it sends the language cookie. `formatMinutes` changed in
            `packages/shared/src/anesthesia` (the helper, two callers, one new test): the
            phone package may touch the same folder. A column's `header` must stay English in
            code: the CSV export reads it.

## 2026-12-23 · 4 the anesthesia record on the phone (`lang-p4-phone-anes`) · package worker

Did:        The phone's anesthesia record reads in Arabic and German: the screens pass the
            screen's reader to the shared builders (utils/anesthesia/reader.ts), lines built
            from parts are one message, list words are drawn and never stored. Walked on an
            iOS simulator in both languages; charted, signed and started a case from the
            Arabic screen and read the rows back (English keys). Fixed what the walk showed:
            a mirrored number pad, a value drawn after its unit, a scroll view that went
            empty in Arabic, a tab cut off in German, a row label cut before its unit.
            Word contexts follow the web's for priority, severity, visit state and the state
            of a case; the triage word is listed with an entry in the phone's guard list.
            Results: `seen-phone.md` (Phase 4); checks: `testing.md`.
State:      branch `lang-p4-phone-anes`, pushed, not merged. Nothing running.
Next:       the leftovers of `seen-phone.md` (spoken labels, `Drafts`, `From patient`,
            `N/A`, arrows, sideways scroll views, the date hint), German on the screens not
            opened yet, the chart-list words' context, and the owner's choice for server
            texts (two ways are written down).
Watch out:  Machine drafts, no native reader. `{drug}: {total} in all` has no Arabic draft:
            the tool reads `in` after a value as a unit. Five shared anesthesia builders
            took a translator argument (English without it). `Tabs` now scrolls a strip that
            is wider than the screen to the chosen tab, left to right only.

## 2027-01-01 · hand marks for main's newer screens (`lang/marks-web`, `lang/marks-phone`) · worker M

Did:        Marked by hand about 300 of the 788 places the marker left (web my cases, chart,
            calls, profile, sign-in; phone chart header, my cases, theatre list, chart,
            anesthesia infusion and limits, calls, forms, settings, profile). Pieces joined
            into a sentence became one message with placeholders or a plural row. The
            phone's chart header line marks "y", the sex letters and "Allergies"; in Arabic
            each part of the age/sex line is its own run after a right-to-left mark, so
            "34 y" and the sex keep their order. Drafted the rows this added: German 364,
            Arabic 488, all `machine`.
State:      both branches pushed, not merged. English screens equal to main (browser text of
            the fixed walk, served pages, phone jest rendered text).
Next:       the admin areas (web `adminDashboard/sections` about 190 places, phone
            `components/admin` about 90) and the places listed as left on purpose (texts the
            code compares, templates with no words, words around a link).
Watch out:  `leadWord()` in shared care-team returns English; the phone now picks one of two
            whole sentences, the web's `CareTeamModal` still puts it in a sentence. Role words
            inside a sentence go through `shownInSentence` (German keeps its capitals).

