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
| T4 | Real web pages mirror with the CSS step alone, except transforms, slide-ins and placed pop-ups | yes | 0C | open |
| T5 | With the setting unset, builds are equal to `main` (no lookup call, same HTML) | equal | 0A | equal, against the base of the branch (97579809). Phone bundle: the same bytes. Web: same file names, same stylesheet, 2,448 of 2,449 compiled files the same (the one holds the new row of the settings list); seven pages the same once the build id is replaced (→ Phase 0, A) |
| T6 | The review CSV opens with Arabic intact in a spreadsheet and survives a save | yes | 0B | open |
| T7 | A browser's own page translation leaves `translate="no"` values alone | yes | 1B | open |
| T8 | An Arabic web font with an open licence covers the letters and marks the texts use | yes | Phase 2 web package | open |
| T9 | Print preview in Arabic keeps doses left to right | yes | 1B | open |
| T10 | iOS shows translated system dialogs once the languages are declared | yes | Phase 6 | open |
| T11 | The catalog script per language is cached and does not slow the first page | under 100 KB compressed for the staff catalog | 0C | open |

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

### Phase 1

(empty)
