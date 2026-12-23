# Testing

What was checked, what was not, and what each phase must show. The lead keeps this current.

## Not run yet

Facts the plan rests on that were read or reasoned, not run. The package named fills in the
result. A result against the "expected" column is a stop (see `workers.md` → Stop rules).

| # | Claim | Expected | Checked by | Result |
|---|---|---|---|---|
| T1 | Phone: `I18nManager.forceRTL` takes effect after the app is closed and reopened, on iOS and Android, and left and right style values swap | yes on both | Phase 2 phone package (first simulator pass) | open |
| T2 | Android's Hermes has the same `Intl` gaps as the iOS engine (S3) | same; the plural stand-in covers it | Phase 2 phone package | open |
| T3 | The marker runs inside the real web build (Turbopack and webpack) and the real phone bundle with types passing | yes | 0A | yes. Ran: both web production builds and the phone bundle pass with the marker on; `tsc` over the marked sources gives the base's one old web error and 0 on the phone (→ Phase 0, A) |
| T4 | Real web pages mirror with the CSS step alone, except transforms, slide-ins and placed pop-ups | yes | 0C | **no, not with the CSS step alone.** The signed-in home page, chart and admin dashboard mirror. Every part built on Radix (the scroll area around all signed-out pages, select, radio group, tabs) writes `dir="ltr"` on itself and stays left to right until Radix is told the direction; that needs a dependency line 0C may not add. Transforms, slide-ins and pop-ups: not looked at (→ Phase 0, C) |
| T5 | With the setting unset, builds are equal to `main` (no lookup call, same HTML) | equal | 0A | equal, against the base of the branch (97579809). Phone bundle: the same bytes. Web: same file names, same stylesheet, 2,448 of 2,449 compiled files the same (the one holds the new row of the settings list); seven pages the same once the build id is replaced (→ Phase 0, A) |
| T6 | The review CSV opens with Arabic intact in a spreadsheet and survives a save | yes | 0B | yes in LibreOffice Calc 7.4.7.2 (headless, in a container): 8 saved files of 1,275 rows each import to the same bytes; a save in an old code page is refused whole. Not run: Numbers (it waits at a first-run screen whose button accepts a licence), Excel, Google Sheets; nobody has looked at the sheet on a screen (→ Phase 0, B) |
| T7 | A browser's own page translation leaves `translate="no"` values alone | yes | 1B | open |
| T8 | An Arabic web font with an open licence covers the letters and marks the texts use | yes | Phase 2 web package | open |
| T9 | Print preview in Arabic keeps doses left to right | yes | 1B | open |
| T10 | iOS shows translated system dialogs once the languages are declared | yes | Phase 6 | open |
| T11 | The catalog script per language is cached and does not slow the first page | under 100 KB compressed for the staff catalog | 0C | cached: yes (`immutable`, one year, gzip, the same bytes for every reader). Size: open, no real catalog exists yet. Estimate from the 3,154 different messages the marker finds in the web app and the shared package: about 44 KB gzip with Latin text, about 75 KB with Arabic letters (→ Phase 0, C) |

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
repository). No fixes here except row 11. This is input for Phase 2.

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

### Phase 1

(empty)
