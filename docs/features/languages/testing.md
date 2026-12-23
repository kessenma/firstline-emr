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
| T6 | The review CSV opens with Arabic intact in a spreadsheet and survives a save | yes | 0B | open |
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
