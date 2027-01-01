# Testing

What was checked, what was not, and what each phase must show. The lead keeps this current.

## Not run yet

Facts the plan rests on that were read or reasoned, not run. The package named fills in the
result. A result against the "expected" column is a stop (see `workers.md` → Stop rules).

| # | Claim | Expected | Checked by | Result |
|---|---|---|---|---|
| T1 | Phone: `I18nManager.forceRTL` takes effect after the app is closed and reopened, on iOS and Android, and left and right style values swap | yes on both | Phase 2 phone package (first simulator pass) | **iOS: yes**, on a simulator (→ Phase 2, first iOS simulator pass): after the pick and a reopen the layout is mirrored and there is no second notice; back to English the same way. Three places broke when mirrored and were fixed there. Android: open, nothing was run |
| T2 | Android's Hermes has the same `Intl` gaps as the iOS engine (S3) | same; the plural stand-in covers it | Phase 2 phone package | iOS half done: the probe ran inside the Release app on a simulator, and `Intl.PluralRules` and `Intl.Locale` are missing there too (→ Phase 2, first iOS simulator pass). Android: open, no engine was run |
| T3 | The marker runs inside the real web build (Turbopack and webpack) and the real phone bundle with types passing | yes | 0A | yes. Ran: both web production builds and the phone bundle pass with the marker on; `tsc` over the marked sources gives the base's one old web error and 0 on the phone (→ Phase 0, A) |
| T4 | Real web pages mirror with the CSS step alone, except transforms, slide-ins and placed pop-ups | yes | 0C | **no, not with the CSS step alone.** The signed-in home page, chart and admin dashboard mirror. Every part built on Radix (the scroll area around all signed-out pages, select, radio group, tabs) writes `dir="ltr"` on itself and stays left to right until Radix is told the direction; that needs a dependency line 0C may not add. Transforms, slide-ins and pop-ups: not looked at (→ Phase 0, C) |
| T5 | With the setting unset, builds are equal to `main` (no lookup call, same HTML) | equal | 0A | equal, against the base of the branch (97579809). Phone bundle: the same bytes. Web: same file names, same stylesheet, 2,448 of 2,449 compiled files the same (the one holds the new row of the settings list); seven pages the same once the build id is replaced (→ Phase 0, A) |
| T6 | The review CSV opens with Arabic intact in a spreadsheet and survives a save | yes | 0B | yes in LibreOffice Calc 7.4.7.2 (headless, in a container): 8 saved files of 1,275 rows each import to the same bytes; a save in an old code page is refused whole. Not run: Numbers (it waits at a first-run screen whose button accepts a licence), Excel, Google Sheets; nobody has looked at the sheet on a screen (→ Phase 0, B) |
| T7 | A browser's own page translation leaves `translate="no"` values alone | yes | 1B | partly: drug, dose and dates carry `translate="no"` on the patient pages; "how often" and the diagnosis do not (the clinician's words). The translation itself was not run (`seen-patient.md`) |
| T8 | An Arabic web font with an open licence covers the letters and marks the texts use | yes | Phase 2 web package | open |
| T9 | Print preview in Arabic keeps doses left to right | yes | 1B | yes: printed to PDF from the Arabic prescription page, doses, dates and times read left to right; there is no print layout (`seen-patient.md`) |
| T10 | iOS shows translated system dialogs once the languages are declared | yes | Phase 6 | open |
| T11 | The catalog script per language is cached and does not slow the first page | under 100 KB compressed for the staff catalog | 0C | cached: yes (`immutable`, one year, gzip, the same bytes for every reader). Size: open, no real catalog exists yet. Estimate from the 3,154 different messages the marker finds in the web app and the shared package: about 44 KB gzip with Latin text, about 75 KB with Arabic letters (→ Phase 0, C) |
| T12 | iOS: a native build takes `UI_LANGUAGES` from `ios/.xcode.env` or `.xcode.env.local`, and a build after a change of the value has a new bundle | yes: the bundle phase sources both files and lists no outputs, so it runs at every build | first simulator pass | **yes** from `.xcode.env.local`, two Release simulator builds in the same build folder with no clean between (→ Phase 2, first iOS simulator pass). `ios/.xcode.env` itself was not tried |
| T13 | Android: the block at the end of `android/app/build.gradle` loads, and after a change of `UI_LANGUAGES` the bundle task runs again instead of reporting up to date | yes | first simulator pass | open. 2P wrote the block and ran no Gradle build. If it does not load, remove it: nothing depends on it |

## Baselines

Taken by 0A on 97579809 (`feat/languages` with `origin/main` merged in), `UI_LANGUAGES` and
`NODE_ENV` unset, one suite at a time. "After" is the head of `lang-p0-contract`.

| Check | Command | Base | After 0A | Failing names (same before and after) |
|---|---|---|---|---|
| Shared tests | `cd packages/shared && bun test src` | 819 pass, 0 fail, 55 files | 890 pass, 0 fail, 59 files | none |
| Web tests | `cd apps/web && bun test` | 3,146 pass, 631 skip, 0 fail, 326 files | 3,157 pass, 631 skip, 0 fail, 328 files | none |
| Web types | `cd apps/web && bun --bun tsc --noEmit` | 1 error | 1 error | `scripts/migrate-license-keys.ts(237,11)` TS2322 |
| Phone jest | `cd apps/mobile && node_modules/.bin/jest --maxWorkers=3` | suites 2 failed, 195 passed; tests 3 failed, 2,011 passed | suites 2 failed, 196 passed; tests 3 failed, 2,016 passed | `__tests__/App.test.tsx` (does not load); `src/components/admin/shared/__tests__/SharedComponents.test.tsx` (ConfirmDialog: 2 tests, ErrorState: 1) |
| Phone types | `cd apps/mobile && node_modules/.bin/tsc --noEmit` | 0 errors | 0 errors | none |
| CLI tests | `cd apps/cli && bun test src` | 296 pass, 0 fail | 296 pass, 0 fail | none |
| CLI types | `cd apps/cli && node_modules/.bin/tsc --noEmit -p tsconfig.json` | 0 errors | 0 errors | none |

New tests: shared +71 (4 files under `src/i18n/`), web +11 (2 files under `lib/i18n/`), phone
+5 (1 suite, `src/i18n/__tests__/facade.test.tsx`). Web tests on a fresh worktree fail on
"Could not load the sharp module" until `pnpm install --frozen-lockfile --force` is run there.

## What every phase shows

| Proof | How |
|---|---|
| English unchanged | equal rendered text before and after, setting unset (HTML of named pages; text of rendered trees in tests; `grep` for lookup calls in bundles) |
| Tests as before | same failing suite names |
| The tool is happy | `check` passes; `status` printed in the log |
| Right to left | browser pictures of each touched screen in Arabic, with a decimal dose, an English drug name, a date and a typed English note on screen where the screen has them |
| Mixed requests | 60 requests in three languages at once, none in another language (web) |

## Safety checks that never get skipped

- A dose, a lab value and a vital sign show the same characters in all three languages.
- `1,5` typed in a German session saves 1.5 and shows `1.5`; `1.500` is refused.
- No Arabic or German sentence shows a reordered number, unit or code (compare with English
  side by side in the picture).
- A patient text in a draft language that is switched off is sent in English.
- An untranslated string shows as English, whole, left to right.

## Phase results

### Plan (2026-12-23)

- Recon scripts and spikes: see `recon.md` and `spike.md`. No app code changed.
- Not checked: anything on a simulator or device; the real web app with the marker; Android.

### Phase 0

#### A. Contract package (`lang-p0-contract`, 2026-12-23)

Everything below ran on the Mac, with no simulator and no device. Base: 97579809.

**The switch, setting unset (T5)**

| Proof | How | Result |
|---|---|---|
| Build configs add nothing | `apps/web/lib/i18n/logicalCss.test.ts` loads both web configs in a fresh process for unset, empty, `en`, ` EN `, `true` | no rule, no plugin; for unset and empty no file of the feature is loaded |
| Phone bundle | `rock bundle --platform ios --dev false --minify false` on the base and on the branch | the same bytes (26,270,103; same sha256); 0 lookup calls |
| Web build | `bun --bun next build` (Turbopack) on the base and on the branch; sha256 of every file under `.next/static` and `.next/server` | 3,809 files on each side, same names; both stylesheets the same; 2,448 of 2,449 compiled `.js` files the same. The one that differs holds the settings list, which has the new row `UI_LANGUAGES`. Nine more files differ between any two builds of one commit (build id, preview keys, the error pages that carry them) |
| Pages as served | production server on a scratch database with the demo seed; sign-in, intake form, home, admin, patient dashboard, new patient, a chart | each equal byte for byte once the build id (one place per page) is replaced; the patient dashboard also carries a signed token made at request time |

One visible difference with the setting unset, on purpose: the admin's Server setup list shows
one more optional setting, `UI_LANGUAGES`.

**The switch, setting on (`UI_LANGUAGES=en,ar,de`) (T3)**

| Check | Result |
|---|---|
| Web production build, Turbopack | passes (the first try failed: the CSS step was named by a relative path; fixed) |
| Web production build, webpack | passes; the marker's call is in the sign-in page's chunk |
| Lookup calls in the Turbopack build | about 4,600 in the browser chunks (4,485 + 111), about 4,450 in the server chunks. The bundler renames exports, so the count goes by the module the calls point at and is approximate. The marker's own count: 4,572 |
| Stylesheet | 120 logical declarations, 0 physical margins or paddings left (16 and 53 with the setting unset) |
| Phone bundle | builds; 2,988 lookup calls (2,911 `__t`, 77 `__tx`); the marker's own count: 2,987 |
| `tsc` over the marked sources | web: 1 error, the base's old one; phone: 0 |
| English on screen, marker on against setting unset | the seven pages in a real browser: the same text (1,245 words) and the same read attributes (161). Server HTML: the same words; not the same bytes (chunk names, and React's `<!-- -->` between text parts) |
| Server components | the `react-server` flavour of the lookup module is in the server build as its own chunk |

Not checked: Arabic or German on any screen (no catalog exists yet); the marker in `next dev`;
a web image built with the setting on; anything on a simulator or device; Android's bundle.

**The marker over both apps** (in memory, nothing written; `recon.md` R8 has the spike's numbers)

| App | Files read | Files with marks | Marked | Spike (R8) | Unique messages | Left for a hand mark | Outputs that fail to parse |
|---|---|---|---|---|---|---|---|
| Web | 1,153 | 378 | 4,572 | 3,852 | 3,159 | 402 | 0 |
| Phone | 696 | 265 | 2,987 | 2,936 | 2,146 | 210 | 0 |

By kind, web / phone: text 2,478 / 1,169; attribute 733 / 728; call 624 / 662; expression 618 /
352; text with values 119 / 76. Left, web / phone: template with a call or sum 174 / 96; text
next to a computed value 107 / 81; words around an element 94 / 12; the code compares this
text 15 / 5; hand plural 7 / 7; sentence joined with `+` 3 / 9; attribute not on the read list
2 / 0. Web has 720 more marks than the spike: labels next to an icon (417) and twelve more
read attributes (182) are most of it.

**Does it ever mark what is not drawn?**

| Check | Result |
|---|---|
| Every mark walked up to the place that decides where the value goes, by a second script with its own rules (comparison, key, index, a call that is not a show call, an attribute not read by a person, a log line, a variable, module scope) | web 4,572 marks: 0 not drawn. Phone 2,987: 0. The first run named 5 (`setSaveError({ message: … })`); read, they are drawn, and the script's rule was widened |
| For every component that takes marked text as a prop: is the prop compared, or used as an id, key or value, in the component's own file? | 174 prop and component pairs; 9 named for reading. Two were real: `ProfileField` compares `label` with `"Account Type"`, `MultiChoiceFormField` compares `fieldLabel` with one long sentence. Both texts are now left unmarked by rule, with a test. `BottomSheet` prints its `title` in a log line. The other six were the script's pattern matching too much. Found by reading, not by the script: `form/ImagesUpload.tsx` uses `fieldLabel` as an element id; nothing uses that component |
| `<option>` without a `value` (its text is the stored value) | none marked |
| Sample of 150 marked places per app, read | web 0, phone 0 in a place that is stored, compared or sent. Drawn, but with nothing to translate: two example addresses in placeholders (now left by rule), the names "iOS" and "Android", one Arabic sample sentence |
| Sample of 150 skipped places per app (text of two words or more that reads like a sentence), read | first reading: web 4, phone 3 were read by a person and neither marked nor reported (attributes `fieldLabel`, `addLabel`, `tooltipText`, `labelPrefix`, `store`, `error`). After the rules below, a new sample: web 138 and phone 146 are in code positions that are not drawn where they stand (constants, return values, thrown errors, SQL, logs); web 10 and phone 4 are pieces of a sentence the marker cannot join, each reported with its reason; web 2 are attributes that are not text |

The samples were read on the marker as first committed (27f1662a). After the three rule
changes, the walk-up script ran again over every mark, 70 of the 417 new label marks were read
(0 wrong), and the 182 new attribute marks were read as a list (0 wrong).

Rules added to the marker in 0A, each with a test in `automark.test.ts`:

- A text the code compares anywhere in the app is not marked where it is handed on (a prop of
  a component, a state setter).
- A setter is marked only when its name ends in `Error`, `Warning`, `Notice`, `Success`,
  `StatusMessage`; never `setStatus`, `setMessage`, `setValue`.
- `prompt()` is not a show call: its second argument comes back as data.
- An example address in a placeholder is left.
- An attribute named like a read one but not on the list is reported, not marked.
- A component next to a label counts as an icon only when its attributes are about looks.

What the rules do not catch: a prop that is changed before it is compared
(`label.toLowerCase() === …`), or used as a key into a table; text given to a component as
children that the component then compares. None was found; the second check above looks for
the first two in component files.

**Broken on purpose** (`breaks.py`: one change, the tests, the file put back)

| Break | Caught by |
|---|---|
| Values are not filled in | shared 7 tests ("plain fill leaves English exactly as written", "t, msg, plural" …), web 2, phone 1 |
| Wrong plural form (Arabic 3 to 10 read as "many") | shared 5 ("equal to Intl.PluralRules for en, ar, de over 0 to 1200" …), phone 1 |
| Isolates dropped | shared 2 ("a value in an Arabic message is isolated …", "English shown for lack of a translation is one left-to-right run"), phone 1 |
| The marker marks a stored value (`value` counted as a read attribute) | shared 2 ("stored values, keys, class names, test ids, routes, logs and sent text stay unmarked", "attributes: the read list …") |
| The marker marks what is given to any call | shared 2 (the stored-values test, the compared-text test) |
| The compared-text rule switched off | shared 3 |
| The switch always on | shared 1, web 2 ("unset, empty or English only: no rule, no plugin …") |
| `1.500` read as 1.5 | shared 2 ("every row of the table: the value or a refusal, never a guess" …) |
| A clinical number printed by the device formatter | shared 5 ("numbers, dates and counts with the device formatter answering in Arabic digits" …) |

**Typed clinical numbers** (`parseClinicalNumber`)

The rows are `packages/shared/src/i18n/numbers.cases.ts`; the test runs every one. A value in
bold is what is stored and shown. Anything else is refused: the field keeps what was typed and
says why. `␠` is a space; `⟨U+…⟩` is a character that cannot be seen.

| Typed | Read as | Note |
|---|---|---|
| `1.5` | **1.5** | point |
| `1,5` | **1.5** | comma (German keyboard) |
| `١٫٥` | **1.5** | Arabic-Indic digits, Arabic decimal mark |
| `۱٫۵` | **1.5** | Persian digits, Arabic decimal mark |
| `1.500` | refused: ambiguous (1.5 or 1500) | 1.5 or 1500 |
| `1,500` | refused: ambiguous (1.5 or 1500) | 1.5 or 1500 |
| `1.5.2` | refused: not-a-number | two points |
| `abc` | refused: not-a-number | letters |
| (nothing) | empty | empty |
| `␠␠␠` | empty | spaces only |
| `-2.5` | **-2.5** | negative (a base excess, a temperature) |
| `⟨U+2212⟩2.5` | **-2.5** | minus sign U+2212 |
| `+5` | **5** | leading plus |
| `-0` | **0** | minus zero is zero |
| `--5` | refused: not-a-number | two signs |
| `5-` | refused: not-a-number | sign at the end |
| `-␠5` | refused: not-a-number | space after the sign |
| `-` | refused: not-a-number | a sign alone |
| `␠7.25␠` | **7.25** | spaces around |
| `⟨U+00A0⟩7.25⟨U+2009⟩` | **7.25** | no-break and thin space around |
| `1␠000` | refused: grouping | space as thousands |
| `1⟨U+2009⟩000` | refused: grouping | thin space as thousands |
| `1⟨U+202F⟩000` | refused: grouping | narrow no-break space as thousands |
| `1␠5` | refused: not-a-number | two numbers |
| `.5` | **0.5** | no leading zero |
| `5.` | **5** | point at the end (still typing) |
| `,5` | **0.5** | comma, no leading zero |
| `5,` | **5** | comma at the end |
| `0,5` | **0.5** | comma |
| `0.125` | **0.125** | three decimals after a zero: only one reading |
| `0,125` | **0.125** | the same with a comma |
| `1.50` | **1.5** | two decimals |
| `1.5000` | **1.5** | four decimals |
| `1234.500` | **1234.5** | four digits before: not a way to group |
| `12.500` | refused: ambiguous (12.5 or 12500) | 12.5 or 12500 |
| `123,456` | refused: ambiguous (123.456 or 123456) | 123.456 or 123456 |
| `-1.500` | refused: ambiguous (-1500 or -1.5) | -1.5 or -1500 |
| `007` | **7** | leading zeros |
| `.` | refused: not-a-number | a point alone |
| `1,234.5` | refused: grouping | English grouping |
| `1.234,5` | refused: grouping | German grouping |
| `1.234.567` | refused: grouping | two groups |
| `1'000` | refused: grouping | Swiss grouping |
| `١٬٥٠٠` | refused: grouping | Arabic thousands mark |
| `1٬500` | refused: grouping | Arabic thousands mark, Latin digits |
| `١٢٣` | **123** | Arabic-Indic digits |
| `۱۲۳` | **123** | Persian digits |
| `1٫5` | **1.5** | Latin digits, Arabic decimal mark |
| `١.٥` | **1.5** | Arabic-Indic digits, point |
| `١٫٥٠٠` | **1.5** | Arabic decimal mark is never a thousand |
| `١.٥٠٠` | refused: ambiguous (1.5 or 1500) | Arabic-Indic digits with a point: 1.5 or 1500 |
| `١2` | refused: mixed-digits | Arabic-Indic and Latin |
| `1۲` | refused: mixed-digits | Latin and Persian |
| `١۲` | refused: mixed-digits | Arabic-Indic and Persian |
| `１．５` | refused: not-a-number | full-width digits |
| `१२` | refused: not-a-number | Devanagari digits |
| `1e3` | refused: not-a-number | exponent |
| `5␠mg` | refused: not-a-number | a unit |
| `5mg` | refused: not-a-number | a unit, no space |
| `1/2` | refused: not-a-number | a fraction |
| `0x10` | refused: not-a-number | hexadecimal |
| `Infinity` | refused: not-a-number | a word |
| `NaN` | refused: not-a-number | a word |
| `1.5␠` | **1.5** | space at the end |
| `⟨U+2066⟩1.5⟨U+2069⟩` | **1.5** | copied from an Arabic screen, with direction marks |
| `⟨U+200F⟩١٫٥` | **1.5** | right-to-left mark in front |
| `123456789012345` | **123456789012345** | 15 digits |
| `1234567890123456` | refused: too-long | 16 digits cannot be held exactly |
| `0.1234567890123456789` | refused: too-long | 19 decimals |
| `0.100000000000000000000` | **0.1** | trailing zeros do not count |
| 999999… (60 characters) | refused: too-long | 60 digits |
| 100000… (401 characters) | refused: too-long | 401 characters |

Also held by tests: every value read prints back as the same number; `clinicalNumber` never
prints grouping, an exponent or a trailing zero; numbers, dates and counts come out in Latin
digits in all three languages with the device formatter made to answer in Arabic digits;
`parseClinicalNumber` agrees with `parseMeasureNumber` (`packages/shared/src/visits/units.ts`)
on that function's own test cases.

#### C. Web wiring package (`lang-p0-web`, 2026-12-23)

Ran on the Mac: production builds (`next build` + `next start`, Turbopack), `next dev`, a real
browser. Base: 673c265f. Translations: two hand-made catalogs of 41 strings (sign-in page and
shell), loaded through the real path and never committed. No real catalog exists yet, so most
text on every Arabic or German screen below is the English fallback.

**Setting unset, against the base**

| Check | Result |
|---|---|
| Stylesheets | 2, same names, same bytes |
| Pages as served (sign-in, home, admin, chart, intake form, new patient, patient dashboard, app, call, go, messages, not found) | 12 of 12 equal once the build id and one chunk name are replaced |
| Routes | one new, `/api/i18n/[file]`; it answers 404 while the setting is unset |
| Browser code | 660 of 661 modules the same. The one is the root `ClientLayout`: +7.6 KB before compression, because the provider it now imports brings the facade's message reader with it |
| Server code | 4,381 of 4,410 modules the same; 16 differ only in chunk names and module numbers, 4 are loader stubs, 8 are the layout and the pages edited here; 15 are new (the route, the provider, the facade, the loaders of the two empty catalogs) |
| Lookup calls in the build | 0 |
| Tests | web 3,172 pass (3,157 and 15 new), 631 skip, 0 fail; types: the one old error; shared 890 pass |

Compared module by module: Turbopack names a chunk after its content, so one new import renames
many files (415 files with the same name and other bytes; 133 and 146 only on one side).

**Setting on (`UI_LANGUAGES=en,ar,de`)**

| Check | Result |
|---|---|
| Lookup calls in the build | browser 4,490, server 4,346 |
| 90 requests at once, 40 rounds, three languages: an API route with a message, a server page, the sign-in page, the not-found page, a server action | 3,600 answers, each in the language asked for and carrying its own request's word (so no unfilled placeholder and no other request's text) |
| A client page after hydration, loaded while that run was going | 10 of 10 in the language asked for; console empty |
| Hostile `fl_lang` and `Accept-Language` values (39: other case, spaces, look-alike letters, markup, long values, object property names) | English each time, nothing from the value in the page. `fl_lang=ar` with a space after it and `%61r` arrive as exactly `ar` and give Arabic |
| Console on sign-in, home, chart, admin, intake form in three languages | production build: 0 messages in 15 loads. `next dev`: 0 messages in the 17 loads read |
| The check itself: catalog script blocked on purpose | caught: a hydration error, and the page falls back to English |
| `next dev` with the marker on | works, webpack and Turbopack |
| English inside an Arabic page (D10) | marked text without a translation is one left-to-right run and reads right (home page: all of it). Text the marker does not reach is not isolated: see the list below, rows 5 to 7 |

**Caching**

| What | Base | This branch |
|---|---|---|
| Sign-in, app, call, intake form, home, patient dashboard, admin, chart, go, messages, not found | headers not read; its build lists all eleven as per-request pages | `private, no-cache, no-store, max-age=0, must-revalidate`, setting unset and on, in each language |
| Static pages turned into per-request pages | 3 static routes, all icon files | none: the same 3. No page was static, so reading the cookie costs nothing new |
| `Vary` | not read | `rsc, next-router-…, Accept-Encoding`, setting unset and on. It names neither the cookie nor `Accept-Language`; that is safe only while pages stay `no-store` |
| Catalog script, right hash in the name | - | `public, max-age=31536000, immutable`; the same bytes whatever cookie is sent |
| Catalog script, another hash (a page from before a deploy) | - | today's catalog, `no-store` |
| Catalog script, English or setting unset | - | 404, `no-store` |
| Service worker | none in the web app | none |
| Next's data cache, `"use cache"`, `unstable_cache` | not used in `apps/web` (searched) | not used |

**Right to left, seen in Arabic** (1280 and 390 wide; pictures are with the lead, not in the
repository). No fixes here except row 11. This is input for Phase 2. What became of each row:
Phase 2, Web direction, at the end of this file.

| # | Where | What is seen | Where it comes from |
|---|---|---|---|
| 1 | Sign-in and every signed-out page; every select, radio group, tabs, accordion, slider, scroll area | Stays left to right inside the right-to-left page: labels at the left, the eye at the right, links in English order | Radix parts write `dir="ltr"` on themselves unless a `DirectionProvider` says otherwise. `components/ui/aurora-background.tsx` puts every signed-out page in a `ScrollArea`. Tried, not committed: the provider around the app; the sign-in page then mirrors (231 of 240 visible characters in right-to-left boxes, 15 before). Needs `@radix-ui/react-direction` in `apps/web/package.json` |
| 2 | Chart, latest vitals | **Number and unit swap.** `37.1 °C` shows as `C° 37.1`, `78 /min` as `min/ 78`, `124/80 mmHg` as `mmHg 124/80`, `176 cm` as `cm 176`, `81.5 kg` as `kg 81.5`. `98%` and `124/80` themselves read right | Value and unit are plain text in a right-to-left box: `components/patient-chart/visits/LatestVitalsCard.tsx`, `visitsHelpers.ts`. Each value with its unit needs to be one isolated left-to-right run |
| 3 | Chart, BMI line | `BMI (worked out): 26.3 kg/m² · visit of Dec 19, 2026` shows as `kg/m² · visit of Dec 19, 2026 26.3 BMI (worked out):`. The number sits beside the year, away from its unit | the same files |
| 4 | Chart header | Initials `M.Q.` show as `.M.Q` | a value that is not isolated (file not confirmed) |
| 5 | Chart lists, admin setup list | The full stop of an English sentence moves to its front: `.No problems recorded`, `.Staff and patients see it in the app, in emails and in the bots` | Text the marker does not reach (`packages/shared/src/clinical/chart.ts`, `apps/web/lib/admin/setupChecklist.ts`). Marked text beside it reads right (`No vitals recorded.`) |
| 6 | Admin, setup list | `1 of 9 done. Steps tick themselves…` shows as `.of 9 done. Steps tick themselves … done 1`: the count moves to the far end | `components/adminDashboard/setup-checklist/SetupChecklistView.tsx`: a template string; needs a hand mark with a count |
| 7 | Sign-in | `Do not have an account?` stays English; once the page mirrors (row 1) it shows as `?Do not have an account` | `app/auth/login/page.tsx`: words around an element, left by the marker; needs a hand mark |
| 8 | Home | The arrows on the cards still point right | `components/home/Home.tsx` (`ArrowRight`) |
| 9 | Intake form, phone | The country code reads `+972` only because Radix holds the select left to right. With row 1 fixed it shows `972+` | `components/form/PhoneFormField.tsx`: code and number need `dir="ltr"` |
| 10 | Intake form | The form has its own language tabs (the patient languages) and stays in its own language on an Arabic page: two language choices on one screen | `components/telegram-patient/container/intake-form/`; Phase 1 decides which choice leads |
| 11 | Sign-in | The language menu, first placed at the top corner, sat on the nav's menu button | fixed in this package: bottom corner, on the side where text starts |

Reads right: the record number (`Record no. 000001`), dates (`Dec 22, 2026, 4:00 AM`),
`Paracetamol 1 g as needed`, counts such as `(1)`, progress bars (they fill from the right), the
bottom navigation and the top buttons (mirrored). No sideways scrolling at either width.

Not seen: a dose, a date or a drug name inside Arabic text (the hand catalog has no chart text
and the seeded medicines are English); a phone number on a chart; dialogs, slide-in panels,
pop-ups, tables, print.

**Known gaps of this package**

- If the catalog script fails to load, the page still opens with `lang` and `dir` set, in
  English, with one hydration error in the console.
- The catalog script is served at `/api/i18n/<lang>.<hash>.js`, not `/i18n/…` as `contract.md`
  says: the proxy lets `/api/` through without a session and is not this package's file.
- The picker is on the sign-in page only. Signed-in screens get it with the shell (Phase 2).
- `apps/web/app/verify-auth/page.tsx` (a page title) and the three legal pages are not wired:
  the marker marks nothing in them (two strings in `components/legal/LegalDocumentView.tsx`
  are left for a hand mark). `oidc/login` and `auth/login` are browser pages, so the marker
  handles them.
- `next dev` (Next 16.5) writes an untracked `apps/web/AGENTS.md` on every start.

#### B. Tool and review files (`lang-p0-tools`, 2026-12-23)

Everything below ran on the Mac. No app was built or started. Base: 673c265f.

**Checks**

| Check | Command | Base | After 0B |
|---|---|---|---|
| Shared tests | `cd packages/shared && bun test src` | 890 pass, 0 fail, 59 files | 956 pass, 0 fail, 61 files (3.8 s) |
| The tool | `node packages/shared/i18n-tools/cli.cjs check` | (no tool) | passes: 4,740 English texts, 4,716 rows per language |
| Docs references | `node apps/docs/scripts/code-refs.mjs` | passes | passes (1,959 references) |
| Web, phone and CLI suites | | | not run: no app file changed, and only the shared package is installed in this worktree |

New tests: `packages/shared/src/i18n/review/tool.test.ts` (62, on a made-up repository) and
`packages/shared/src/i18n/catalogs/source.test.ts` (4, on this repository).

**What `extract` finds** (next to 0A's table above and `recon.md` R8)

| | Web | Phone | Both |
|---|---|---|---|
| Files read by the marker | 1,261 | 696 (with `apps/mobile/App.tsx`) | |
| Files with marks | 378 | 265 | |
| Marks | 4,572 | 2,987 | 7,559 |
| Distinct English texts | 3,159 | 2,146 | 4,609 once merged; 696 are in both apps |
| Left for a hand mark | 402 | 210 | 612 |

- Hand marks: 12 (the month names, context `month`). No `t`, `plural` or `<T>` in the apps yet.
- Patient tables: 30 files read, 191 English texts, 185 distinct; 119 of them are in no screen.
  5 values were not read: 4 in `packages/shared/src/legal-content/templates/patient.ts`, 1 in
  `apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts` (not a plain
  string, template or function). The patient portal's text files are still empty on this branch.
- All together: 4,740 English texts, 22,340 words. 24 have nothing to translate (units,
  `iOS`, `Android`, `Telegram`, `YYYY-MM-DD`, `Firstline {displayVersion}` ...) and get no row.
- Near duplicates (the same words, other case, spacing or punctuation): 245 groups holding 528
  texts, so 283 rows are translated and read once more than needed. Examples: "Save draft" /
  "Save Draft" / "save draft"; "Draft" / "DRAFT" / " (draft)"; "Next" / "next".
- `extract` takes about 3 seconds.

**Who reads a text, and how much it matters** (4,716 texts to translate)

| Audience | Texts | Words | Of them safety |
|---|---|---|---|
| patient | 240 | 1,660 | 118 |
| clinical | 2,609 | 11,552 | 795 |
| admin | 1,138 | 5,505 | 190 |
| it | 729 | 3,623 | 50 |
| all | 4,716 | 22,340 | 1,153 |

- The first file (`--only patient,safety`): 1,275 texts, 7,383 words. Patient texts alone: 240.
- Safety texts by reason (a text can have several): anesthesia 383, sign-in 335, medication
  289, key term 180, deleting 137, clinical list 55, order 42, dose 27, allergy 16, consent 4.
- The rules are in `contract.md` → Audience of a string. They are word and path rules: a
  text can be classed too high ("Sort order" is an `order` text). None was read one by one.

**The ratchet (D6)**, on a scratch copy of the source trees:

| Step | Result |
|---|---|
| `status --strict` on the copy | "the list of texts is up to date with the code", exit 0 |
| One `<p>` with a new sentence added to `apps/web/app/not-found.tsx` | |
| `status --strict` | "OUT OF DATE: the code holds 1 texts that are not in the list", names the text and its file and line, exit 1 |
| `I18N_ROOT=<copy> bun test src/i18n/catalogs` | 1 fail ("source.jsonl equals a fresh extract", shows the text), 3 pass |
| `extract` on the copy | 1 text added; 1 row added to each review file, state `new` |
| The same test again | 4 pass |

A text that only moved to another line or file does not make the list stale (a test holds that).

**A real spreadsheet (T6)**

On a scratch copy, 184 Arabic texts of the patient tables were taken as drafts
(`extract --take-table-texts`) and 10 German drafts were imported, so the files held Arabic,
umlauts and typographic quotes. `export <lang> --only patient,safety` wrote 1,275 rows per
language. LibreOffice Calc 7.4.7.2 opened each file and saved it:

| Saved as | Arabic | German |
|---|---|---|
| CSV, defaults (every text cell quoted, byte order mark kept) | 1,275 rows, 0 taken, 0 refused, review file the same bytes | the same |
| CSV, UTF-8 chosen (no byte order mark) | the same | the same |
| `.xlsx`, that opened and saved as CSV with semicolons | the same | the same |
| CSV, opened with "detect special numbers" on | the same | the same |
| CSV in Windows-1252 | the whole file refused: "not saved as Unicode" | the same |
| The semicolon file with two rows changed by a script (text, `Reviewed`, a name, `12/23/2026`) | exactly those 2 rows taken, now `reviewed` | the same, from the default file |

- The first run found a fault in the tool: a table text that began with a line break came
  back as an edit. Translations are now stored trimmed and composed; a test holds it.
- Numbers 15.3 is installed. Its first start shows a "What's New" screen whose only button also
  accepts the licence, so it was closed without clicking. Nothing was run in it.
- Not run: Excel, Google Sheets. The space put in front of a cell that starts with `=`, `+`,
  `-` or `@` was not seen working in Excel. Nobody looked at the Arabic on a screen: "intact"
  means the bytes came back the same.

**What a spreadsheet or a reviewer can do to a file**: the table in
`packages/shared/src/i18n/review/README.md`. Each row of it is a test in `tool.test.ts`.

**Broken on purpose** (`breaks.cjs`: one change to the tool, the tool's tests, the file put back)

| Break | Tests that fail |
|---|---|
| A translation may drop a value of the English | 2: "a placeholder dropped, renamed or hidden by an apostrophe"; `check` "a review file edited by hand" |
| A reviewed row may be replaced by an unmarked text | 1: "a reviewed row is never replaced by a text without a review mark" |
| A never-translate term may be translated | 2: "a never-translate term translated ..."; "Telegram in Arabic letters ..." |
| A plural form may lose its number sign | 1: "a plural form: a broken one is refused ..." |
| A plural is written with a form missing | 3: "Arabic plural: six rows in, one message out ..." and two more |
| A translation that does not parse is taken | 2 |
| The list of texts is never stale | 1: "a new English text in the code makes the list stale until extract is rerun" |
| A changed English text does not carry the old translation | 1: "the old row leaves, the new row is new with the old translation as `previous`" |
| Rows whose text is gone are dropped with their translation | 1: the same test |
| Only commas separate cells | 2: the semicolon file, the UTF-16 tab file |
| A file in an old code page is read anyway | 1 |
| A row pasted twice with two texts: the first wins | 1 |
| An unknown status word counts as no mark | 1 |
| The unit `in` is found in any sentence | 3 |
| A catalog may differ from the review file | 1: `check` "a catalog edited by hand" |
| The marker on and off comparison ignores the text | 1 (0 at first: the test now also covers attributes and calls) |
| A formula-like cell is written as it is | 3 |
| The ids are the same in both languages | 3: "the Arabic file given as German ..." |

The five the package asked for, as a person would meet them:

| Done to the files | Caught by |
|---|---|
| A translation drops `{unit}` | `import`: "{unit} of the English is missing", row not taken. Typed into `de.csv` by hand: `check` fails with the same line |
| A reviewed row's English changes in the code | the ratchet test fails; `extract` moves the row to `de.gone.csv`, the new text is `new` with the old translation in `previous` |
| `Telegram` or `mg` translated | `import`: `"Telegram" must stay as written (never translated)`; by hand: `check` fails |
| An older copy of the file overwrites a reviewed row | `import`: "the row is reviewed in the repository ... The reviewed text was kept" |
| A plural form with a broken brace, or without `#` | `import`: "does not parse as a message", "the number sign # is missing" |

**The marker on and off**: every file the marker changes was compared with its unmarked self
(`english.compareApps(root, 1)`): 643 files, 7,559 marks, 0 differ. The test does every eighth.

**How noisy is the glossary report?** No Arabic or German draft exists yet, so it was read on
the 184 Arabic texts of the patient tables: 130 hold a glossary term, 209 uses of a term, 46
reported (22%). Read by term: 14 point at a real difference (10 times "clinician" written as
"doctor"; "Date of Birth" as "age"; "Submit" as a verb form; "No Preference" as "no"); 13 are
another meaning of the English word ("Open" and "Ready" as states against the verb and the
everyday word); 13 are another form of the word (a verb where the glossary has the noun:
Send, Cancelled, Denied); 6 were not judged. So about one in three is worth a look. German
was not measured. It stays a report.

The same texts break a rule that is reported, not refused: 11 notes, a never-translate term
written in Arabic letters (`Telegram` 9 times, `SMS` once, `OpenEMR` once). Five English texts have two Arabic texts in different
tables (City, Close, Country, Date of Birth, Name).

**Commands**

| To | Run |
|---|---|
| Refresh the lists after a merge of `main` | `node packages/shared/i18n-tools/cli.cjs extract`, then `check`, then commit the changed files under `packages/shared/src/i18n/catalogs/` and `packages/shared/src/i18n/review/` |
| See where things stand | `node packages/shared/i18n-tools/cli.cjs status` |
| Make the first file for a native speaker | `node packages/shared/i18n-tools/cli.cjs export ar --only patient,safety --out ~/Desktop/firstline-ar.csv` |
| Take a reviewed file back in | `node packages/shared/i18n-tools/cli.cjs import ar ~/Downloads/firstline-ar.csv --reviewer "A. B."`, then `check`, then commit |

Not checked: Numbers, Excel, Google Sheets; a reviewer's real file; `source.jsonl` after a
real merge of `main` (the union merge can leave a text twice until `extract` is rerun: `check`
says so); whether the classes are right text by text; the web, phone and CLI suites.

#### D. Phone wiring package (`lang-p0-phone`, 2026-12-23)

**Nothing here was seen on a simulator or a device.** Ran on the Mac: jest, `tsc`, eslint,
`rock bundle` (JS only, unminified, iOS and Android). Base: 0cf26d15. T1 and T2 stay open.
Translations: two hand-made catalogs of 20 strings, used through jest only and never
committed. The real catalogs are empty, so nearly all text on the Arabic and German
renders below is the English fallback.

**The picker has never been offered by a real server.** The phone takes the offered
languages from the organization profile, field `uiLanguages`, which no server sends and
the phone's own profile reader would drop (`contract.md` → Phone specifics lists the three
places). Every test that shows the picker puts the field into a stand-in profile.

**Tests**

| Check | Base | This branch |
|---|---|---|
| Phone jest, suites | 198, 2 failing | 207, the same 2 failing (`__tests__/App.test.tsx`, `SharedComponents.test.tsx`) |
| Phone jest, tests | 2,019: 2,016 pass, 3 fail | 2,173: 2,170 pass, the same 3 fail |
| New | - | 9 files, 154 tests, all in `apps/mobile/src/i18n/__tests__/` |
| Phone types (`tsc --noEmit`) | 0 errors | 0 errors |
| eslint | - | new files: 0 problems. `App.tsx` 1 warning and `SettingsSheet.tsx` 13 warnings, before and after |
| Shared (`bun test src`) | 890 pass | 890 pass |
| Existing tests changed | - | none |

- `__tests__/App.test.tsx` cannot load `App.tsx` on the base either (jest fails to parse a
  dependency). So the two lines added to `App.tsx` are held by a test that reads the file
  (`store.test.ts` → "App.tsx") and by the bundles, not by drawing the app.
- Break on purpose: 15 changes, one at a time (the start call taken out of `App.tsx`, the
  stored choice ignored, the device's language stored as a choice, a silent server counted as
  offering everything, the notice at every start, `forceRTL` not called, the row loaded in
  every build, and eight more). 15 of 15 made at least one test fail.

**Setting unset, against the base** (iOS and Android, compared module by module)

| Check | iOS | Android |
|---|---|---|
| Bundle | 26,270,103 → 26,332,200 bytes | 26,315,637 → 26,377,734 bytes |
| Growth | 62,097 bytes | 62,097 bytes |
| Modules with the same number and the same bytes | 5,371 of 5,373 | 5,385 of 5,387 |
| Changed | 2: `App.tsx` (+497 bytes), `SettingsSheet.tsx` (+163 bytes) | the same 2 |
| New | 18 | the same 18 |
| Only in the base | 0 | 0 |
| Code around the modules (loader, start-up) | same bytes | same bytes |
| Lookup calls (`__t`, `__tx`) | 0 | 0 |
| Lines that name the lookup module | 0 | 0 |

- The 18 new modules: the nine files of `apps/mobile/src/i18n/`, six of the facade
  (`core`, `engine`, `index`, `numbers`, `dates`, `pluralRules`), the two catalogs and
  `status.json`. The growth is exactly their bytes plus the two changes.
- So the bundle is no longer the base's byte for byte (T5 said "the same bytes" for 0A).
  It differs by these modules and nothing else.
- In this bundle the probe that tells the build apart holds plain text
  (`children: "Language"`), so the app answers "English only": no storage key of the
  feature is written, the row is not loaded, `I18nManager` is not called on a phone that
  never asked.

**Setting on (`UI_LANGUAGES=en,ar,de`)**

| Check | iOS | Android |
|---|---|---|
| `rock bundle` | builds, 26,401,711 bytes | builds, 26,447,245 bytes |
| Lookup calls | 2,915 `__t` and 77 `__tx` | 2,915 and 77 |
| The probe | `children: (0, _auto.__t)("Language")` | the same |
| The notice and the row's label | marked by the marker, no hand mark | the same |

- Android had not been bundled with the marker on before. Same counts as iOS; the two
  bundles differ in platform files only (81 modules changed, 41 and 55 on one side).
- 0A counted 2,988 on iOS (2,911 and 77) with the same pattern. The 4 more are this
  package's own texts: the probe, the row's label, the two lines of the notice.
- The whole phone jest under the real marker (a jest transform kept outside the repo, every
  app source file marked as the build marks it, no catalog): 202 of 206 suites pass. The 4
  are the base's 2 and 2 of this package's own suites, which assert the answer of an
  unmarked build. So all 196 suites that pass on the base pass with the marks in place.

**Start order**

| Claim | Held by |
|---|---|
| `startLanguage()` is called while `App.tsx` loads, after the imports, before any other statement that runs and before any component | `store.test.ts` → "App.tsx" (reads the file's syntax tree) |
| It is done when it returns: nothing awaited, no `fetch`, catalog in place | `store.test.ts` → "is done when the call returns" |
| A screen drawn right after is Arabic from its first frame; no frame is English | `firstScreen.test.tsx` (collects every frame) |
| The plural forms are right at once on an engine without `Intl.PluralRules` and `Intl.Locale` | `firstScreen.test.tsx` (both taken away before the start) |
| The device is asked for its language only when more than English is offered and no usable choice is stored | `store.test.ts` → "asks the device only when its answer can matter" |
| The direction is settled in an effect, after the first screen | `store.test.ts` → "settles the direction in an effect" |

**Direction: every case** (`direction.test.ts`; "started" is `I18nManager.isRTL` of this run)

| When | Language | Started | Asked before | React Native is told | Notice | What the person sees |
|---|---|---|---|---|---|---|
| start | English or German | left to right | never | left to right | no | first start; nothing changes |
| start | English or German | left to right | left to right | nothing | no | the usual start |
| start | Arabic | right to left | right to left | nothing | no | Arabic, mirrored |
| start | Arabic | left to right | never | right to left | yes | first start on an Arabic phone: Arabic text, layout not yet mirrored |
| start | Arabic | right to left | never | right to left | no | a phone that mirrors by itself: already right |
| start | Arabic | left to right | right to left | right to left | no | the wish did not hold (app killed too early): asked again, quietly |
| start | English or German | right to left | never | left to right | yes | a phone that mirrors by itself, app not in Arabic: mirrored once |
| start | English or German | right to left | right to left | left to right | yes | Arabic was chosen and is no longer offered here: still mirrored once |
| start | English or German | right to left | left to right | left to right | no | the wish did not hold: asked again, quietly |
| start | Arabic | left to right | left to right | right to left | yes | Arabic came from the device after English ran |
| pick | Arabic | left to right | any | right to left | yes | Arabic text now, mirrored after reopening |
| pick | English or German | right to left | any | left to right | yes | new text now, still mirrored until reopened |
| pick | German or English | left to right | left to right | left to right | no (the picker shows its own) | new text on screens drawn from now on |
| pick | English | left to right | right to left | left to right | no | Arabic picked, then English again before reopening: the wish is taken back |
| pick | Arabic | right to left | left to right | right to left | no | English picked, then Arabic again before reopening: stays mirrored |

- All 24 combinations of a build with languages are run against three rules; an
  English-only build is run separately (never touches a phone that never asked).
- Stories played against a model of React Native 0.84's rule, per platform: Arabic and
  back; a pick undone before reopening; first start with the device in Arabic; the phone in
  Arabic and the app in English; the app killed before the wish was written; a platform
  that never follows the switches (one notice, then none); an English-only build after one
  with Arabic.
- After any pick the person is told to close and reopen, also from English to German:
  screens that are already open keep their old text until they draw again.

**What React Native does by itself** (read in `node_modules/react-native` 0.84, not run)

| | iOS | Android |
|---|---|---|
| Right to left when | forced, or allowed and the language the app runs in is right to left (`React/Modules/RCTI18nUtil.m`) | the manifest supports it (ours does) and it is forced, or allowed and the "device language" check says so (`modules/i18nmanager/I18nUtil.kt`) |
| That check | the app's own preferred language. The app declares English only, so by itself it stays left to right on an Arabic iPhone | reads the first of all locales the system has (`Locale.getAvailableLocales()[0]`), not the phone's language. What it answers on a real phone is not known |
| Where the switches are kept | `NSUserDefaults` | shared preferences, written with `apply()` (in the background) |
| When they are read | at app start; `I18nManager.isRTL` is fixed for the run | the same |
| Left and right style values in right to left | swapped (`doLeftAndRightSwapInRTL`, on by default) | the same |

**Storage** (MMKV, the app's one store, through `apps/mobile/src/utils/mmkv.ts`)

| Key | Value | Written |
|---|---|---|
| `ui_language` | `en`, `ar` or `de` | when the person picks a language; never at start |
| `ui_direction_asked` | `rtl` or `ltr` | when the app asks React Native for a direction; removed by an English-only build that finds it |

- `store.test.ts` records every read and write of a run of all cases: only these two keys.
  Nothing of the feature touches the sync queue, the database key, tokens or sessions.
- What clears what today (read): sign-out calls `TokenStorage.clearAll()`, which removes
  the tokens and the stored user by name; an account switch works on database files;
  leaving the demo removes the demo's own keys, the server choice and the local database. None empties the store, none names the two keys.
  `keepsChoice.test.ts` fails when that changes.
- So the choice is per phone: the next person to sign in on the phone finds the last
  person's language. Both keys hold a language code or a direction, nothing about a person.

**Rendered in Arabic and German** (jest under the real marker, hand catalogs; the texts
as drawn, with the facade's isolates made visible)

| Screen | English | German | Arabic |
|---|---|---|---|
| Settings sheet, 53 texts | as on the base; no isolate except around the language names | 10 texts German, the rest plain English, no isolate | 10 texts Arabic; 28 English texts each one left-to-right run; 8 English texts and 2 times not isolated; 5 are the language row |
| Language row | `Language`, then `English`, `العربية`, `Deutsch`, each in its own isolate, each draft with its note in its own language | `Sprache`, the same names | `اللغة`, the same names |
| A value in a translated sentence | `Asia/Amman · Tap to edit` | `Asia/Amman · Zum Bearbeiten tippen` | the value held left to right: `⟦LRI⟧Asia/Amman⟦PDI⟧ · اضغط للتعديل` |
| Anesthesia case screen, 22 texts | as on the base | 2 texts German | 2 Arabic, 9 isolated English, 11 not isolated |

Texts the marker does not reach, so they are bare English inside an Arabic screen (input for
Phase 2 and 3, no fixes here):

- Settings: the options of the two card choices (`Tabs`, `Classic tab navigation`,
  `Dashboard`, `Summary cards with sheets`, `Metric`, `US`, `kg, cm, °C`, `lb, ft/in, °F`):
  option lists built as data. The times `22:00` and `07:00` are values and stay as they are.
- Anesthesia case: `Beta. Not yet reviewed by an anesthesiologist.`, the tab names (`During`,
  `Now`, `Page`, `Summary`), the line about whose name entries carry, `N/A · Tibial nail`,
  `Allergies: not recorded`, `Spinal · not started`, `NEXT: Anesthesia start`: text made in
  code or in the shared package.
- `Firstline v1.4.2 (87)` is drawn as a run inside a run. Harmless; it reads the same.

**For Phase 2: what needs a hand pass when the phone's screens are mirrored**

Counted from the source as written (696 files: `apps/mobile/src` without tests and without
`src/i18n`, plus `App.tsx`). Counts are matches of a pattern, not a judgement.

| Theme | Count | Where most of it is |
|---|---|---|
| Gestures that move sideways | 1 `PanResponder`, 9 gesture-handler gestures in 4 files, 7 uses of `translationX`/`velocityX`/`dx` in 3 files | `src/components/ui/Drawer.tsx`, `src/components/ui/FullScreenMediaViewer.tsx`, `src/screens/messages/threads/ThreadDetailScreenView.tsx` (a swipe to the right), `src/components/NavigationBar.tsx`, `src/components/patient-chart/messaging/components/InlineAudioPlayer.tsx` (scrubber: stays left to right) |
| `translateX` | 28 in 7 files | `FullScreenMediaViewer.tsx` (12), `ThreadDetailScreenView.tsx` (6), `src/components/ui/AnimatedGradientBackground.tsx` (4), `Drawer.tsx` (2) |
| Sideways lists | 22 `horizontal` in 18 files; 1 paging list; 9 scroll positions set by x in 6 files; 4 `inverted` in 1 file | `FullScreenMediaViewer.tsx`, `src/components/admin/AdminDashboardView.tsx` (3 by x), `src/components/patient-chart/anesthesia/PageView.tsx`, `src/components/patient-chart/notes/NotesView.tsx`, `src/components/patient-chart/messaging/components/MessageList.tsx` (inverted) |
| Bottom sheets | 49 uses of the shared `BottomSheet` in 45 files; 9 files import `@gorhom/bottom-sheet` directly | `src/components/BottomSheet.tsx` (8 left/right values), `src/components/form/FormLayout.tsx`, `src/components/form/SheetFollower.tsx` |
| Modals and slide-ins | 33 `Modal` in 29 files; 23 slide animations in 19 files | `src/components/admin/sections/missions/MissionsView.tsx`, `src/components/form/SelectField.tsx`, `Drawer.tsx` |
| Number pads | own pad: 7 uses in 4 files; system number keyboards: 14 in 11 files | `src/components/patient-chart/anesthesia/parts.tsx` (the pad, `Keypad`), `DosePanel.tsx`, `RoundPanel.tsx`, `FluidNotePanels.tsx`, `ControlledDrugPanel.tsx`; `src/screens/user-profile/components/TotpManagementSheet.tsx`. A pad never mirrors (README → Edge cases) |
| Charts and drawings | `react-native-svg` in 8 files; 9 shapes placed by x in 5 files | `src/components/patient-chart/anesthesia/VitalsMarks.tsx` (5), `PageView.tsx`, `NowView.tsx` |
| Anesthesia record | 48 files; 4 left/right or absolute positions (all in `PageView.tsx`); 13 sideways scroll or x positions in 4 files | `PageView.tsx` (time runs across in columns), `VitalsMarks.tsx`, `KeyboardForm.tsx`, `RoundPanel.tsx`. A time axis never mirrors |
| Absolute positions | 63 in 42 files | `NavigationBar.tsx` (6), `FullScreenMediaViewer.tsx` (5), `src/components/patient-chart/video-call/components/CallStage.tsx` (3), `src/components/ui/Tabs.tsx` (3) |
| `left:` and `right:` values | 201 in 73 files | `src/screens/user-profile/ProfileScreenView.tsx` (12), `BottomSheet.tsx` (8), `Drawer.tsx` (8), `FullScreenMediaViewer.tsx` (8). React Native swaps these by itself; each needs a look at whether the swap is wanted |
| Physical margins, paddings | 187 in 100 files (logical ones: 1) | `ThreadDetailScreenView.tsx` (8), `ProfileScreenView.tsx` (7), `SelectField.tsx` (5), `src/components/form/TextInputField.tsx` (5). Also swapped by React Native |
| Physical borders and corners | 52 in 24 files | `src/components/messages/UserSearchInput.tsx`, `src/components/patient-chart/anesthesia/LimitCheck.tsx`, `PageView.tsx` |
| `textAlign` left or right | 11 in 10 files | `src/components/patient-chart/video-call/components/CaptionStrip.tsx` (2) |
| Rows | 882 `flexDirection: 'row'` in 227 files; 0 `row-reverse` | reversed by React Native itself; nothing to edit, everything to look at |
| Rotations and `scaleX` | 10 in 9 files | `Tabs.tsx`, `src/components/admin/AdminAccordion.tsx`, `src/components/form/RadioCardSelector.tsx` |
| Icons that point | 79 uses of 9 icons in 59 files: `ExternalLink` 23, `ChevronRight` 15, `Send` 14, `ChevronLeft` 13, `ArrowRight` 5, `LogOut` 4, `ArrowLeft` 2, `TrendingUp` 2, `Undo2` 1 | `src/screens/user-profile/components/SyncStatusSheet.tsx` (5), `FullScreenMediaViewer.tsx` (3), `src/screens/signup/components/StepNavigationBar.tsx` (3) |
| Arrows typed as characters | 13 in 9 files | `src/components/DataSettingsOnboardingSheet.tsx`, `src/components/patient-chart/visits/visitsLogic.ts` |
| The app reads `I18nManager` | 0 files outside `src/i18n` | nothing in the app knows about direction today |

Not counted: the native screens (call screen, lock screen, share sheet), the tablet layout as
its own case, fonts, text inputs (which side typed text starts on).

**The first simulator pass must check** (iOS and Android each; none of it is known yet)

1. T1: pick Arabic, close, reopen. Is `I18nManager.isRTL` true, is the layout mirrored, are
   left and right style values swapped? Is there no second notice?
2. Back to English, close, reopen: left to right again.
3. Swipe the app away within a second of the pick. Does the direction hold at the next
   start? If not, is it right one start later without a notice? (Android writes with
   `apply()`.)
4. A cold start with Arabic stored: record the screen. No English frame, no left-to-right
   frame once mirrored, on the lock screen and the first signed-in screen.
5. A cold start of a build with languages and no stored choice: `startLanguage()` reads
   the device's language while `App.tsx` loads (`Settings` on iOS, `I18nManager` constants on
   Android). `App.tsx` notes that a native call at that point crashed once under the new
   architecture. Does the app start?
6. Phone set to Arabic, app in English, build with languages: left to right from the first
   start on iOS? On Android, is the first start mirrored (what does the "device language"
   check answer on a real phone)?
7. Phone set to Arabic, **English-only build**, Android: the same layout as a build of
   `main` on that phone. This package changes nothing there; the check is that it is so.
8. The notice: an alert with Arabic text on a phone set to English, and the reverse. Is it
   readable, and on which side are the buttons?
9. The language row in Settings: three cards, draft notes, light and dark, a small phone.
10. T2: the `Intl` probe of 0A on Android's engine (plural rules, `Intl.Locale`, `ar-SA`
    dates).
11. Start time with real catalogs in the bundle (they are read while `App.tsx` loads).
12. Sign out, switch account, switch server, leave the demo: the language stays. A server
    that offers English only while Arabic is in use: English, mirrored once, the notice.
13. The two native builds get `UI_LANGUAGES` (`contract.md` → Phone specifics → Builds):
    count the lookup calls in the bundle each build made.

Added by the package that lets the phone learn the offered languages (→ Phase 2). With it
the picker can appear for the first time, so these come before 1 to 12:

14. T12 and T13 first. Build once with `UI_LANGUAGES=en,ar,de` and once without, on each
    platform, without cleaning in between. In the app's bundle, `buildLanguages` holds
    `"en,ar,de"` or `"en"`, and the text `__FIRSTLINE_UI_LANGUAGES__` is nowhere. A Debug
    build on iOS embeds a bundle too; with the dev server running, the dev server's own
    environment decides instead.
15. Does `android/app/build.gradle` still load with its new last block? If Gradle stops
    there, remove the block and clean between builds.
16. A build with languages against a server with `UI_LANGUAGES=en,ar,de`: sign in, open
    Settings. Is the Language row there, after Units? Against a server with the setting
    unset: no row, and Settings looks as on `main`.
17. A fresh install, never connected: English, no row. Connect to the server: does the row
    appear without a restart (the profile is fetched at start and when the app comes to the
    front, at most once a minute)?
18. A phone set to Arabic, fresh install, build with languages: the first start is English.
    After the profile arrived, the next start is Arabic text in a left-to-right layout with
    the notice, and the start after that is mirrored. Is that acceptable, or should the
    profile be awaited once on first start?
19. Arabic in use, then the server's setting changed to `en,de`: the next time the app comes
    to the front (a profile older than a minute is fetched again) the row lists English and
    German and the texts stay Arabic; after a restart the app is English, mirrored once,
    with the notice. Set the server back: Arabic returns one start after the fetch.
20. Settings → Server, to a server that offers nothing: the row goes at once. Back: it
    returns at once from the cached profile, also in flight mode.
21. A build made with `en,de` against a server offering three: the row shows English and
    German only.
22. An English-only build against a server offering three, on a phone that never ran a
    build with languages: no row, and the same layout as a build of `main`.
23. A patient stored as German on a server with `PATIENT_DRAFT_LANGUAGES=German`: where the
    phone shows or uses a patient's language (patient information, the bulk and single
    patient forms, the Telegram link code, the language sheet), is it German? With the
    setting unset on the server and after the next profile fetch: English, and German is
    not in the menus. This needs no build with languages.

**Known gaps of this package**

Closed since by `lang-p2-phone-offer` (→ Phase 2): the first, the third and the fourth of
this list.

- No server sends `uiLanguages`, and the phone's profile reader drops it: the picker cannot
  appear yet (above).
- The picker is in Settings only. Before sign-in the device's language decides, and before
  a server's profile is cached everything is English. On an Arabic phone the first start
  after the profile arrives is Arabic text in a left-to-right layout with the notice.
- A build with marks carries all three catalogs and cannot tell which languages its
  `UI_LANGUAGES` named; among the three the server decides.
- The catalogs are in an English-only bundle too.
- The app does not restart itself; the person closes and reopens it.
- After a pick, screens already open keep their text until they draw again.
- English wording added: `Language`, `Close and reopen the app`,
  `The change of language is complete after that.`
- Tried against `feat/languages` at 6447c664 (a local merge, not committed, taken back):
  only `log.md` and `testing.md` conflict, both sides having added text at the same place.
  On the merged tree the phone's `src/i18n` tests pass and shared is 955 pass, 1 fail:
  `source.jsonl equals a fresh extract` names the two lines of the notice. `extract
  --dry-run` reports 2 texts added and nothing gone; it files both under "clinical".

### Phase 1

#### A. German on the patient side (`lang-p1-patient-german`, 2026-12-23)

Base: `feat/languages` at 0cf26d15. Every German text is a machine draft. No native speaker
has read any of it.

**What was built**

- German has an entry in 23 of the 25 patient tables (202 texts). Not touched: the message
  translation route and the patient portal's notices (other owners).
- A patient is served in German only while the server setting `PATIENT_DRAFT_LANGUAGES` lists
  it (`German` or `de`). The setting is read on the server. The browser learns it from one
  field of the organization profile, present only when a draft language is on.
- `PATIENT_LANGUAGES` and `LanguagesList` still hold the eight languages. German is in
  `ALL_PATIENT_LANGUAGES`, the `Languages` enum and the `PatientLanguage` type. Menus ask
  `offeredPatientLanguages()` or `offeredLanguagesList()`. This differs from step 1 of the
  phase file, which says to add German to `PATIENT_LANGUAGES`: see "Open" below.

**Counts**

| Check | Base | After |
|---|---|---|
| Shared tests (`bun test src`) | 890 pass, 0 fail | 933 pass, 0 fail |
| Web tests (`bun test`) | 3172 pass, 631 skip, 0 fail | 3201 pass, 631 skip, 0 fail |
| Web types | 1 error (`scripts/migrate-license-keys.ts`) | the same 1 error |
| German texts against English, by script | | 23 tables, 203 English, 202 German, 0 placeholder problems |
| `code-refs` | | all resolve |

The one English text without a German partner is the speech tag list (`LANGUAGE_TO_BCP47`),
left as it was: see "Open".

**How German could reach a patient with the setting unset, and what happens**

The rule in every row: the patient gets English, and the stored value is not changed.

| Way in | What the patient gets (unset) | Stored value | Held by |
|---|---|---|---|
| `patients.language` is "German" (imported, typed by staff, or set while the setting was on) | English on every page and in every bot text | kept as "German" | `apps/web/lib/patientDraftLanguages.test.ts` ("a stored German"), `packages/shared/src/org/germanPatientLanguage.test.ts` |
| Other spellings in the record: "german", "GERMAN", " German " | English | kept | same |
| The tag "de" in the record | English. With the setting on, the reader that takes two-letter tags reads it as German, as it reads "ar" as Arabic | kept | same |
| A link with `?lang=German` (prescription page, privacy page, legal documents) | English | nothing stored | web test ("setting unset"), the page compare below |
| A German choice kept in the browser from the time the setting was on | English. The menu shows eight languages | the browser keeps its value | web test ("a German choice kept in the browser"), seen in a browser |
| The browser's or the device's own language is German | English: no patient page reads it | nothing stored | web test ("no patient page reads the device's or the browser's language"), pages fetched with `Accept-Language: de` |
| A bot user whose Telegram language is German (the bot asks the web for a new thread in "German") | English | the thread is stored as English, because the value was a guess by the app, not a choice | web test ("the menus and lists that may offer German ask the switch") |
| A FHIR import carrying `de` | English | stored as "German" (as before this work), exported again as `de` | web test ("a FHIR import carrying de") |
| Staff picks a language for a patient (chart, link code card, bulk upload) | the menus list eight languages; a file row saying "German" is refused as before | | web test ("the menus and lists"), `germanPatientLanguage.test.ts` |
| The admin's legal documents and intake prompts | eight languages listed; a German document cannot be published | | web test, the page compare (admin routes) |
| Staff's own spoken languages | the eight, in both states | | web test ("staff's own spoken languages stay the eight") |

**Setting unset: the proofs**

Both sides built in the same folder (`bun --bun next build`), served with the setting unset,
against one scratch database with one patient stored as "German".

| Proof | Result |
|---|---|
| Answers of every reader of a patient text (45 readers and lists, 823 answers, for the eight languages, nine spellings of German and five other values) | the two files are equal byte for byte |
| Pages and routes as served: prescription page, pharmacy page, video-call page, privacy page and both legal documents for twelve language values each; intake form, page about registering, access-denied page; the same with `Accept-Language: de`; organization profile; sign-in; admin and chart pages (84 files) | 27 equal byte for byte (every JSON answer); 57 equal once the build id, signed tokens and the names of chunk files are replaced; 0 different |
| Built code, module by module (Turbopack regroups chunks when an import is added, so file names say little) | browser: 660 modules, 638 unchanged, 3 gained only an import line, 16 changed. Server: 4,430 modules, 4,329 unchanged, 21 differ only in chunk names, 32 gained only an import line, 38 changed. Each changed module holds a file this package edited (a table, a reader, a menu, the settings list). Two large merged modules (admin, chart) were judged by their first difference only |
| A real browser with a German choice stored and a patient stored as "German" | intake form, prescription page (`?lang=German`), video-call page, privacy page: English. Menus: eight, eight and four languages |

The German texts are in the built files in both states: they sit in the same tables as the
other languages. What the proofs hold is that nothing serves them while the setting is unset.

One thing an admin can see with the setting unset: `PATIENT_DRAFT_LANGUAGES` is a new row in
the Server setup list.

**Setting on: seen in a browser** (390 and 1280 wide; pictures are with the lead, not in the
repo)

- Intake form: menu with Deutsch, every label, the opened medication, allergy and relation
  parts, the confirmation step with the German registration terms and four consent boxes, the
  "sent" state. A walk through it stored the patient as "German" and the consent as read in
  German.
- Prescription page: code step, wrong code, the prescription, details, cancel reasons, the
  menu with nine languages. Drug names, doses, frequencies, dates and the status are shown as
  stored.
- Video-call page: the call notes consent and the "call ended" state. The states inside a
  call were not reached (no call server on the scratch stack); tests hold their texts.
- Privacy page, page about registering, access-denied page.
- Arabic on the intake form, the prescription page, the video-call page and the access-denied
  page: right to left as before.

**Text that is clipped or leaves the screen**

| Where | What | German only? |
|---|---|---|
| Prescription page at 390 | the card is wider than the screen: the title, the Diagnosis column and the details are cut on the right | No: English and French too. German is about 18 px wider. Left for package B |
| Page about registering at 390 and 1280 | the page scrolls sideways | No: English too. Left for package B |
| Prescription page at 390, German | the label "Sprache wählen" pushed the title off the screen | Yes. Fixed: the label is now "Sprache" |

No German text was cut on the intake form, the confirmation step, the video-call page, the
privacy page or the access-denied page at either width.

**English a patient still sees in every language** (not in a table; left for package B)

| Text | File |
|---|---|
| "Select an option" (country), country names except in Arabic, Farsi and Pashto | `intake-form/patient-form-translations.ts` (`getCountryOptions`), the select field |
| "Patient ID" | `intake-form/view/form-ui/PatientIdAccordion.tsx`, `existing-patient/SubmittedPatientView.tsx` |
| "Name:" | `existing-patient/SubmittedPatientView.tsx` |
| "Enter your relation to the patient" | `intake-form/view/form-ui/PatientRelationFields.tsx` |
| The messages for a field left empty ("First name is required" and ten more) | `intake-form/view-model/NewPatientFormTelegramViewModel.tsx` |
| "Language Selection", "Close", "Toggle menu" (read by screen readers) | `intake-form/view/LanguageSelector.tsx`, the drawer, the page header |
| "This video call link is not valid." and "Try again" when the link is wrong | the video-call page does not know the patient's language yet |
| "MM/DD/YYYY" | the date field |

**Other things seen**

- The footer follows the language kept in the browser, not the page's own language. A page
  opened with `?lang=English` after a German choice shows a German footer. The same happens
  with French on the base.
- The page about registering sets the kept language back to English each time it opens, for
  every language.
- The intake form stores the chosen answer for "clinician gender preference" as shown: in
  German "Weiblich", as "Femme" is stored in French.
- The date under a legal document is written by the browser's formatter in the document's
  language ("1. Dezember 2026"). That function was there before.

**Open**

- The phase file says to add German to `PATIENT_LANGUAGES`. It is in a second list instead,
  so that every reader of the first list stays as it was, the portal's text test among them.
  The lead decides whether to merge the two lists once German is no longer a draft.
- The phone does not learn the setting yet. German stays off there. The profile route now
  carries the field the phone would read.
- With the setting on, the bulk patient upload still refuses a row saying "German": it reads the
  list of eight.
- `LANGUAGE_TO_BCP47` (the speech tag for call notes) has no German entry: a call with a
  patient stored as "German" is written down with the English tag, as before.
- `packages/shared/src/i18n/review/de.csv`: the review file tool is not on this branch, so the
  German rows were not added to it.
- No patient text holds emergency instructions today, in any language. None was added.

### Phase 2

#### The phone learns the offered languages (`lang-p2-phone-offer`, 2026-12-23)

Base: `feat/languages` at 00804ac5. **Nothing was seen on a simulator or a device**: no
Xcode build, no Gradle build, no `adb`. Everything below is jest, `bun test`, `tsc`, the
profile route on a scratch database, and JS-only bundles. The two native build edits are
unproven (T12, T13).

**Suites, base and after**

| Check | Base | After | Failing names |
|---|---|---|---|
| Phone jest (`--maxWorkers=2`) | suites 2 failed, 205 passed; tests 3 failed, 2,170 passed | suites 2 failed, 209 passed; tests 3 failed, 2,290 passed | the same: `__tests__/App.test.tsx` (does not load), 3 tests of `SharedComponents.test.tsx` |
| Phone types | 0 errors | 0 errors | none |
| Shared tests | 999 pass, 0 fail | 999 pass, 0 fail | none |
| Web tests of the touched parts (`lib/i18n`, `lib/patientDraftLanguages.test.ts`, three files of `lib/org`) | not counted | 82 pass, 0 fail, 8 files | none |
| Web types | 1 error | 1 error | `scripts/migrate-license-keys.ts(237,11)` TS2322 |

- New phone suites: `orgProfile.languages.test.ts`, `offeredFromServer.test.ts`,
  `buildLanguages.test.ts`, `SettingsSheet.languages.test.tsx`. New web suite:
  `lib/i18n/offered.test.ts`.
- `apps/web/lib/org/logo.test.ts` does not load in this worktree ("Could not load the sharp
  module", see Baselines). It was not touched and not run.

**The profile route.** `next dev` on a scratch database, `GET /api/org/profile` three times
per setting, the bytes compared with the base's answer under the same setting.

| `UI_LANGUAGES` | `PATIENT_DRAFT_LANGUAGES` | Answer | Against the base |
|---|---|---|---|
| unset | unset | 431 bytes, no language field | the same bytes |
| `en` | unset | 431 bytes | the same bytes |
| `fr,xx` (no known code) | unset | 431 bytes | the same bytes |
| unset | `German` | 466 bytes, `"patientDraftLanguages":["German"]` | the same bytes |
| `en,ar,de` | unset | 462 bytes, `"uiLanguages":["en","ar","de"]` before `dataShape` | new field only |
| `de` | `German` | 492 bytes, `"patientDraftLanguages":["German"],"uiLanguages":["en","de"]` | new field only |

Headers as before (`cache-control: public, max-age=60`).

**The phone's reader against a broken or hostile profile.** `parseOrgProfile`, test
`apps/mobile/src/utils/__tests__/orgProfile.languages.test.ts`. "Left out" means the stored
profile has no such key, which the app reads as English only. In every row the rest of the
profile is read as without the field, and the reader does not throw.

| `uiLanguages` in the answer | Kept |
|---|---|
| `["en","ar","de"]` | `en`, `ar`, `de` |
| `["de","ar","en"]` | `de`, `ar`, `en` (the app puts English first when it offers) |
| `["en"]` | `en` (offers nothing more) |
| `[]` | left out |
| the text `"en,ar,de"` | left out |
| an object `{ "ar": true, "de": true }`, or one shaped like a list | left out |
| `null`, a number, `true` | left out |
| other spellings: `AR`, `" de"`, `"de "`, `ar-JO`, `ar_EG`, `arabic`, `Deutsch`, `DE` | left out |
| `["en","fr","xx","tr","ar"]` (codes this app does not have) | `en`, `ar` |
| `["ar","ar","ar","de","ar","de"]` | `ar`, `de` (each once) |
| entries that are not text: `7`, `null`, `true`, `{}`, `["ar"]`, then `"de"` | `de` |
| a list inside the list: `[["en","ar","de"]]` | left out |
| names every object has: `__proto__`, `constructor`, `toString`, `hasOwnProperty`, then `"de"` | `de` |
| a code with markup, a zero byte, a line break or a direction mark attached, then `"de"` | `de` |
| look-alike letters (a Cyrillic `а` in `ar`, full-width `ａｒ`, a Cyrillic `е` in `de`) | left out |
| one entry of 100,000 characters, then `"de"` | `de` |
| 100,000 entries, all `"ar"` | `ar` |
| 19 unknown codes, then `"ar"` | `ar` (inside the first 20 entries) |
| 20 unknown codes, then `"ar","de"` | left out (only the first 20 entries are read) |
| a list of a million empty places | left out |
| a value that fails whenever it is read (no server can send one) | left out |

| `patientDraftLanguages` in the answer | Kept |
|---|---|
| `["German"]` | `German` |
| `["German","German"]` | `German` |
| `german`, `GERMAN`, `" German "`, `de`, `Deutsch` | left out |
| `["English","Arabic","French"]` (not drafts: this field cannot switch them) | left out |
| `["Klingon","German"]` | `German` |
| the text `"German"`, an object, `[]`, `null` | left out |
| entries that are not text | left out |
| 100,000 entries, all `"German"` | `German` |
| 20 other names, then `"German"` | left out |
| a value that fails whenever it is read | left out |

- For every `uiLanguages` row and each of four builds (`en`; `en,de`; `en,ar`; `en,ar,de`):
  what is offered starts with English, holds nothing the build lacks and nothing the server
  did not say; a build without marks offers English.
- The cached copy goes through the same reader, so a damaged or edited copy in the phone's
  storage is treated as an answer from the network is.

**Offline and other servers.** Test `apps/mobile/src/i18n/__tests__/offeredFromServer.test.ts`:
the real profile store, reader and language store; stand-ins for storage, network, the
server address, the device language and the build.

| Situation | What the phone does |
|---|---|
| first start, no profile yet, server not reached | English, no language row, also on a phone set to Arabic; nothing is awaited |
| the first profile arrives and offers languages | they are offered at once (the row appears); the language in use changes at the next start |
| the cached profile offers Arabic, Arabic is in use, the server stops offering it | this run keeps its Arabic text and the row goes; from the next start the app is English; the stored choice `ar` is kept |
| the server offers Arabic again | the kept choice counts again, one start after the profile arrived |
| the server keeps German and drops Arabic | English at the next start; German can be picked |
| an answer that is not a profile, or a failed request | nothing changes, the cached profile stays |
| a server from before the profile route (404) | no profile; English only from the next start |
| the phone is pointed at another server (Settings → Server) | that server's own cached profile decides at once; each server's copy is kept; the choice belongs to the phone |
| a patient's German | read as German only while the server the phone points at has switched it on; this does not need a build with languages |
| a damaged copy in the phone's storage | English, no crash; the next good answer replaces it |

**Settings.** Test `apps/mobile/src/screens/settings/__tests__/SettingsSheet.languages.test.tsx`:
the real Settings sheet, row, language store, profile store and reader. The profile is put
into the phone's storage as the store caches it. "Build with languages" in jest means the
build check answers yes and the build constant is set; the real marker does not run there.

| Build | Profile | Language row |
|---|---|---|
| with languages (`en,ar,de`) | offers `en`, `ar`, `de` | there, after Units: English, العربية, Deutsch |
| with languages | from a server with the setting unset | absent |
| with languages | offers `en` only | absent |
| with languages | none yet | absent |
| without languages | offers three | absent |
| made with `en,de` | offers three | there: English, Deutsch |
| with languages | offers `en`, `de` | there: English, Deutsch |
| with languages | a broken or hostile list (5 kinds) | absent |

With no row, the texts of Settings are the same list in every case; with the row, only the
row's texts are added.

**Bundles** (`rock bundle`, JS only, `--dev false --minify false`, iOS and Android), split
into modules and compared with the base's bundle made with the same setting.

| Bundle | Base | After | Difference | Lookup calls (`__t`, `__tx`) |
|---|---|---|---|---|
| iOS, unset | 26,346,294 | 26,347,006 | +712 | 0, 0 |
| Android, unset | 26,391,828 | 26,392,540 | +712 | 0, 0 |
| iOS, `en,ar,de` | 26,415,805 | 26,420,828 | +5,023 | 2,915, 77 (as before) |
| Android, `en,ar,de` | 26,461,339 | 26,466,362 | +5,023 | 2,915, 77 (as before) |

- Setting unset, by module (the same on both platforms): 5,383 of the base's 5,392 modules
  on iOS have the same bytes, and the code around the modules is the same.
  - Out (4): `LanguageRow.tsx` (2,602 bytes), the two catalog files (68 bytes each, both
    empty today), the review status file (1,095).
  - In (1): `buildLanguages.ts` (1,099).
  - Changed (5): `LanguagePicker.tsx` +102, `catalogs.ts` +434, `OrgProfileService.ts` +909,
    the profile reader +1,889, the shared patient-language rule +112 (a comment).
  - So the +712 is 4,545 bytes of new code (most of it the reader and the profile store,
    which every build needs) less 3,833 bytes left out. The catalogs are empty today: what
    is left out grows with them.
- What remains of the feature in an English-only bundle: 14 modules, 52,116 bytes. The
  facade and its engine are 27,081 of them; the rest is the phone's language store,
  direction, build check and the picker's empty shell. `App.tsx` runs them at every start.
- Setting on: the picker's modules are in (`LanguagePicker.tsx`, `LanguageRow.tsx`, the
  catalogs, the status file, the marked probe), 5 modules changed and 1 added, none gone.
- The constant: `buildLanguages` holds `"en"`, `"en,ar,de"` or `"en,de"` as text, and the
  name `__FIRSTLINE_UI_LANGUAGES__` is in no bundle. A bundle made with `en,de` differs from
  one made with `en,ar,de` in that one module only (3 bytes); it holds the Arabic file and
  never reads it.

**Broken on purpose.** One change at a time, the tests run, the file put back. 24 changes
tried, 24 caught by tests; three of them shown again by the other checks.

| Change | Caught by |
|---|---|
| server: the field is sent also when English is the only language | 2 tests of `offered.test.ts`; and the route: 452 bytes instead of the base's 431 |
| server: the field lists every known language, not the offered ones | 3 tests of `offered.test.ts` |
| server: the profile leaves the field out | 1 test of `offered.test.ts` |
| server: a second file reads the setting | 1 test of `offered.test.ts` |
| phone: the reader drops `uiLanguages` again | 28 tests in 3 suites, the Settings render among them |
| phone: the reader keeps any text as a code; or other spellings; or text for a list; or repeats; or reads a list to its end; or has no net; or stores an empty list | 2 to 12 tests each, `orgProfile.languages.test.ts` first |
| phone: any name switches a draft patient language on | 4 tests |
| phone: the profile store does not tell the patient-language rule (new profile; at start; a profile without the field) | 3, 1 and 2 tests of `offeredFromServer.test.ts` |
| phone: a silent server counts as offering everything | 30 tests in 7 suites |
| phone: the build's own languages are ignored; or a build that says nothing counts as English only | 10 and 11 tests |
| phone: the app reads the constant under another name than the bundler writes | 18 tests |
| phone: the catalogs sit behind a helper function | 1 test; and the bundle: 2 modules left out instead of 4 |
| phone: the language row is loaded in an English-only bundle | 2 tests |
| bundler: the constant always says `en,ar,de` | 1 test |
| bundler: the constant is not defined | 1 test; and the bundle: its name is still in it, on 5 lines |

**Open**

- T1, T2, T12, T13 and the list "The first simulator pass must check" (→ Phase 0, D, items
  14 to 23).
- A phone set to Arabic starts in English on its first start: no profile is cached yet and
  nothing is awaited. One start after the profile arrived it is Arabic.
- A bundle made with one extra language holds both catalog files. Leaving a single one out
  needs one condition per file.
- The bulk upload and the speech tag for German on the phone were not looked at (→ Phase 1,
  A, Open).
- No English text was added, so the list of texts is as it was.

#### Web direction (`lang-p2-web-direction`, 2026-12-23)

Base: `feat/languages` at 00804ac5. Arabic was looked at with a hand catalog of 108 entries kept
outside the repository, so most staff text on these screens is still English. Nobody who reads
Arabic has looked at any of it.

**What was built**

- Radix parts follow the page: `I18nProvider` wraps the app in Radix's `DirectionProvider`
  (`@radix-ui/react-direction` 1.1.1, MIT, already in the lockfile through the other Radix
  packages).
- Every clinical value on the staff chart and on the patient's prescription page goes through
  `<Clinical>`. A row of fields that together are one value goes through `ClinicalRow`
  (`apps/web/components/i18n/ClinicalRow.tsx`).
- A few style rules for right-to-left pages (`apps/web/lib/i18n/rtlCss.ts`), added to the page
  by `I18nProvider` only: paragraph direction, icons that point, things that slide.
- A guard test, `apps/web/lib/i18n/clinicalValues.test.ts`.

**Places changed** (counted on the added lines of the branch, comments included)

| Kind | Count | Files |
|---|---|---|
| `<Clinical>` | 61 | 16 |
| `<bdi>` around typed text (diagnosis, how often, names, places) | 19 | 7 |
| `<ClinicalRow>` | 6 | 3 |
| `dir="ltr"` on a part that never mirrors | 4 | `PhoneFormField.tsx` (2), `AnesthesiaPageGrid.tsx`, `AnesthesiaPrintSheet.tsx` |

The search that found them (a script over 1,563 files of `apps/web`, kept with the lead) looked
for a value followed by a unit in JSX or in a template, and for stored fields drawn as they are.
It gave 142 hits, most of them not clinical (percent of a progress bar, seconds, days). The
clinical ones were in: visits and vitals (10), medications (7), the print view, the anesthesia
record, the prescription pages.

**The list from Phase 0, 0C ("Right to left, seen in Arabic")**

| # | Then | Now |
|---|---|---|
| 1 | Radix parts stay left to right | Fixed. Read in pictures: sign-in form, radio groups, the date pop-up. Measured on the page, picture not read: the select list (direction, place under its button, tick at the left) and the language menu on the prescription page |
| 2 | Number and unit swap | Fixed. Read on the chart at 1280 and 390: `37.1 °C`, `78 /min`, `16 /min`, `124/80 mmHg`, `98%`, `176 cm`, `81.5 kg`; in a visit `36.8 °C`, `84 /min`, `128/82 mmHg` |
| 3 | BMI number away from its unit | Fixed. `26.3 kg/m²` stays whole, after its Arabic label and before `visit of Dec 19, 2026` |
| 4 | Initials `.M.Q` | Fixed by the paragraph rule: `M.Q.` |
| 5 | Full stop in front of an English sentence | Fixed by the paragraph rule: `No problems recorded.`, `No surgeries recorded.`, the admin setup list |
| 6 | `1 of 9 done.` with the count at the far end | Fixed by the paragraph rule |
| 7 | `?Do not have an account` | Reads `Do not have an account?`, at the left of its Arabic button. Still English: `apps/web/app/auth/login/page.tsx` needs a hand mark |
| 8 | Home arrows point right | Fixed: they point left and sit at the left edge of each card |
| 9 | Phone code would show `972+` | Fixed: `+972`, then the number, left to right |
| 10 | Intake form has its own language tabs | Not this package |

Also read in Arabic: medications `Paracetamol`, `1 g`, `Enoxaparin`, `40 mg`, `Omeprazole`,
`20 mg`, `Every 6 hours`, `Once daily`, `Jan 21, 2027`; `Record no. 000001`; the visit lines
(`Temp 37.1 °C · Pulse 78 /min · BP 124/80 mmHg · 7 lab results`); a note (`Pain 7/10 on weight
bearing, using crutches.`); the patient's prescription page in Arabic with the setting unset
(`1 g`, `40 mg`, `20 mg`). The doses of the Farsi, Urdu and Pashto prescription pages were read
from the page's text, not from the pictures.

**Still wrong in Arabic**

| Where | What | File |
|---|---|---|
| Create patient, Mission | `- Active IntakeAmman Orthopedic Mission (Jordan)`: the untranslated ending moves in front of the name. A native select does not take the paragraph rule | `apps/web/components/create-patient/CreatePatientForm.tsx`, `BulkPatientUploadCSV.tsx` |
| Chart, visit lines at 390 | A value can break after its number: `Pulse 78` then `/min` on the next line. The order is right | `apps/web/components/patient-chart/visits/VisitsSectionView.tsx`; `<Clinical>` has no way to keep a value on one line |
| Prescription page, QR dialog | The close button sits on the first letter of the Arabic title. Not checked whether it did before | `apps/web/components/rxQrCode/PatientRxView.tsx`, `apps/web/components/ui/dialog.tsx` |
| Prescription page, table | Column titles sit at the left of their column and the values at the right (the title cells are aligned left by class). The same before | `apps/web/components/ui/Table/DesktopTable.tsx` |
| Prescription page at 390, English | The card is 376 px wide on a 358 px space: 18 px too wide, from the title row. Before: the page's content was 518 px wide | `apps/web/components/rxQrCode/PatientRxView.tsx` |
| English lines on an Arabic page | Lines that start with a Latin letter read left to right, and some sit at the left edge (where a class aligns left) and some at the right | goes away as text is translated |
| Print view, BMI line | `26.3 kg/m² · visit of …` is one string from a helper, not wrapped | `apps/web/components/patient-chart/visits/visitsHelpers.ts` (`bmiLineForExport`) |
| Anesthesia print sheet | Held left to right whole; its text lines are strings built in the component | `apps/web/components/patient-chart/anesthesia/AnesthesiaPrintSheet.tsx` |

**Not seen**

- The anesthesia record: the scratch seed writes no case. Changed by reading the code only.
- The print view, the prescription drawer, the pharmacy page, the entry forms for vitals and
  labs, the removal question, the send table: changed, not opened in Arabic.
- Tabs, scroll areas, slider, accordion open, slide-in panels and toasts in motion.
- The Notes, Media and patient-info sections of the chart in Arabic; any dialog on the chart.
- A dose inside an Arabic sentence: the hand catalog has none.
- Farsi, Urdu and Pashto prescription pictures were taken and not read one by one.

**What the paragraph rule covers and what it does not**

- Covers: a block that starts with a Latin letter (English shown for lack of a translation, a
  note typed in English, a drug line) reads as on the English screen.
- Does not cover: a line that starts in Arabic and holds English further on, unless that part is
  marked or wrapped; native selects; text inside `<input>` placeholders was not checked.
- It is in the page only under `I18nProvider`. The patient pages with the setting unset do not
  get it: there each value is wrapped by hand.

**Things that point or slide**

- Mirror: arrow and chevron icons, send, external link, log in and out, undo (11 lucide icons
  listed in `rtlCss.ts`), slide-in panels, toasts and their swipe, the switch, the arrow that
  moves on a home card. Progress bars and the bottom navigation mirrored already.
- Never mirror: the anesthesia page grid and print sheet (`dir="ltr"`), phone number, value
  rows (`ClinicalRow`), icons of media players (the test refuses them on the list), icons with a
  `rotate` class, anything under `dir="ltr"` or marked `data-no-flip`.
- The calendar pop-up mirrors (Sunday at the right). Nobody decided that; it follows Radix.

**English with the setting unset** (base 00804ac5 against the branch, one build each)

| Check | Result |
|---|---|
| Stylesheets | 2 files, same names, same bytes |
| Pages as served, 84 | 27 equal byte for byte, 55 equal once build id, tokens and chunk names are replaced, 2 different: the page about registering, by the one inline style of this branch |
| Browser code by module, 660 | 640 same; 8 Radix modules differ at the same length (the direction hook is imported under another name); the direction module now carries its provider; 11 are this branch's files |
| Web tests | base 3201 pass, 631 skip, 0 fail; branch 3212 pass, 631 skip, 0 fail. No existing test was touched |
| Web types | the same 1 error (`scripts/migrate-license-keys.ts`) |
| Pictures, home and admin at 1280, home at 390 | 0 pixels differ |
| Pictures, prescription page at 1280; intake form in 5 languages at 2 widths | 0 pixels differ |
| Pictures, video-call page | 9 of 10 the same; Farsi at 1280 caught a different step (heights 1028 and 1124), not looked at |
| Picture, chart at 390 | same text; 442 of 3 million pixels differ, in the visit lines, which are now several pieces: same words, same line breaks |
| Picture, chart at 1280 | 3,371 pixels differ: the visit lines, and three lines of Notes ("Contributors (1)") missing in the after picture. They are in the 390 one, so most likely they had not loaded yet; not looked into further |
| Pictures, patient list | the same apart from one patient's language, which the scratch setup changes |
| Picture, create patient at 1280 | same text; not compared by pixel: the after picture shows the form's draft icons, 38 px higher |

Changes to English, on purpose:

- A `<bdi>` element around each value (53 on the seeded chart, 13 on the prescription page).
- The prescription table scrolls inside its own box at a phone width. The card no longer runs
  off the screen.
- The page about registering no longer scrolls sideways (594 px on a 390 px screen, 2048 px on
  a 1280 px screen before).

**The guard test**

- Fails on: a value followed by a unit in JSX (`{dose} mg`), the same in a template drawn as a
  child, a stored `dosage`, `dose`, `strength`, `quantity`, `medication`, `mrn` or
  `recordNumber` drawn as it is, `formatObservationValue()` or `formatMrn()` called in JSX;
  each outside `<Clinical>`, `<ClinicalRow>` and `<MeasureValue>`.
- Cannot see: a string built in a helper and drawn through a plain name; a value passed on as a
  prop; a unit or a field name it does not know; `%`, times and durations.
- It found one place the first search had missed (the record number in the send table),
  now fixed. Its list of known leftovers is empty.

#### First iOS simulator pass (`lang-p2-phone-sim`, 2026-12-23)

Base: `feat/languages` at 1d00ef69. The first time the feature ran on anything but jest.
**iOS simulator only. Nothing on Android, nothing on a real phone, light theme only.** One
person-less pass by an agent: the pictures were read by the agent, no Arabic or German
speaker looked at them.

| What | How |
|---|---|
| Build | `xcodebuild -workspace FajrEMR.xcworkspace -scheme FajrEMR -configuration Release -sdk iphonesimulator`, arm64, `UI_LANGUAGES=en,ar,de` in `ios/.xcode.env.local`. 5 min 45 s. No native file changed |
| Second build | the same folder, no clean, `.xcode.env.local` taken away: 91 s |
| Simulators | iPhone 18 Pro and iPhone SE (3rd generation), iOS 27.2 |
| Server | local web server with `UI_LANGUAGES=en,ar,de` and `PATIENT_DRAFT_LANGUAGES=German`, local Postgres and PowerSync, the made-up seed |
| Later code changes | put into the installed app as a new bundle; no further Xcode build |
| Pictures | 123, outside the repo (`pictures-p2-phone-sim/`, names below) |

**T12, the two bundles**

| | Build with `en,ar,de` | Build without |
|---|---|---|
| `buildLanguages` holds | `"en,ar,de"` | `"en"` |
| Lookup calls (`__t` / `__tx`) | 2,914 / 77 | 0 / 0 |
| Arabic and German catalog entries | there | none |
| The text `__FIRSTLINE_UI_LANGUAGES__` | nowhere | nowhere |
| Bundle size | 11,728,936 bytes | 11,072,440 bytes |

**T2, iOS half.** The probe ran inside the Release app (Hermes, bytecode 98).

| Asked | Answer |
|---|---|
| `Intl.PluralRules`, `Intl.Locale`, `RelativeTimeFormat`, `ListFormat`, `DisplayNames`, `Segmenter`, `supportedValuesOf` | missing |
| `Intl.NumberFormat`, `DateTimeFormat`, `Collator` | there; `NumberFormat.formatToParts` missing, `resolvedOptions()` names no numbering system and no calendar |
| `(1.5).toLocaleString('ar')` | `1.5`, Latin digits |
| The same with `ar-EG` or `ar-SA` | `١٫٥`, Arabic digits |
| A date with `ar-SA` | Hijri calendar, Arabic digits |
| `ar-SA-u-ca-gregory-nu-latn` | Gregorian, **still Arabic digits**: the `nu-latn` key was not honoured there |
| `de` | `1,5`, `4. März 2026`, `15:07` |

So on the phone a clinical number must not go through `toLocaleString` with a region tag,
and the tag key cannot be trusted to force Latin digits.

**The list (→ Phase 0, D). iOS only.**

| # | Result | Seen |
|---|---|---|
| 1 (T1) | seen. Pick Arabic: the notice in Arabic, the three direction values stored. After a reopen: mirrored, tab bar order reversed, no second notice | 15, 16, 19, 21 |
| 2 | seen. Back to English and reopen: left to right, English | 53, 54 |
| 3 | seen once, Arabic to English, app ended half a second after the pick: the next start was English and left to right, no notice. Not tried the other way | 98 |
| 4 | seen in three stills: the brand name at 1 s, a white screen at 3 s, the mirrored Arabic screen at 8 s. No English screen and no left-to-right screen in them. Not filmed, so a short wrong frame cannot be ruled out. The lock screen was not looked at | 17, 18, 19 |
| 5 | seen. The app starts, with no stored choice and with Arabic stored. No crash in any start of the pass | 01, 17 |
| 6 | seen through launch arguments (the simulator's own language was not changed): a fresh install on an Arabic phone starts English and left to right | 86 |
| 7 | not run (Android) | |
| 8 | half seen. Arabic notice on an English phone: readable, one button, in the middle, labelled `OK` in English. The reverse was not looked at | 15, 89 |
| 9 | seen in light: three cards, each draft note in its own language, nothing clipped on the small phone. Dark: not looked at | 12, se-07 |
| 10 (T2) | iOS half above. Android not run | |
| 11 | not measured. The stills of item 4 put the first screen between 3 and 8 s on this Mac's simulator; the English-only build was not timed next to it | |
| 12 | sign out seen: the sign-in screen stays Arabic and mirrored. Switch account, switch server, leave the demo, a server that offers English only: not run | 84, 85 |
| 13, 14 | iOS seen (the table above). Android not run | |
| 15 | not run (Android) | |
| 16 | seen: the Language row is there after Units. A server with the setting unset: not run | 12, se-07 |
| 17 | seen: fresh install, address typed, signed in, and the row was there with no restart in between | 01 to 12 |
| 18 | seen, as the plan expected: first start English; with no profile yet the second start is English too; the start after the profile arrived is Arabic text in a left-to-right layout with the notice; the one after is mirrored. Whether that is acceptable is still the owner's call | 86, 87, 89, 90 |
| 19, 20, 21 | not run | |
| 22 | half seen: the English-only build against the server offering three shows no Language row and is left to right. The simulator had run the build with languages before | 99 |
| 23 | not run. The seed has no patient stored as German | |

Also seen: with no stored choice the phone's language decides at every start, so the same
install started as an English phone again shows the English notice and goes back (91).
Typing went through the simulator's keyboard; values written on the phone (a prescription,
vital signs) reached the local server's database.

**Fixed in this package** (JS only; each has a test)

| What was wrong in Arabic | Before | After | Where |
|---|---|---|---|
| Add vitals drew the diastolic field on the left and the systolic field on the right, and each unit to the left of its number field; feet and inches the same | 43 | 58, 62 | `i18n/neverMirrors.ts` → `keepsLtr()`, used in `VitalsFormSheet.tsx`, `MeasureEntryField.tsx` |
| A sheet's body was empty once the sheet was at full height, which the first tap on a field causes: nothing could be typed | 44, 45, 46, 68 | 59, 78, 80 | `scrollsUpright()`, used in `FormLayout.tsx`, `BottomSheet.tsx` |
| The chart's tab strip opened on its last tabs and was empty after a redraw | 64, 65, 67 | 71, 72 | `scrollsUpright()` (outer part), used in `PatientChartView.tsx` |
| With the Arabic keyboard the number pad types `٣٧٫٥`; the vitals and measure fields dropped every digit | 93, 95 | 96, 97 | `i18n/typedDigits.ts`, used in `visitsLogic.ts`, `MeasureEntryField.tsx` |

Why a mirrored scroll view loses its content was not found; the helper works around it by
keeping the scroll view left to right and setting its content right to left again.

**Clinical values read on the Arabic screens**

| Value | Reads |
|---|---|
| Vital signs in a visit (`37.1 °C`, `78 /min`, `124/80 mmHg`) | number then unit, systolic first |
| Lab results (`13.9 g/dL`, `265 ×10³/µL`, range `4.0-5.6`) | in order |
| Prescription card (medicine, `1 g`, `Every 6 hours`) | in order; Arabic label on the right, value on the left |
| Record number `000001`, phone `+962 790001000`, initials `M.Q.` | in order |
| Dates and times | in order, but in the English form (`Dec 22, 2026 at 9:38 AM`) |
| A dose typed as `1,5 mg` | kept as typed; the prescription dose is free text |
| A number typed into vitals, height, weight, controlled drugs, the limits table, the record's pad | read by `parseClinicalNumber` (`2,5` and `٢٫٥` are 2.5; `2,500` and `2.5.1` refused with one sentence); see `seen-phone.md` → Phase 5 |

**Open: mirroring and layout, most serious first.** For the next phone package.

| # | What | Where | Picture |
|---|---|---|---|
| 1 | The chart's tab strip keeps the English order in Arabic (the workaround above). It should run from the right | `components/patient-chart/PatientChartView.tsx` | 71 |
| 2 | Other sideways or mirrored scroll views were not looked at one by one (admin, anesthesia, media viewer, pickers). Each may lose its content as the three above did | every `ScrollView` with `horizontal`, every sheet that does not use `FormLayout` or `BottomSheet` | |
| 3 | A text that fills its row sits on the left in Arabic: field labels, section headings, help texts, placeholders. Boxes mirror, the text inside does not follow. Maybe because the app declares English only to iOS; not checked | whole app; clearest on `screens/LoginScreen.tsx`, `components/form/*Field.tsx`, `screens/settings/SettingsSheet.tsx` | 85, 78, 80 |
| 4 | Arrows do not turn: the back arrow sits on the right and still points left, the send arrow points away from the field | chart header, `PatientChartBottomBar.tsx`, the message input | 83 |
| 5 | An English plural `s` after an Arabic noun: `3 وصفة طبية s` | `components/patient-chart/medications/MedicationCard.tsx` (the `itemCount !== 1 ? 's' : ''` line) | 31 |
| 6 | A button label built from an English noun and a translated verb: `problem hinzufügen`, `family history hinzufügen` | `components/patient-chart/clinical-lists` | se-13-2 |
| 7 | The save button of Add vitals is cut off: `Vitalzeichen sp…`, `حفظ العلامات ا…` | `components/patient-chart/visits/VitalsFormSheet.tsx` (footer) | se-14, 62 |
| 8 | Dates and times stay in the English form in both languages (`Dec 23, 2026 at 10:01 AM`, `January 10th, 1992`) | visits, medicines, patient information, messages | 31, se-12, se-15 |
| 9 | Much is still English on Arabic and German screens: the chart's tab names, `Visits`, the vital sign names, `Add vitals`, `Cancel`, `Not sent to the patient yet`, `Prescription 1`, `Valid Till`, `Type a message...`, `patient`, the home screen's buttons and roles, `Don't have an account?`, the chart layout and unit cards in Settings, the whole Data Preferences sheet, the notice's `OK` | many files; most are literals the marker does not reach or texts with no translation yet | 30, 62, 78, 80, 83, 85, se-10, se-14 |
| 10 | The speciality runs off the card's right edge on the small phone (also in English, it is stored text) | `MedicationCard.tsx` | se-15 |

Not a language matter, seen on the way: the Continue button of the Data Preferences sheet
is only reachable once the sheet is pulled to full height (English too, 08, 92); the
keyboard's return key does not sign in.

**Tests**

| | Base | This package |
|---|---|---|
| Phone jest | 2,290 pass, 3 fail | 2,322 pass (32 new), the same 3 fail |
| Failing suites | `__tests__/App.test.tsx`, `SharedComponents.test.tsx` | the same two |
| Phone types | 0 errors | 0 errors |

**Not done**

- Android, a real phone, dark theme, a film of the start.
- Items 7, 11, 15, 19, 20, 21, 23, and the halves named in the table.
- The admin screens, the anesthesia record, video, the new-patient form, the media viewer
  and notifications were not walked in either language.
- The German walk covered sign-in, home, the patient list, the chart's information and
  medicines, Add vitals and the prescription form, on the small phone only.
- No reader of Arabic or German checked the wording or the reading order.

#### The web app seen with the real drafts (`lang-p3-web-seen`, 2026-12-23)

Base: `feat/languages` at cf8105ff. The full record is [seen-web.md](seen-web.md).

| What | Result |
|---|---|
| Seen | Production build with `UI_LANGUAGES=en,ar,de`, scratch database, Arabic and German at 1280 and 390: about 180 pictures, each with a dump of its texts. About 25 read by eye |
| Web tests | 3,234 pass, 631 skip, 0 fail (base 3,212 pass; 22 new) |
| Shared tests | 1,000 pass (base 999; 1 new) |
| Types | web: the 1 old error in `scripts/migrate-license-keys.ts`; shared: none |
| Tool | `check` passes: 4,845 English texts, ar 4,846 rows, de 4,826 rows. Hand marks 14 before, 152 now |
| English, `UI_LANGUAGES` unset | 40 browser dumps of 20 screens: 26 equal, 14 differ only in the one-line style of the values on a visit's line. Served proof pages: text and tags equal on 55 of 57, the other two differ in streaming order only |
| A stored value marked by hand, on purpose | Only the type check caught it, and only inside a typed list. No test did. See seen-web.md |

Not run: the phone's tests; any simulator or device.

Of the "still wrong in Arabic" list above: the sign-in sentence and the value breaking after
its number on a visit's line are fixed. The Mission select, the prescription page's dialog,
table and width, the print view's BMI line and the anesthesia print sheet are as they were.

### Phase 3

#### Second iOS simulator pass (`lang-p3-phone-seen`, 2026-12-23)

iPhone 18 Pro simulator (402 pt), JS bundle swapped into the app of the first pass; no
native build. Own local server with the seed's made-up accounts, and one made-up anesthesia
case made by `scripts/anesthesia/e2e.ts`. The page for people: `seen-phone.md`.

**Open list of the first pass**

| # | Item | Result |
|---|---|---|
| 1 | Tab strip in the English order | fixed: drawn from the right in a left-to-right scroll view; the lost content of a mirrored scroll view is still unexplained |
| 2 | Other sideways scroll views | the anesthesia page was seen and fixed (below); admin, media viewer and pickers not seen |
| 3 | Text on the left in Arabic | fixed in `i18n/startAligned.tsx`; cause: the app declares English only to iOS |
| 4 | Arrows | 13 back and send arrows turn; four places not seen and not turned |
| 5, 6 | Plural `s`, verb + English noun | fixed: 32 plurals, 20 whole sentences per list |
| 7 | Add vitals save button cut off | fixed: the footer label shrinks to 70% |
| 8 | Dates in the English form | fixed: 50 calls through `clinicalDateOr` |
| 9 | Much still English | the areas of `seen-phone.md` read in both languages; the anesthesia record, notifications and the admin checklist do not |
| 10 | Speciality off the card's edge | not looked at |

**Found in this pass**

| What | Fixed | Pictures before / after |
|---|---|---|
| Anesthesia page in Arabic: time header mirrored, graph drawn from the left | the page is left to right in every language; a test pins it | c03 / c04, c07 |
| What is typed and placeholders on the left of a field in Arabic | `TextInput` gets the right edge by name | c11 / c13, c16 |
| The tab strip jumped back to its start when a tab was chosen (from the first fix) | scrolls to its end once | c18 / c21 |
| `problem: weiteren Eintrag hinzufügen` in the new-patient form | one sentence per list | d09 / f01 |
| Profile labels, `Last synced:`, `N/A`, gender, call-note choices in English | marked or drawn through the label helper | c22, c25, c27 / c24, f04, f05 |
| A patient with no date of birth shows a date in the chart | no: not a language fault, reported to the lead | b07 |

**Checks**

| Check | Base (1b76de12) | Branch |
|---|---|---|
| Phone jest | 2,322 tests pass, 3 fail (the brief's numbers) | 2,339 pass, 3 fail; 214 of 216 suites pass |
| Failing suites | `__tests__/App.test.tsx`, `SharedComponents.test.tsx` | the same two |
| Phone types | 0 errors | 0 errors |
| Shared tests | 999 pass | 999 pass |
| `cli.cjs check` | not run on the base | passes: 4,952 English texts, ar 5,087 rows, de 4,959 rows |
| English-only bundle, not minified: lookup calls | 0 | 0 |
| English-only bundle: size | 26,352,968 bytes | 26,392,932 bytes |
| English-only bundle: modules | 5,391 | 5,396: 5 new (start alignment, the label helper, the list sentences, two parts of the `T` component), 97 changed (they now call `t`, `plural`, `clinicalDateOr`, `shown` or the arrow helper) |

The base's jest numbers are the ones this package's brief gives; the base was not run again.
`scripts/anesthesia/e2e.ts` printed 28 passed, 1 failed on the own server: it expects the
word "doctors" in a refusal that says "clinicians". Not caused by this package; not fixed.

**Not done**

- Android, a real phone, a film of the start.
- The media viewer, a video call, the sign-up steps, the admin sections, a chart with
  visits or prescriptions in it.
- German: the add-allergy sheet, notes, messages, media, the sync sheet, and the profile
  after its fix.
- Two of the three dark pictures were not read.
- No reader of Arabic or German checked the wording or the reading order.

#### The guard, the anesthesia record, dialogs and dates (`lang-p3-web-anes`, 2026-12-23)

Base `6bbf95c4`. Pictures and what was read on them: `pictures-p3-web-anes/READINGS.md` (outside
the repo). What a reader still finds wrong: `seen-web.md` → The anesthesia record, marked.

**1. A translated text used as a stored or compared value**

| Check | Result |
|---|---|
| New scan `packages/shared/i18n-tools/storedValues.cjs`, run by `src/i18n/storedValues.guard.test.ts` | reads web, phone and shared (313 files); fails on a text translated when a file loads, compared, used as a key, as `value=` or `name=` of a control, stored under a field's name, given to a sending or saving call, or handed to a prop or call nobody judged |
| `t()` on `CLEARED_STATUS` | fails: `module-scope` |
| `t()` on one `PATIENT_STATUS_VALUES` entry | fails: `module-scope` |
| a translated option as the `value=` of the status filter | fails: `attribute` |
| a translated word compared in the take-case cell | fails: `compared` |
| a translated label in the body of the triage request | fails: `sent` |
| The 152 hand marks of the last package | 4 places reported, all shown text; the scan learned those shapes, no app code changed |
| Known and allowed | 7 lines in `anesthesia/webAssessment.ts`: `{ label, value }` pairs that are both drawn |

What the scan cannot see is written at the top of the test file.

**2. The anesthesia record**

| Check | Result |
|---|---|
| Shared tests | 1,040 pass, 0 fail (base 1,000; 14 guard, 26 reader) |
| Web tests | 3,239 pass, 631 skip, 0 fail (base 3,234; 5 new). No existing test changed |
| Types | web: the 1 old error in `scripts/migrate-license-keys.ts`; shared: none |
| Phone tests for the anesthesia folders (the phone shares them) | 19 suites, 284 tests pass (`jest --maxWorkers=2 anesthesia`). The rest of the phone suite was not run |
| Tool | `check` passes: 5,047 English texts, ar 5,071 rows, de 5,031 rows. 0 reviewed |
| Seen in a browser (dev server, `UI_LANGUAGES=en,ar,de`) | section, assessment form and signed case in Arabic and German at 1280 and 390: 49 pictures. Which were read by eye, and which only as an earlier take or a text dump, is in `READINGS.md` |
| Saved from the Arabic screen | one assessment and one correction; the stored row holds `"teeth": "loose"`, `"mallampati": "2"`, plan `Spinal: Bupivacaine 0.5% 3 mL`: English keys and values |
| Drug, dose, unit, route, time, mark | read on every entry in both languages: none translated, none reordered (`Ketamine 163 mg IV`, `128/82`, `500 ml`, `C1 AS IND`) |
| Share of the three screens in the language (letters; data counts as English) | Arabic 24% before, 85% after. German 25% before, at least 71% after (the count takes a German line with a value in it for English) |

Not seen: a running case, rounds in recovery, a controlled-drug line, a local anesthetic limit,
an addendum after signing, the printed sheet on paper, a screen reader.

**3. The chart's dialogs, boxes and confirmations**

| Check | Result |
|---|---|
| Hand marks | 15 files under `apps/web/components/patient-chart/` and `lib/i18n/labels.ts`; nothing in `packages/shared` |
| Shared tests | 1,040 pass, 0 fail |
| Web tests | 3,241 pass, 631 skip, 0 fail (2 new: the "Remove this …?" sentences equal the English the screen had). No existing test changed |
| Types | web: the 1 old error; shared: none |
| Guard | passes; no new allowed place |
| Tool | `check` passes: 5,091 English texts, ar 5,115 rows, de 5,075 rows. 0 reviewed. 51 drafts per language (`dlg-1` to `dlg-5`) |
| Seen in a browser | 17 boxes and forms of the chart in Arabic at 1280, 13 in German at 1280, 4 in each at 390. Which were read by eye is in `READINGS.md` |
| Values | `37.1 °C`, `78 /min`, `124/80 mmHg`, `Paracetamol 1 g as needed` read left to right, not translated; the two blood pressure boxes keep systolic on the left in Arabic |
| Share of the walked boxes in the language (letters; data counts as English) | Arabic 37% before, 76% after (98% of the known texts). German 44% before, 71% after (96%). The before pictures are the last package's walk of the same boxes |

Not seen: removing a visit or a result (the box and the undo line were not opened, only tested
as text), the cancel-prescription box, the join-as-lead box of the care team, an order for a
medicine that is not in stock being sent.

**4. Dates the web formats itself**

Done after merging `feat/languages`, which had already routed the shared helpers
(`medications/utils.ts`, `patient-utils/formatting.ts`, `calls/utils.ts`, `anesthesia/clock.ts`).
Those were not touched again.

| Check | Result |
|---|---|
| Routed through `clinicalDateOr` | 25 places in 17 web files: the chart's visits, results, notes, the print view of the chart, Telegram messages, call history, the consent line, the undo time; the patient list's date cells; staff messages; notifications. A date of birth on a screen goes through the new `dobShown` (3 places) |
| English | keeps the expression it had, passed as the first argument. New test `lib/i18n/webDates.test.ts` holds a visit's date, the undo time and a date of birth to what English showed |
| Other languages | `22 Dez 2026, 07:23`; Arabic `22 ديسمبر 2026, 07:23` with Latin digits (5 tests) |
| Shared tests | 1,041 pass, 0 fail |
| Web tests | 3,246 pass, 631 skip, 0 fail. No existing test changed |
| Types | web: the 1 old error; shared: none |
| Guard and tool | pass; no text added or gone |
| Seen in a browser | an open visit, the earlier notes and the earlier medicines in Arabic and German at 1280. Arabic reads day, month, year, time from the right; values beside a date keep their order (`7.2 ×10³/µL` is held left to right) |

Not routed, on purpose:

| Place | Why |
|---|---|
| The date and time field of a new note (`BlankNoteView`, `ProcedureNoteView`, `SubjectiveNoteView`) | it is the value of a form field; whether it is stored was not traced |
| `dobDisplay` | stays English: the printed anesthesia sheet uses it. Screens use `dobShown` |
| The two date pickers (`DatePickerFormField`, `calendar-with-controls`) | month and weekday names come from the picker's own library |
| About 90 places under `adminDashboard`, the profile pages, the pharmacy and prescription pages a patient opens, `app/setup` | not reached |

Not seen in a browser after this step: notifications, staff messages, the patient list's date
cells, the print view of the chart, call history, the consent line, a date of birth.

**5. English, unchanged**

Two production builds in the same folder with `UI_LANGUAGES` unset: the base `6bbf95c4` and the
head `7c9fbbcd` (after the merge of `feat/languages`). The same walk in a browser at 1280 on the
same scratch database: the anesthesia section with an earlier assessment shown, the correction
form, the signed case, and 17 boxes and forms of the chart.

| Check | Result |
|---|---|
| Text of each screen (20 dumps) | 17 equal. 3 differ only in where one text is cut into pieces: `Care Team` + `(2)` is now `Care Team (2)`, `Medication` + `1` is now `Medication 1`, `Attending:` + the name is now one piece. The words on screen are the same |
| Pictures (33) | 30 equal pixel for pixel. 3 differ in one box of 44 by 12 pixels: the time field of a new entry, which shows the minute of the walk |
| Tests that read English | pass unchanged (web 3,246; shared 1,041) |

Not compared: English at 390, the pages a patient opens, the admin pages, the built files
byte for byte (hand marks change the built code, so the screens were compared instead).

**6. The rest**

Not done as a step. Done on the way: the names of the built-in lab tests, the export box,
`Dr. {name}` on a prescription. What is left is in `seen-web.md` and in the package's report.

### Phase 4

#### Prescriptions, print, admin, the rest (`lang-p4-web-rest`, 2026-12-23)

Base `96dda27f`. Pictures and what was read on them: `pictures-p4-web-rest/READINGS.md`
(outside the repo). What a reader still finds wrong: `seen-web.md` → Prescriptions, print,
admin, the rest.

**1. Tests**

| Check | Base | Now |
|---|---|---|
| Web suite (`bun test`, whole) | 3,246 pass, 631 skip, 0 fail | 3,263 pass, 631 skip, 0 fail |
| Shared tests | 1,041 pass | 1,061 pass |
| Web types | 1 old error (`scripts/migrate-license-keys.ts`) | the same 1 |
| Shared types | 0 errors | 0 errors |
| Stored-value guard | passes; its scan prints 7 findings | passes; the same 7; no new exception |
| Phone types | 0 errors | 0 errors |
| Phone jest, folders that import what changed (anesthesia, medication, messages, i18n) | not run on base | 40 suites, 553 tests pass |
| Tool `check` | 5,270 texts; ar 5,448, de 5,284 rows | 5,435 texts; ar 5,633, de 5,453 rows |
| Tool `status`, places left for a hand mark | 529 | 510 |

The rest of the phone suite was not run. No existing test case was changed. New tests:
`medications/reader.test.ts`, `messaging/channels.test.ts`, `anesthesia/clock.duration.test.ts`,
`ExportPatientChartView.languages.test.ts`, `lib/i18n/tableHeaders.test.ts`,
`lib/admin/setupChecklist.languages.test.ts`, and new cases in `lib/i18n/labels.test.ts`.

**2. Stored values, read back from the database**

| Done on screen | Read back |
|---|---|
| Arabic: a prescription saved, then cancelled with a typed reason | `prescriptions` holds the drug, dose and frequency as typed; `cancelled_by_role` is `doctor`; the reason is the typed text; `valid_till` is a date |
| German: a medicine request sent | `medications` holds diagnosis, drug, `2 g IV`, `Every 8 hours`, `9 vials` as typed |

No translated word was found in a stored row.

**3. English, unchanged**

Two production builds with `UI_LANGUAGES` unset, base against branch, 35 screens at 1280 and
at 390.

| Check | Result |
|---|---|
| Text of each screen (70 dumps) | 58 equal; 12 differ only in a new `<bdi>` around the same words |
| Pictures (70) | 59 equal pixel for pixel; 11 differ: notifications at 390 (the fix), 4 by the minute of the export time, 2 by a moving loader, 1 by a scroll bar, 1 by the floating bar caught while fading, 2 with no pixel over the threshold |

Not compared: the built files byte for byte (hand marks change the built code), the pages a
patient opens, the admin sections for IT.

**4. Seen in a browser**

Arabic and German at 1280 and 390: the medications section, the two forms, previous
prescriptions, the drawer, the cancel box, a cancelled prescription, the export box, the
printed chart, the admin home and seven day-to-day sections, create patient, messages,
notifications, the profile page, the anesthesia case, a new note. Not every picture was read;
`READINGS.md` says which.

Not seen: a prescription sent on Telegram (the scratch stack has no bot), the pharmacy's
page, a patient's cancellation, the bulk upload and drafts tabs of create patient, the admin
sections for IT, dark mode.

### Phase 4, phone: the anesthesia record (`lang-p4-phone-anes`)

| Check | Base (`96dda27f`) | Branch |
|---|---|---|
| Phone jest | 2,339 pass, 3 fail in `__tests__/App.test.tsx` and `SharedComponents.test.tsx` | 2,344 pass, the same 3 fail (5 new tests: `tabScrollTarget`) |
| Phone types | 0 errors | 0 errors |
| Shared tests (with the stored-value guard) | 1,041 pass | 1,041 pass, no new exception in the guard |
| `cli.cjs check` | passes | passes: 5,456 English texts, ar 5,669 rows, de 5,477 rows |
| `cli.cjs status` | hand marks 812; texts 5,270; ar new 676, de new 676 (all audience it) | hand marks 1,069; texts 5,456; ar new 677 (one clinical row, see below), de new 676 |
| English-only bundle, not minified | 26,415,832 bytes, 0 lookup calls, 5,397 modules | 26,449,545 bytes, 0 lookup calls, 5,398 modules: 1 new (the phone's reader), 45 changed, +27,055 bytes |
| Tests that read English | | unchanged, except `words.test.ts`: two expectations follow the new contexts |

- Drafts through `import`, status machine: batch 1 (de 203, ar 230 rows), batch 2 (de 3,
  ar 7), batch 3 (`Open` as a visit state, 1 row each). The files are kept in order by the
  worker for a replay.
- The one clinical row still new in Arabic: `{drug}: {total} in all`. `import` refuses a
  draft without the word `in` (read as the unit inch after a value).
- The guard first failed on four places (`setErrors(t(…))` twice, a prop named
  `notChecked`, a computed key in `roundHints`). None got an exception: two fallbacks went
  back to plain text, the prop was renamed `notCheckedLines`, and the hint is worded where
  it is drawn.
- The seed (`scripts/anesthesia/e2e.ts`, own local server) passed 28 steps and failed 1,
  the same one as in the last package (the message for an account that may only read).
- Simulator: one iPhone through `sim-pick`, JS swapped into the kept Release app; no Xcode
  build. Saving from the Arabic screen was read back from the worker's own Postgres.

### Phase 5, web: typed numbers (`lang-p5-web-numbers`)

| Check | Base (`f63b3b1c`) | Branch |
|---|---|---|
| Web suite | 3,263 pass, 631 skip, 0 fail | 3,274 pass, 631 skip, 0 fail (11 new: `visits/typedNumbers.test.ts`) |
| Web types | 1 old error (`scripts/migrate-license-keys.ts`) | the same 1 |
| Shared tests (with the stored-value guard) | 1,061 pass | 1,083 pass (new: `visits/typedNumber.test.ts`, `anesthesia/typedNumbers.test.ts`, the unit `in` in `tool.test.ts`, one guard case) |
| Phone types, phone jest for the folders that import the changed readers | | 0 errors; 13 suites, 193 pass |
| `cli.cjs check` | passes | passes: 5,628 English texts, ar 5,861 rows, de 5,653 rows |
| Stored-value guard | 7 findings | 7 findings (the two typed-number readers only put a label into a sentence) |

- Each new test was run red first: the strict reader, the vitals and labs forms, the limit
  table, the drug strengths, the unit `in`.
- English: every reader answered 43 inputs before and after (731 answers, 620 equal). The
  111 changes are listed in `seen-web.md`: numbers that could be read two ways are refused,
  also where English read them right (`1.250` was 1.25), and Arabic digits are read. `2.5`,
  `2`, `36,8`, `0.5`, `120` and the other plain numbers read the same.
- Browser: Chrome for Testing 158 against the worker's own `next dev` on 3622 and Postgres on
  5622, every save read back from the database. Pictures in German and Arabic of a refused
  value and of an accepted value, read by eye.
- Drafts through `import`, status machine: batch 1 (the help sentence and the six sentences
  that are now marked, 7 rows each), batch 2 (the two Arabic rows the unit rule refused).
- Not tried: a desktop Chrome with a German or Arabic system language (only `--lang`), the
  phone, the patient pages.

### Package 6: Kyle's answers (`lang-p6-settings`, 2026-12-24)

Kyle on Q2: "I just want to setup some tests to make sure this works and doesn't break." The
tests this package adds for that, and the review rule that changed:

| Test | What it holds |
|---|---|
| `packages/shared/src/i18n/formats.test.ts` | every number format x language: what is shown, and that the strict reader reads it back as the same number or refuses it (never another number); every date format x time format x language x Arabic month set: what is shown, and that it reads back as the same day and minute |
| the date and number guard (web and phone) | no clinical date or number on the screens is formatted outside the helpers; old places are listed with a count, a new one fails |
| the settings route (db test on a scratch database) | the three new settings are stored, refused when unknown, and read back |
| English with `UI_LANGUAGES` unset | one production build against one of `feat/languages` before the package: only the listed date changes and the new settings differ |

Review rule (Kyle, sync board Q13): a named person confirms a translation; a native reader is
preferred. The draft label of a language goes when its patient and safety rows are confirmed.

Results (head `927391bd`, local stack, made-up data):

| Check | Result |
|---|---|
| `formats.test.ts` | 193 pass, 0 fail, 27,146 checks. Every number format x language reads back as the same number, except a value shown with exactly three decimals with a point or a comma (`0.125`, `0,125`): the strict reader refuses it, as it refuses `2,500`. Never another number |
| the format guard | web 96 places in 51 files, phone 33 in 21, pinned; the vitals and visit screens hold none |
| settings route (unit) and db test (scratch Postgres on 5621) | route: every value written, an unknown one refused with nothing written. db: columns and defaults as in 0099, every value written and read back, the units untouched, an unknown value refused (4 pass) |
| consent on a draft text (db test) | built-in agreement in Farsi and Pashto stored with `draft_text = true`, English false; the shown document says `draftText` (3 pass) |
| phone store | 9 pass: shown at once, kept offline and sent later, the synced row wins once it shows the change, each person on a shared phone keeps their own |
| suites | shared 1311 pass; web 3744 pass, 695 skip, 0 fail; web types: 1 error, the old `scripts/migrate-license-keys.ts` one (also on main); phone types 0; phone jest 2645 pass, 3 fail in the 2 suites that fail on main too (`App.test.tsx`, `SharedComponents.test.tsx`) |
| tool | `check` passed (5,709 texts, ar 5,941 rows, de 5,733 rows); `status --strict` up to date |
| migration | 0099 applied on a fresh scratch database (100 migrations); `db:baseline:check` current |
| iOS build setting | `ios/.xcode.env` sourced with `UI_LANGUAGES` unset gives `en,ar,de`; set to `en` or `en,de` it is kept; empty stays empty. No Xcode, no Gradle run |

English with `UI_LANGUAGES` and `PATIENT_DRAFT_LANGUAGES` unset, production build of `9aa86d60`
(feat/languages with main taken in, before this package's code) against `927391bd`, same folder,
same scratch database:

- Built files: 3,870 against 3,874; 3,276 equal; 484 with the same name and other bytes; 110
  and 114 only on one side. The root layout imports changed, so chunks regroup; not compared
  module by module.
- Served HTML of 7 pages: every page differs in one place, the organization profile handed to
  the browser now holds `"patientDraftLanguages":["German"]` (Q3: German on from the start).
  `/my-profile` also holds the new card.
- JSON: `/api/org/profile` gains `patientDraftLanguages: ["German"]`; `/api/user-settings`
  gains `numberFormat: "point"`, `dateFormat: "month"`, `timeFormat: "24h"`.
- The same 7 pages as drawn in a browser (text compared line by line): only these differ.

| Page | Before | Now |
|---|---|---|
| chart | `Last visit: Dec 23, 2026, 12:02 AM` | `Last visit: 23 Dec 2026, 00:02` |
| chart | `visit of Dec 20, 2026` | `visit of 20 Dec 2026` |
| admin, Organization Profile | `Last saved 12/24/2026, 3:27:21 AM` | `Last saved 24 Dec 2026, 03:27` |
| admin, Telegram Bot Settings | `12/24/2026, 3:02:17 AM` | `24 Dec 2026, 03:02` |
| admin, Telegram Bot Settings | (none) | the card "Patient languages written by a machine" |
| intake form | (none) | `Deutsch` in the language row (Q3) |
| profile | (none) | the card "Numbers and dates" |

The Arabic month-name card is not drawn with the languages off. Home and Messages: equal.

Pictures: `~/.hermes/langs-sync-lead/pictures-p6-settings/` (25, at 1280 and 390 px):
profile card (default, comma + day-month-year + 12-hour, German, Arabic), the chart's vitals and
last visit in each number and date format (English default and mdy, English comma + dmy + 12-hour,
German comma + ISO, Arabic with Arabic-Indic digits in both month sets), the admin month-name
card before and after Levant, the patient-language switches, the intake form in Farsi and Pashto
with the line, and with Farsi switched off.

Seen and fixed while looking: with Farsi switched off the intake form still listed it (fixed,
`927391bd`). Seen and left: the new settings' labels have no Arabic or German rows yet (the
next `export` sends them); in Arabic the comma between date and time is the Latin `,`; the
12-hour example reads `2:05 PM` in every language.
