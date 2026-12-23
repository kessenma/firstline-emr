# Contract: what every languages package agrees on

Only the lead edits this file. A package that needs a change writes it under "Needs from lead".
Decisions (D…) and findings (F…) are in `README.md`; questions (Q…) in `questions.md`.

Changed by package 0A (`lang-p0-contract`), which built the facade and the marker. Each
change is marked **(0A)** where it stands:

- No Lingui. The facade has its own small message formatter (→ The facade).
- `<T>` and `<Clinical>` come from `@firstline/shared/i18n/react`, not from the main entry.
- `parseClinicalNumber` also returns the text it understood, and five named refusals.
- `clinicalDateOr` keeps English dates as they are today (Q12).
- The marker reads the code with the TypeScript compiler; three more rules keep it off values
  that are stored or compared (→ The marker).
- No jest config lines are needed. `.gitattributes` covers the three catalog files only.

Changed by package 0B (`lang-p0-tools`), which built the tool. Marked **(0B)** where it stands:

- A row's id also holds the language, so a file of one language cannot be taken in as the other.
- The audience of a text is the most exposed of all its places, not that of its first file.
- Rows whose English text is gone are kept aside in `review/<lang>.gone.csv`, not deleted.
- The patient tables' texts are shown in the note; they become drafts only when asked for.
- `export` needs `--out`; `status --strict` exits with 1 when the list of texts is stale.
- The glossary has more kinds of word and 280 rows (→ Glossary).

## Languages

| Code | Name shown in the picker | Direction | Tag given to formatters | Patient language name |
|---|---|---|---|---|
| `en` | English | ltr | `en` | English |
| `ar` | العربية | rtl | `ar-u-nu-latn` | Arabic |
| `de` | Deutsch | ltr | `de` | German |

- `UiLanguage = "en" | "ar" | "de"`. English is the source and the fallback.
- A language name in the picker is written in that language and never translated.
- Patient languages keep their stored names (`PATIENT_LANGUAGES` in
  `packages/shared/src/org/types.ts`, `Languages` in `packages/shared/src/constants/languages.ts`).
  Phase 1 adds `German` to both. `uiLanguageOf(patientLanguage)` maps Arabic → `ar`, German →
  `de`, everything else → `en`.

## How a string is marked

English text in the source is the message. There are no invented keys (D2).

| Case | In the source | Who adds the mark |
|---|---|---|
| Text in a rendered place: JSX text, a read attribute (`placeholder`, `title`, `label`, `aria-label` ...), a literal in a JSX `{}`, an argument of `Alert.alert` / toast / `setError`-like calls, a label next to an icon | nothing; the file stays as on `main` | the build-time marker |
| A label kept in a list of constants, outside any render | `label: msg("Clinician")` | by hand |
| A sentence the marker cannot join (words around an element, a computed value, a template with a call) | `t("Checking {host}…", { host })` or `<T>No link? Send this code to the bot: <Code>{code}</Code></T>` | by hand |
| A plural | `plural(count, { one: "# patient", other: "# patients" })` | by hand |
| Same English, different meaning | `t("Order", undefined, { context: "verb" })` | by hand |
| Text that must never be translated in a rendered place | `translate="no"` or `data-i18n-skip` on the element, `<Clinical>` wrapper (both clients), or `// i18n-auto: off` on a line of its own in a file | by hand |

Rules for hand marks:

- Arguments are string literals. No variables as messages, no string building.
- Values go in by name: `{ name }`, `{ count }`. Names are words, not numbers.
- A clinical value is formatted first, then passed: `{ dose: clinicalNumber(1.5), unit: "mg" }`.
- Never `, number`, `, date` or `, time` inside a message. The tool's `check` refuses them.
- `msg()` only marks. The text is translated where it is shown, with `t(label)`.

## The facade: `@firstline/shared/i18n`

Screens import from here only.

**(0A)** There is no Lingui. The facade formats messages itself (`engine.ts`, about 250
lines). Reasons, each seen in 0A:

- The web image and the CLI build link `packages/shared` as plain source and install nothing
  for it (`apps/web/Dockerfile`). A package imported by the facade would have to be added to
  every app that uses shared code.
- Lingui's core asks `Intl.PluralRules` and `Intl.NumberFormat` (read in its 6.13.0 build).
  The phone's engine has no `PluralRules` (F5), and a count printed by `Intl.NumberFormat`
  follows the device, which D8 forbids.
- It is ESM only: the phone's jest needed config changes (F6). Now it needs none.
- The translation tool loads the same formatter in plain Node, with no build step.

Main entry, `@firstline/shared/i18n` (imports no package and no React, so server code and the
CLI can use it):

```ts
type UiLanguage = "en" | "ar" | "de";
type Message = string | MessageDescriptor;            // msg() returns a MessageDescriptor
type MessageValues = Record<string, string | number | null | undefined>;

t(message: Message, values?: MessageValues, opts?: { context?: string }): string
msg(message: string, opts?: { context?: string }): MessageDescriptor   // { message, context? }
plural(count: number, forms: { one: string; other: string }, values?: MessageValues): string

getLanguage(): UiLanguage           dirOf(lang): "ltr" | "rtl"        isRtl(): boolean
clinicalNumber(n: number, maxDecimals?: number): string               // "1.5", Latin digits
parseClinicalNumber(text: string | null | undefined):
  | { ok: true; value: number | null; text: string }                  // text: as clinicalNumber prints it
  | { ok: false; reason: "not-a-number" | "ambiguous" | "grouping" | "mixed-digits" | "too-long";
      readings?: number[] }                                           // both readings of an ambiguous input
clinicalDate(d: Date | string | null | undefined, style?: "date" | "dateTime" | "time"): string   // "4 Mar 2026"
clinicalDateOr(englishToday: string, d, style?): string               // English: the text shown today (Q12)
uiLanguageOf(patientLanguage: string | null | undefined): UiLanguage

// For the code that sets the language up (0C web, 0D phone), not for screens:
createI18n(lang, catalog?): I18n     // { lang, dir, t, plural, has }; one per request on a server
setLanguage(lang, catalog?): I18n    // browser and phone: makes one and makes it the active one
setActiveI18n(i18n | null): boolean  // false on the web server, where no module may hold a language
currentI18n(): I18n                  offeredLanguages(setting): UiLanguage[]    // reads UI_LANGUAGES
messageKey(message, context?)        pluralMessage(forms)         LANGUAGE_NAMES    UI_LANGUAGES
isolate(text)   stripIsolates(text)  FSI  LRI  PDI                pluralCategory(lang, n)
parseMessage  placeholdersOf  plainPlaceholdersOf  hasIcuChoice   // for the tool's `check`
```

`@firstline/shared/i18n/react` **(0A: its own entry, because it imports React)**:

```tsx
<T>…children…</T>               // rich text; children are the message. Props message, values,
                                // components and context are filled in by the marker
<Clinical>…</Clinical>          // never translated, own direction
```

- `@firstline/shared/i18n/auto` exports `__t` (gives text), `__tx` (gives what React draws:
  used for JSX text with values in it) and `I18nContext`. Only generated code calls the two
  functions. It has two flavours chosen by the `react-server` export condition (server
  components: `auto.server.ts`, which also exports `setRequestI18n(i18n)` and
  `getRequestI18n()`) and the default (browser, phone, tests). The server flavour can also be
  imported by name: `@firstline/shared/i18n/auto.server`.
- Web, server components: 0C calls `setRequestI18n(createI18n(lang, catalog))` once per
  request (it is kept in React's per-request `cache`). Browser components and the server's
  HTML pass of them read `I18nContext`: 0C's provider gives it a value.
- Server pages, route handlers and server actions: `const { t, lang } = await requestI18n()`
  from `apps/web/lib/i18n/server.ts`, then use that `t`. Never a module-level language on the
  server (F9): `setActiveI18n` refuses there.
- With no catalog loaded every function returns the English text with its values filled in.
  That is the state of every test (D17). The same holds for one message that is missing from
  a loaded catalog (F8 cannot happen: there is no second code path for production).
- Plural rules for the three languages are written out in `pluralRules.ts` and always used;
  `Intl.PluralRules` is never asked (F5). A test compares them with the real one for 0..1200.
- A count printed by `#` goes through `clinicalNumber`: Latin digits, no grouping.

## Values that never change with the language (D8)

| Kind | Rule |
|---|---|
| Digits | Latin (0-9) everywhere, display and input |
| Decimal mark | point on display. Input accepts point, comma, Arabic decimal mark and Arabic or Persian digits (one script per number), then shows the normalized value (`text` of the parse result) |
| Grouping | none in clinical values. `1.500` and `1,500` are refused as `ambiguous`, with both readings; `1 000`, `1,234.5` and the Arabic thousands mark as `grouping`. The full table of inputs: `testing.md` |
| Units, drug names, codes (ICD, LOINC, RxNorm), record numbers, phone numbers, e-mail addresses | never translated, always left to right |
| Dates | Gregorian, always. Arabic and German: `4 Mar 2026` with the month name from the catalog (context `month`). English: as today (Q12); a screen that prints a date wraps it as `clinicalDateOr(textShownToday, date)`. Dates of birth go through the existing helpers in `packages/shared/src/patient-utils/` |
| Times | 24 hours in Arabic and German; English as today (Q12) |
| Device formatter | never asked for a clinical value (`toLocaleString`, `Intl.NumberFormat`, `Intl.DateTimeFormat` with the device or UI locale) |

Parts that never mirror in Arabic: number pads, the anesthesia grid and timers, charts and
graphs, phone and code inputs, media and audio scrubbers, signatures, the prescription table's
dose columns. Each is wrapped left to right (`dir="ltr"` on the web, a fixed-direction view on
the phone) by the package that owns the area.

## Mixed direction (D10)

- A string value put into an Arabic message is wrapped in FSI … PDI (U+2068, U+2069).
- English shown because no translation exists, on an Arabic screen: LRI … PDI (U+2066, U+2069).
- Text a person typed (notes, names, messages, admin texts): `dir="auto"` on the web; on the
  phone the text's own direction (`writingDirection: 'auto'`).
- Clinical values: `<Clinical>` → `<bdi translate="no" dir="ltr">` on the web; on the phone
  the text is wrapped in LRI … PDI when the screen is right to left **(0A)**.
- Tests that compare text in Arabic strip these marks with `stripIsolates()` from the facade.

## Catalogs and files

All under `packages/shared/` so the web image, the phone bundle and the tests see the same files.

| File | Made by | Holds |
|---|---|---|
| `packages/shared/src/i18n/catalogs/source.jsonl` | tool `extract` | every English message: text, context, where it appears (file and line, up to 5), kind, audience. One line each, sorted. **(0B)** also: plural forms, safety reasons, the apps it is in, the count of places, `skip` when there is nothing to translate, the source of each value, the patient tables' texts |
| `packages/shared/src/i18n/review/ar.gone.csv`, `packages/shared/src/i18n/review/de.gone.csv` | tool `extract` **(0B)** | rows whose English text left the apps while they held a translation. Written only when there is such a row. If the text comes back, so does the row |
| `packages/shared/src/i18n/review/ar.csv`, `packages/shared/src/i18n/review/de.csv` | tool `export` / `import`; people edit them | **source of truth for translations** and their review state |
| `packages/shared/src/i18n/catalogs/ar.json`, `packages/shared/src/i18n/catalogs/de.json` | tool `import` | what the apps load: `{ "<English>␟<context>": "<translation>" }`, one entry per line, sorted. Never edited by hand |
| `packages/shared/src/i18n/review/status.json` | tool `status --write`, and every `extract` and `import` **(0B)** | counts per language and audience: `languages.<lang>.draft`, `.rows`, `.unreadPatientOrSafety`, `.all`, `.safety`, `.audience.<name>` (each `new`, `machine`, `reviewed`, `question`), and `source` |
| `packages/shared/src/i18n/glossary.csv` | people, through the tool's `check` | one translation per term |
| `.gitattributes` | lead | `merge=union` for `source.jsonl`, `ar.json`, `de.json`. Not for the review files: two edits of one row must show as a conflict **(0A)** |

Message format: ICU MessageFormat (`{name}`, `{count, plural, one {…} other {…}}`,
`{x, select, …}`). Key: the English text, then U+241F and the context when there is one
(`messageKey()`).

**(0A)** What the formatter reads: `{name}`; `plural` with the six categories, exact matches
(`=0`), `offset:` and `#`; `select`; one inside another; ICU quoting with `'`. What it does
not read, on purpose: `selectordinal`, `, number`, `, date`, `, time`. A message that uses
them does not parse (`parseMessage` throws), and the tool's `check` must refuse it. At run
time a translation that does not parse is not shown: the English is.

0A added the files empty (the review files hold their header row and the byte order mark).

### The review file

UTF-8 with a byte order mark, comma separated, one header row, no line breaks inside a cell
(`\n` is written as the two characters). A spreadsheet opens it as is.

| Column | Meaning |
|---|---|
| `id` | short stable id of the row (`r` and ten hex digits: hash of language + English + context + plural form **(0B)**). Never edited |
| `audience` | `patient`, `clinical`, `admin`, `it` |
| `safety` | `yes` for doses, orders, allergies, anesthesia, consent; else empty |
| `english` | the source text. Never edited |
| `form` | empty, or the plural form this row is (`one`, `other`; Arabic: `zero`, `one`, `two`, `few`, `many`, `other`) |
| `translation` | the text in this language |
| `where` | where it appears: area and screen, in words, plus the first file (`Web › Patient chart › Medications › Dose card — apps/web/…`). The file that is sent out adds the texts next to it on screen **(0B)** |
| `note` | context for the translator, written by the tool: the meaning, the plural form and its numbers, each value with an example, terms to keep as written, why it is a safety text, what patients see today. The file that is sent out adds the glossary's words. What a person adds stands at the end, after `//` **(0B)** |
| `status` | `new` (no translation), `machine` (machine draft, unread), `reviewed`, `question` (reviewer is unsure; note says why) |
| `reviewer` | initials or a name the reviewer agrees to see in a public repository |
| `reviewed_on` | date |
| `previous` | the translation the row had before its English changed (a suggestion) |

Order of rows: `safety` first, then `patient`, `clinical`, `admin`, `it`; inside each by `where`.

**(0B)** How a cell is written: quotes only where needed; a line break as `\n`, a tab as `\t`,
a backslash as `\\`; a cell that starts with `=`, `+`, `-` or `@` gets a space in front, so a
spreadsheet does not read it as a formula (the reader takes the space away). Lines end in `\n`.

Rules the tool holds:

- A plural message is one row per form; `import` joins them into one ICU message.
- Placeholders and tags in `translation` must be the same set as in `english`.
- A `reviewed` row whose English changes becomes `new`, with the old text in `previous`.
- A term the glossary marks "never translate" must appear unchanged in the translation.
- `import` writes the canonical file again (sorted, quoted the same way), so a file that came
  back from a spreadsheet makes a small diff.

**(0B)** Also held, each with a test:

- A translation parses with the facade's own formatter. `#` may be left out of a plural
  form only where one number is meant (`zero`, `one`, `two`).
- Never in a translation: Arabic or Persian digits, direction control characters
  (U+202A to U+202E, U+2066 to U+2069: the apps add these), Arabic letters in the German file.
- A translation is stored trimmed and with composed letters; space at the ends of the English
  is put back when the catalog is written.
- A plural reaches the catalog only when every form of the language has a text.
- A text only the patient tables hold stays out of the catalogs. Its values are written the
  table's way (`{org}`, `{{org.name}}`) and must be the same ones.
- A text with nothing to translate (only never-translate terms, product names, a format hint
  such as `YYYY-MM-DD`) gets no row.
- A returned file is read by row id and column name, whatever its shape. A row that cannot be
  taken is listed with the reason and changes nothing; a reviewed row is never replaced by a
  text without a review mark. The full table: `packages/shared/src/i18n/review/README.md`.
- A patient table's text that breaks a rule (Telegram in Arabic letters) is reported by
  `check`, not refused.

### Draft state of a language (D7)

- A language is `draft` while any row with `safety = yes` or `audience = patient` is not
  `reviewed`. `status.json` holds the result; the picker reads it.
- Lifting "draft" is the tool's verdict, not a hand edit.
- Patient side: the seven patient languages besides English that exist today keep working as
  today. A patient language added by this feature is offered only when the server lists it in
  `PATIENT_DRAFT_LANGUAGES` (Phase 5 turns this into an admin switch), until it is no longer draft.

### Audience of a string

By the files it is in, by this table (the tool holds it, in
`packages/shared/i18n-tools/classify.cjs`). **(0B)** A text used in several places takes the
most exposed audience: patient, then clinical, then admin, then it.

| Path starts with | Audience |
|---|---|
| patient tables (`recon.md` R2), `apps/web/components/telegram-patient/`, `apps/web/components/rxQrCode/`, `apps/web/components/patient-chart/videocall/PatientVideoCall.tsx`, `packages/shared/src/patient-portal/`. **(0B)** also `apps/web/components/org/PatientFooter.tsx`, `apps/web/components/legal/`, and the pages `apps/web/app/telegram-patient/`, `apps/web/app/patient-privacy/`, `apps/web/app/new-patient/telegram/`, `apps/web/app/rx-order/patient/`, `apps/web/app/call/` | patient |
| `apps/web/components/adminDashboard/`, `apps/mobile/src/components/admin/`, `apps/mobile/src/screens/admin/`, `packages/shared/src/admin/`. **(0B)** also `apps/web/app/admin/` | admin |
| `packages/shared/src/server-config/`, `apps/web/app/setup/`, admin sections `powersync`, `data-exchange`, `translation-service`, `database-backups`, `image-storage`, `server-setup`. **(0B)** also `verify-auth-migration` and the phone's names for the same sections | it |
| everything else | clinical |

`safety = yes`: files under `anesthesia`, `Medications`, `medications`, `rxQrCode`,
`clinical-lists`, allergy and consent components, and any message holding `{dose}`, `{unit}` or
`{drug}`.

**(0B)** As built, a text is a safety text for one or more of these reasons; the note of its
row names them:

| Reason | By place | By words |
|---|---|---|
| `anesthesia` | a path with `anesthesia` | anesthesia, sedation, airway, intubation, tourniquet, fasting |
| `medication` | medication, prescription and medical order folders, `rxQrCode` | prescribe, medication, medicine, drug, refill, pharmacy, dispense |
| `dose` | | `{dose}`, `{unit}`, `{drug}`, `{strength}`, `{amount}`, `{rate}`; dose, dosage, mg, mcg, mL, strength, infusion, bolus |
| `order` | | order, ordered |
| `allergy` | | allergy, allergic |
| `clinical list` | `clinical-lists`, allergy components | |
| `consent` | consent components, legal texts | consent |
| `sign-in` | sign-in, two-step, forgotten password and session screens | locked, too many attempts, sign in or out, password, verification code, passkey, recovery code |
| `deleting` | delete patients, clear test data | delete, erase, wipe, permanently, cannot be undone, discard, revoke, deactivate, overwrite |
| `key term` | | a glossary term whose note says "Safety" |

The first file for a native speaker is `export <lang> --only patient,safety`.

## The tool

`node packages/shared/i18n-tools/cli.cjs <command>` (plain Node, no build step).

| Command | Does |
|---|---|
| `extract` | Runs the marker over `apps/web`, `apps/mobile/src`, `packages/shared/src` (no tests), adds hand-marked strings and the patient tables, writes `source.jsonl`. Adds new rows to each review file as `new`, moves vanished ones out. **(0B)** Also reads `apps/mobile/App.tsx`; writes the catalogs and `status.json`; `--dry-run`; `--take-table-texts` puts the patient tables' texts into empty rows as `machine` |
| `export <lang> --out <file> [--only patient,safety] [--status new,machine]` | Writes a review file for sending. **(0B)** `--out` is needed, so the file does not land in the repository |
| `import <lang> <file> [--reviewer <name>] [--date <day>] [--dry-run]` | Reads a returned file, applies changed rows, regenerates the catalog. **(0B)** Prints what was taken and what was not; rows not taken are written to `<file>.not-imported.csv`; exits with 1 when any row was not taken |
| `status [--write] [--strict]` | Counts: strings, hand-mark leftovers per area, `new` / `machine` / `reviewed` per language and audience, draft or not. **(0B)** Says whether `source.jsonl` is still what the code holds; `--strict` exits with 1 when it is not |
| `check` | ICU parses, placeholders match, glossary rules, no clinical formats in messages, catalogs equal to the review files. **(0B)** Reads the committed files only. Reports, without failing: glossary words not used, numbers that differ, patient table texts that break a rule |
| `mark --write <path>` | Phase 8 only: writes the marks into source files |

Tests that keep it honest (in `packages/shared`, run by `bun test`):

- `source.jsonl` equals a fresh extract (so new English from `main` fails this test until
  `extract` is rerun: that is how it shows up, D6).
- `check` passes.
- With the marker on and English active, a sample of real files renders the same text as with
  the marker off.

**(0B)** As built: `packages/shared/src/i18n/catalogs/source.test.ts` holds these three on this
repository (the third compares each marked file with its unmarked self after compiling, every
eighth file; `english.compareApps(root, 1)` does all). `packages/shared/src/i18n/review/tool.test.ts`
runs the tool on a small made-up repository: the round trip, every spreadsheet shape, every
refusal. Every command takes `--root <dir>`, and the tests `I18N_ROOT`, to work on another checkout.

The tool's parts, all beside `cli.cjs`: `sources.cjs` (finds the texts), `tables.cjs` (reads the
patient tables), `classify.cjs` (audience, safety, the place in words), `glossary.cjs`,
`rows.cjs` (rows, what a translation must hold, catalogs, counts), `returned.cjs` (takes a
returned file in), `checks.cjs`, `csv.cjs`, `repo.cjs` (the files and the steps), `english.cjs`.

## The marker (build step)

`packages/shared/i18n-tools/automark.cjs`, run by `automark-loader.cjs` before the normal
compile: Turbopack rules and a webpack `pre` rule in `apps/web/next.config.mjs`, an rspack `pre`
rule in `apps/mobile/rspack.config.mjs`. Not in jest, not in `bun test`.

- Marks only inside functions, never at module scope.
- Skips `app/api`, tests, `node_modules`, everything under `packages/shared` (hand marks
  only), files with `// i18n-auto: off`, elements with `translate="no"` or `data-i18n-skip`,
  `<code>`, `<pre>`, `<kbd>`, `<samp>`, `<style>`, `<script>`, `<Clinical>`.
- `<T>` is compiled, not skipped: the marker fills in its `message`, `values` and
  `components`; the children stay as written.
- Reports what it leaves, with the reason (`recon.md` R8 has the spike's numbers, `testing.md`
  the numbers of the marker as shipped).
- Off unless `UI_LANGUAGES` lists more than English (D20): then the build is as on `main`.
  `packages/shared/i18n-tools/setting.cjs` reads the setting for the build configs
  (`markerOn(setting)`); a test holds it equal to the facade's `offeredLanguages`.

**(0A)** How it works, for the packages that call it:

```js
const { transform, shouldMark, comparedTexts, appRootOf } = require("@firstline/shared/i18n-tools/automark");
transform(source, filename, opts?) ->
  { code, changed,
    messages:  [{ message, kind, line, start }],   // kind: text | mixed | attr | expr | call
    leftovers: [{ why, text, line }],
    handMarks: […],                                 // t, msg, plural, <T> found in the file
    ranges, error? }
// opts.runtime   module the lookup calls come from (default "@firstline/shared/i18n/auto")
// opts.compared  Set of texts the app's code compares; left out, it is read from disk
```

- It parses with the TypeScript compiler (`typescript`, already in the repository; a dev
  dependency of `packages/shared`). No Babel. It edits the text in place, so unmarked
  characters and line numbers stay as they were.
- **Call it with the real path of the file.** From the path it finds the app (the nearest
  folder with a `package.json`) and reads which texts that app compares. A made-up path
  switches that rule off without a word.
- Never marked, because it is stored, compared or sent: object keys, `className`, `style`,
  `id`, `key`, `testID`, `data-*`, `href`, `value`, `name`, `type`, routes, operands of `===`
  and `case`, arguments of any call that is not a show call (`fetch`, `router.push`,
  `console.*`, analytics), templates outside a rendered place.
- A text that the code compares anywhere in the app (`===`, `case`, `includes`, `startsWith`)
  is not marked where it is handed on: as a prop of a component, or to a state setter. It is
  left with the reason "the code compares this text". Found in 0A:
  `user-profile/ProfileField.tsx` compares its `label` with `"Account Type"`.
- Read attributes: the list `READ_ATTRS` in the file (46 names). An attribute named like one
  (`…Label`, `…Text`, `…Message`) that is not on the list is reported, not marked.
- A placeholder that is only an example address (`name@example.com`, `https://…`) is left.
- A label next to an icon is one sentence: `<Button><Plus /> Add vitals</Button>`.
- Leftover reasons: `words around an element`, `text next to a computed value`,
  `template with a call or sum inside`, `sentence joined with +`, `hand plural`,
  `the code compares this text`, `attribute not on the read list`, `braces`, `module scope`,
  `text the compiler reads differently`, `attribute text the compilers read differently`,
  `parse error`.
- In a build the lookup functions are renamed by the bundler: count calls by the module they
  go to, not by `grep __t` (`testing.md` → Phase 0 says how).

## Web specifics

- Server: `requestI18n()` reads the `fl_lang` cookie, then `Accept-Language`, then the default.
  The root layout sets `<html lang dir>` from it.
- Browser: one cached script per language (`/api/i18n/<lang>.<hash>.js`) loads the catalog
  before the app starts. The page itself carries only the language code (F25).
- CSS: `apps/web/lib/i18n/logicalCss.cjs` runs after Tailwind in `apps/web/postcss.config.js`,
  only when `UI_LANGUAGES` lists more than English. It keeps `left: 50%` centring and keyframes
  physical. A class `physical` (or the attribute `data-physical`) on an element opts its own
  rules out. `rtl:` variants are for transforms, animations and icons that point.
- **(0A)** `UI_LANGUAGES` is read twice: when the app is built (marker and CSS step) and when
  it runs (which languages are offered). It is in the server settings registry
  (`packages/shared/src/server-config/registry.ts`). The web image does not pass it to the
  build yet: `apps/web/Dockerfile` needs an `ARG UI_LANGUAGES` before a deployed build can
  have the marker on.
- **(0A)** Tailwind reads every file under `apps/web`, tests too. A new class name spelled in
  any new file is added to the stylesheet, which changes the build with the setting unset.
- **(2, web direction)** Radix parts (select, tabs, radio group, scroll area, menus, slider)
  do not read the page's `dir`. `I18nProvider` wraps the app in Radix's `DirectionProvider`
  with the page's direction. A page that has its own direction (the patient's prescription
  page) wraps itself the same way.
- **(2)** The value rule as built. Text: `<Clinical>` around every value with its unit, drug
  name, dose, record number, code, phone number and date written with digits. A row of fields
  that together are one value (systolic / diastolic, number and unit menu, country code and
  number): `ClinicalRow` (`apps/web/components/i18n/ClinicalRow.tsx`), which also gives Radix
  parts inside it left to right. Text a person typed that stands beside a label: `<bdi>`.
  `apps/web/lib/i18n/clinicalValues.test.ts` fails on a value drawn outside these; what it
  cannot see is written at its top.
- **(2)** `apps/web/lib/i18n/rtlCss.ts` holds the few rules a right-to-left page needs on top
  of the CSS step. `I18nProvider` adds them to the page, so they exist only while languages
  are offered, and every rule starts at an element that says `dir="rtl"`.
  - A block takes the direction of its first letter (`unicode-bidi: plaintext`). English shown
    for lack of a translation then reads as on the English screen. Elements with a `dir` of
    their own and `<bdi>` are left out.
  - Icons that point (arrows, chevrons, send, external link, log in and out, undo) are flipped
    by their lucide class name. Icons that are things do not flip. `data-no-flip` on an icon,
    or `dir="ltr"` above it, keeps it as drawn.
  - Slide-in panels, toasts, the switch and the moving arrow on the home cards go the other way.
- **(2)** Held left to right whole: the anesthesia page grid and print sheet, the phone number
  field.

## Phone specifics

- Language store in `apps/mobile/src/i18n/`: storage (MMKV), device language on first start,
  catalogs bundled.
- Direction: `I18nManager.forceRTL(lang === "ar")` when it differs from the running mode, then
  the "close and reopen" notice. Left and right style values are swapped by React Native itself.
- Phase 6 adds the native declarations (F17) so system dialogs follow and the system's per-app
  language setting works.

**(0D)** What the phone wiring package built. Tests are in `apps/mobile/src/i18n/__tests__/`.
None of it was seen on a simulator or a device.

**Offered languages: the build and the server must agree.**

| Build | Server the phone points at | Offered | Picker row |
|---|---|---|---|
| `UI_LANGUAGES` unset when bundled | anything | English | absent |
| bundled with `en,ar,de` | says nothing (no profile cached yet, or an older server) | English | absent |
| bundled with `en,ar,de` | English only | English | absent |
| bundled with `en,ar,de` | `en`, `de` | English, German | shown |
| bundled with `en,ar` | `en`, `ar`, `de` | English, Arabic, German | shown |

- The build's setting only turns the marks on. A build with marks carries the catalogs of
  all three languages and does not know which ones its `UI_LANGUAGES` named, so among them the
  server decides (last row). Telling the app the build's own list needs a build constant in
  `apps/mobile/rspack.config.mjs`, the lead's file.
- The server's list is read from the cached organization profile, field `uiLanguages`
  (an array of codes). **That field does not exist yet**, so today every phone build offers
  English only and shows no picker, also a build with marks. Three places outside this
  package have to carry it:
  1. the server's answer at `/api/org/profile` (`apps/web/lib/org/profile.ts`), from the
     same setting the web reads;
  2. the type `PublicOrgProfile` in `packages/shared/src/org/types.ts`;
  3. the phone's reader `parseOrgProfile` in `apps/mobile/src/utils/orgProfile.ts`, which
     keeps only the fields it knows and so drops a new one before it is cached.
- Why both: a build without marks cannot translate anything, and a server set to English must
  not get a picker from a phone.
- The build is told apart at run time by `apps/mobile/src/i18n/buildMark.tsx`: it holds one
  word of screen text and checks whether drawing it asks the translator. A test runs the real
  marker over that file.
- The catalogs and the facade are in every bundle, also an English-only one (they are not
  read there). The whole addition to an English-only bundle is 62 KB today, unminified; with
  real catalogs it grows by their size. Leaving them out needs the same build constant.

**The choice.**

- Per phone, not per account and not per server. MMKV key `ui_language`, written only when the
  person picks. Sign-out, a switch of account or server and leaving the demo keep it: nothing
  in the app empties the key-value store, and a test fails if that changes.
- Start: the stored choice if it is offered here, else the first of the device's languages
  that is offered, else English. The device's language is never stored.
- A stored choice that is not offered (another server, an older build) is passed over and
  kept; it counts again where the language is offered.
- `startLanguage()` runs while `App.tsx` loads, before any component exists: storage and the
  cached profile only, nothing awaited, no network. The catalog is read from the bundle in the
  same call, so the first frame is in the stored language.
- What "failed" can mean on the phone, and what happens:

  | Case | The app |
  |---|---|
  | stored value damaged or not one of our codes | counts as no choice; the value is left alone |
  | storage cannot be read | English |
  | chosen language not in this build, or not offered by this server | device language if offered, else English |
  | catalog file unreadable, empty, or with entries that are not text | the language and its direction stay; text without a usable entry is English, each one a left-to-right run |

**Direction.** This replaces the one-line rule above.

- `decideDirection()` in `direction.ts` is pure. `directionEffect.ts` is the only file that
  calls `I18nManager` or shows the notice.
- Both switches follow the app's language: Arabic sets `allowRTL(true)` and `forceRTL(true)`,
  English and German set both to `false`. So an Arabic phone does not mirror an English app.
- React Native reads the switches when the app starts. After a pick the texts drawn from then
  on change at once; the layout changes when the app is closed and opened again. The notice
  ("Close and reopen the app") says so. The app does not restart itself.
- MMKV key `ui_direction_asked` (`rtl` or `ltr`) holds what was last asked for. With it a
  start can tell "asked, and it did not hold" (ask again, no notice) from "never asked" (ask,
  and show the notice if this run is the other way), so nobody sees the notice at every start.
- An English-only build never calls `I18nManager` on a phone that never asked. On a phone that
  ran a build with languages before, it gives React Native its defaults back once.
- The full table is the test `direction.test.ts`; a copy with what the person sees is in
  `testing.md` → Phase 0, D.

**Builds.** The marker reads `UI_LANGUAGES` from the environment the JS bundle is made in.
Neither native build passes it today:

| Build | Where the bundle is made | Where the variable must be |
|---|---|---|
| iOS (Xcode, fastlane) | the "Bundle React Native code and images" phase in `apps/mobile/ios/FajrEMR.xcodeproj/project.pbxproj`; it sources `ios/.xcode.env` and `ios/.xcode.env.local` before it calls `rock bundle` | an `export UI_LANGUAGES=…` line in `ios/.xcode.env` (versioned, every build) or `.xcode.env.local` (one machine). Whether a variable set only in the shell that starts `xcodebuild` reaches the phase was not checked |
| Android (Gradle) | the `react { }` block of `apps/mobile/android/app/build.gradle` runs `rock bundle` through `cliFile` | the environment Gradle runs in (a running Gradle daemon keeps the environment it started with). The bundle task does not list the variable as an input, so after a change of value Gradle may reuse the old bundle: clean, or make it an input |
| Dev server | `rock start` (`scripts/start.sh`) | the shell that starts it |

## Server-made text (Phase 5, D12)

- Error answers: `{ error: "<English as today>", code: "<area>.<what>", params?: {…} }`. Codes are
  lower case, dot separated, never reused. The English text stays for old clients, logs and
  tests.
- Clients: `t(codeMessage(code), params)` when the code is known, else the server's text.
- Text the server sends to a person (push, e-mail, bot): `const { t } = i18nFor(lang)` with the
  receiver's language; the same catalogs.

## Glossary

`packages/shared/src/i18n/glossary.csv`, columns: `term_en`, `ar`, `de`, `never_translate`
(`yes` or empty), `part` (noun, verb, label), `note`, `status`. One row per meaning. Written
before any bulk translation (Phase 0 E). A seed of the first terms is in `glossary.md`.

**(0B)** As it is (280 rows, written by 0E) and as the tool reads it:

- `part` is one of `noun`, `verb`, `label`, `button`, `status`, `unit`, `abbreviation`, `name`.
  A context may follow a colon (`noun: medication`). `term_en` and `part` together are one
  meaning; `check` refuses the same meaning twice.
- The file starts with a byte order mark. Unit keys are case sensitive (`ml` and `mL`).
- Tags at the end of `note`: `[unsure: de]`, `[gender: ar]`, `[src: S12]`, `[ar: table]`. A note
  with the word "Safety" makes every text holding the term a safety text.
- A never-translate row has empty `ar` and `de`. A unit is looked for only where a unit stands:
  after a number or a value (`5 mg`, `{dose} mg`), between brackets or slashes, or as the whole
  text. So the unit `in` is not found inside a sentence.
- Drug names are read from `packages/shared/src/anesthesia/catalog.ts` as never-translate
  terms, not copied into the glossary. Two entries name a kind of drug and are translated like
  any word: "Antibiotic", "Lipid emulsion 20%".
- `Telegram` is never translated in the catalog. The patient tables write it in Arabic letters
  today: `check` reports those texts and does not fail on them.
- `check` reports a translated row whose English holds a glossary term while the translation
  lacks the glossary's word. It is a report: `testing.md` → Phase 0, B says how noisy it is.

## Files this feature creates

The plan names these paths; they do not exist on `main`.

- `packages/shared/src/i18n/index.ts`, `packages/shared/src/i18n/core.ts`,
  `packages/shared/src/i18n/auto.ts`, `packages/shared/src/i18n/auto.server.ts`,
  `packages/shared/src/i18n/numbers.ts`, `packages/shared/src/i18n/dates.ts`,
  `packages/shared/src/i18n/pluralRules.ts`
- **(0A)** also `packages/shared/src/i18n/engine.ts` (the formatter),
  `packages/shared/src/i18n/react.ts` (`<T>`, `<Clinical>`), `packages/shared/src/i18n/rich.ts`
  (what `<T>` and `__tx` draw), `packages/shared/src/i18n/numbers.cases.ts` (the table of typed
  numbers), `packages/shared/i18n-tools/setting.cjs`
- `packages/shared/src/i18n/catalogs/source.jsonl`, `packages/shared/src/i18n/catalogs/ar.json`,
  `packages/shared/src/i18n/catalogs/de.json`
- `packages/shared/src/i18n/review/ar.csv`, `packages/shared/src/i18n/review/de.csv`,
  `packages/shared/src/i18n/review/status.json`
- `packages/shared/src/i18n/glossary.csv`
- `packages/shared/i18n-tools/automark.cjs`, `packages/shared/i18n-tools/automark-loader.cjs`,
  `packages/shared/i18n-tools/cli.cjs`
- **(0B)** also `packages/shared/i18n-tools/sources.cjs`, `packages/shared/i18n-tools/tables.cjs`,
  `packages/shared/i18n-tools/classify.cjs`, `packages/shared/i18n-tools/glossary.cjs`,
  `packages/shared/i18n-tools/rows.cjs`, `packages/shared/i18n-tools/returned.cjs`,
  `packages/shared/i18n-tools/checks.cjs`, `packages/shared/i18n-tools/csv.cjs`,
  `packages/shared/i18n-tools/repo.cjs`, `packages/shared/i18n-tools/english.cjs`,
  `packages/shared/src/i18n/review/README.md`, `packages/shared/src/i18n/review/tool.test.ts`,
  `packages/shared/src/i18n/catalogs/source.test.ts`
- `apps/web/lib/i18n/server.ts`, `apps/web/lib/i18n/logicalCss.cjs`,
  `apps/web/components/i18n/I18nProvider.tsx`, `apps/web/components/i18n/LanguagePicker.tsx`
- `apps/mobile/src/i18n/index.ts`, `apps/mobile/src/i18n/direction.ts`,
  `apps/mobile/src/i18n/LanguagePicker.tsx`
- `.gitattributes`
