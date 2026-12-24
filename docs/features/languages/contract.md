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

Changed by the package that acts on Kyle's answers of 2026-12-24 (`lang-p6-settings`). Marked
**(6)** where it stands:

- Number, date and time formats are each person's settings; the month by name is the default
  in every language, English too (→ Display formats).
- The Arabic month names come from an organization-wide admin switch (→ Display formats).
- Seven patient languages are drafts with an admin switch each, on by default, and a
  machine-translation line; consent may be given in them (→ Draft state of a language).
- Phone builds from this branch carry the languages (→ Phone specifics, Builds).

Changed by the package that lets the phone learn the offered languages
(`lang-p2-phone-offer`). Marked **(2P)** where it stands:

- The organization profile carries the offered staff languages, `uiLanguages` (→ The
  organization profile's language fields).
- The phone's profile reader keeps that field and `patientDraftLanguages`, known values only.
- A phone bundle knows the languages it was made for: one build constant (→ Phone specifics).
- An English-only phone bundle holds no catalog file, no status file and no language row.
- Where a native build needs `UI_LANGUAGES`, and what makes it build again (→ Builds).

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
<Clinical oneLine>…</Clinical>  // the same, and kept whole when the line wraps (web only)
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
| Digits | **(6)** display: the person's number format (Latin by default, Arabic-Indic when chosen). Input: Latin, Arabic-Indic or Persian, one script per number |
| Decimal mark | **(6)** display: the person's number format (point by default, comma, or the Arabic decimal mark with Arabic-Indic digits). Input accepts point, comma and the Arabic decimal mark whatever the setting, then shows the normalized value |
| Grouping | none in clinical values. `1.500` and `1,500` are refused as `ambiguous`, with both readings; `1 000`, `1,234.5` and the Arabic thousands mark as `grouping`. The full table of inputs: `testing.md` |
| Units, drug names, codes (ICD, LOINC, RxNorm), record numbers, phone numbers, e-mail addresses | never translated, always left to right |
| Dates | Gregorian, always. **(6)** The person's date format, in every language: month by name `4 Mar 2026` (default), `04.03.2026`, `03/04/2026` or `2026-03-04`. Month names: German from the catalog (context `month`); Arabic from the organization's month-name set. A screen that prints a date calls `clinicalDateOr(textShownBefore, date)`; the first argument is no longer shown in any language (it stays so the call sites read as on `main`). Dates of birth go through the existing helpers in `packages/shared/src/patient-utils/`. Patient pages: month by name, no setting |
| Times | **(6)** The person's clock: 24-hour (default) or 12-hour, in every language |
| Device formatter | never asked for a clinical value (`toLocaleString`, `Intl.NumberFormat`, `Intl.DateTimeFormat` with the device or UI locale) |

Parts that never mirror in Arabic: number pads, the anesthesia grid and timers, charts and
graphs, phone and code inputs, media and audio scrubbers, signatures, the prescription table's
dose columns. Each is wrapped left to right (`dir="ltr"` on the web, a fixed-direction view on
the phone) by the package that owns the area.

### Display formats (D21, D22) **(6)**

`packages/shared/src/i18n/formats.ts`, exported from `@firstline/shared/i18n`:

```ts
type NumberFormat = "point" | "comma" | "arabic";          // 1.5 | 1,5 | ١٫٥
type DateFormat = "month" | "dmy" | "mdy" | "iso";         // 4 Mar 2026 | 04.03.2026 | 03/04/2026 | 2026-03-04
type TimeFormat = "24h" | "12h";                           // 14:05 | 2:05 PM
type ArabicMonthNames = "gulf" | "levant" | "both";        // يناير | كانون الثاني | كانون الثاني / يناير
interface DisplayFormats { number; date; time; arabicMonths }
DEFAULT_FORMATS                     // point, month, 24h, gulf
formatsOr(partial): DisplayFormats  // unknown values fall back to the default, one by one
displayNumber(n, maxDecimals?, i18n?): string   // THE display helper for a clinical number
shownNumber(latinText, format): string          // "1.5" as the format writes it
readShownDate(text, i18n?)          // a date as shown, read back (tests and checks only)
```

- The formats travel inside the translator: `createI18n(lang, catalog, formats)`; `i18n.formats`.
  On the web server they come with the request (cookie `fl_formats`, signed-in pages only, and
  the organization's month set), so two requests never share them. In a browser and on the
  phone `setActiveFormats(formats)` keeps the language and changes the formats.
- `clinicalNumber()` stays as it was (Latin, point): stored values, typed-number messages,
  counts in sentences and the tool use it. Only shown clinical values go through
  `displayNumber`.
- The strict reader (`parseClinicalNumber`) never reads the setting. A value shown with three
  decimals (`2.125`, `2,125`) is refused when typed back, never read as a thousand.
- Edit fields are filled with `clinicalNumber` (Latin, point), so saving an untouched form
  never meets a refusal.
- Every format x language pair has a table test for display and for reading back what was
  shown: `packages/shared/src/i18n/formats.test.ts`.
- Where they are chosen: the person's three on the web profile page (card "Numbers and dates")
  and in the phone's Settings; the organization's month set on Admin → Organization Profile,
  card "Arabic month names", drawn only where `UI_LANGUAGES` offers Arabic.

## Mixed direction (D10)

- A string value put into an Arabic message is wrapped in FSI … PDI (U+2068, U+2069).
- English shown because no translation exists, on an Arabic screen: LRI … PDI (U+2066, U+2069).
- Text a person typed (notes, names, messages, admin texts): `dir="auto"` on the web; on the
  phone the text's own direction (`writingDirection: 'auto'`).
- Clinical values: `<Clinical>` → `<bdi translate="no" dir="ltr">` on the web; on the phone
  the text is wrapped in LRI … PDI when the screen is right to left **(0A)**.
  `oneLine` (package 3, web seen) keeps a short value with its unit on one line on the web
  (`white-space: nowrap` on the same element). The phone ignores it. Without the prop the
  element is what it was. Not for long values: they would run out of a narrow screen.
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
- **(6)** Patient side (Q3, Q4, Q17): English and Arabic are read patient languages. German,
  Farsi, Pashto, Turkish, Urdu, Spanish and French are draft (machine-written) patient languages
  (`MACHINE_WRITTEN_PATIENT_LANGUAGES` in `packages/shared/src/constants/patientDraftLanguages.ts`).
  - Each has an admin switch (Admin → Patient Intake → Telegram Bot Settings, card "Patient
    languages written by a machine"), **on by default**,
    stored as the list of languages switched off (`organization_profile.patient_languages_off`).
    Off: read as English for patients and left out of menus, as German was before; the stored
    value never changes. On the web server the list is held by the organization profile's
    cache; browsers and phones get it in the public profile (`patientLanguagesOff`).
  - `PATIENT_DRAFT_LANGUAGES`, when set, still decides German alone (as before). Unset, the
    admin switch decides, and German is on.
  - A patient page in a draft language shows one line, in that language and in English, that a
    machine translated the text (`patientMachineLine()`). The line is a patient text and is
    itself machine-written, listed as not confirmed.
  - Consent may be collected in a draft language: the line stands next to the consent text, and
    `patient_consents.draft_text` is true when the language is a draft and the text shown was
    not marked checked.
- Staff side (Q3): German and Arabic are offered from the start where `UI_LANGUAGES` lists them,
  with the draft label until their rows are confirmed.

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
- Icons that point (back, next, chevrons, send, external link, undo): one helper flips them in
  Arabic. Icons that are things (a phone, a clock) do not flip.
- **(2P)** While the app runs, `UI_LANGUAGES` is read in one place:
  `offeredUiLanguages()` in `apps/web/lib/i18n/offered.ts` (no Next import, so tests load it).
  `apps/web/lib/i18n/server.ts` hands the same function on. A test fails when another file of
  the web app reads the setting.

## The organization profile's language fields

**(2P)** `GET /api/org/profile` is public and is what a phone reads before and after sign-in
(`getPublicOrgProfile()` in `apps/web/lib/org/index.ts`; type `PublicOrgProfile` in
`packages/shared/src/org/types.ts`).

| Field | Value | Present | Absent means |
|---|---|---|---|
| `uiLanguages` | the offered staff languages as codes, English first: `["en","ar","de"]` | only when `UI_LANGUAGES` offers more than English | English only. With the setting unset the answer is the same bytes as before the field existed |
| `patientDraftLanguages` | the draft patient languages switched on, by stored name: `["German"]` (Phase 1 A) | **(6)** when German is on (by default now) | no draft is on |
| `patientLanguagesOff` **(6)** | draft patient languages an admin switched off, by stored name: `["Farsi"]` | only when one is off | every draft language is on |
| `arabicMonthNames` **(6)** | `levant` or `both` | only when not `gulf` | Egypt and Gulf names |

- The server writes both from its settings at each request. Nothing a client sends changes them.
- A client must not trust the fields. The phone's reader (`parseOrgProfile` in
  `apps/mobile/src/utils/orgProfile.ts`) keeps a value only when it is one this app knows,
  written exactly so (`en`, `ar`, `de`; `German`): each once, from the first 20 entries of a
  list. Anything else is dropped, a field with nothing usable is left out, and the rest of the
  profile is read as before. The table of inputs: `testing.md` → Phase 2.
- A new language is added to the server's list and to the app's own list of codes. A server
  that offers a code an app does not know is read by that app as not offering it.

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
| bundled with `en,ar` | `en`, `ar`, `de` | English, Arabic **(2P)** | shown |
| bundled with `en,ar` | `en`, `de` **(2P)** | English | absent |

- **(2P)** The build knows its own languages. `apps/mobile/rspack.config.mjs` writes one
  build constant into the bundle, `__FIRSTLINE_UI_LANGUAGES__`: the languages `UI_LANGUAGES`
  named when the bundle was made, as text (`"en,ar,de"`), or `"en"` when the setting was unset.
  The marker and the constant come from the same list in that file.
  - `apps/mobile/src/i18n/buildLanguages.ts` reads it. `catalogs.ts` counts a language as
    carried only when the build was made for it.
  - Offered = the build's languages that the server also offers. English is always first.
  - A bundle made with a language besides English holds both catalog files; it reads only the
    ones it was made for.
  - Where no bundler ran (every test) the constant does not exist and the build counts as
    carrying all three. The marks decide there, as before.
- **(2P)** The server's list is read from the cached organization profile, field
  `uiLanguages` (→ The organization profile's language fields). The reader keeps known codes
  only. A server from before the field, or with the setting unset, sends none: English, no row.
- **(2P)** The same profile carries `patientDraftLanguages`. The profile store
  (`apps/mobile/src/services/OrgProfileService.ts`) hands it to `setPatientDraftLanguages()`
  with every profile it takes on: the cached one at start, a fetched one, another server's.
  This does not depend on the build: a patient whose language is German reads as German on
  any phone build while the server it points at has switched German on, and as English
  otherwise.
- Why both: a build without marks cannot translate anything, and a server set to English must
  not get a picker from a phone.
- The build is told apart at run time by `apps/mobile/src/i18n/buildMark.tsx`: it holds one
  word of screen text and checks whether drawing it asks the translator. A test runs the real
  marker over that file.
- **(2P)** An English-only bundle holds no catalog file, no review status file and no
  language row (`LanguageRow.tsx`). The code that needs them sits in the `else` of an `if` on
  the constant itself, which the bundler resolves; a helper function in between would keep
  the files in, and a test fails when the `if` is written another way.
  - Against the integration branch before this package, an English-only bundle is 712 bytes
    larger (iOS and Android, unminified): four modules out, one in, five changed.
  - What remains of the feature in an English-only bundle: 14 modules, about 52 KB
    unminified. They are the facade and its engine (27 KB) and the phone's language store,
    direction and build check (25 KB), which `App.tsx` runs at every start. They do not grow
    with the catalogs.

**(2P) Offline.** The phone reads the profile from its own storage at start and asks nobody.
Tests: `offeredFromServer.test.ts`.

| Situation | This run | Next start |
|---|---|---|
| first start, no profile yet, server not reached | English, no row, also on an Arabic phone | the same |
| the first profile arrives and offers Arabic | the row appears at once; the language in use stays | the stored choice or the device language decides |
| the server stops offering Arabic while the app runs in Arabic | the texts stay Arabic, the row goes (or lists what is left) | English; the stored choice `ar` is kept and counts again if the server offers Arabic again |
| the phone is pointed at another server (Settings → Server) | that server's own cached profile decides at once; with none cached: English, no row | as above; the choice belongs to the phone, not to a server |
| the answer is not a profile, or the request fails | the cached profile stays | the cached profile decides |
| the server answers 404 (from before the profile route) | the cached profile is dropped | English, no row |
| the cached copy is damaged | English, no row, no crash | the next good answer replaces it |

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

**Builds.** **(2P)** The marker and the build constant read `UI_LANGUAGES` from the
environment the JS bundle is made in. Unset there, the bundle is English only, whatever the
server offers. The JS-only bundles of this plan were made and compared; **no native build has
been run with the variable**, so the two right-hand columns for iOS and Android are read from
the build files, not seen.

| Build | Where the bundle is made | Where the variable must be | After a change of the value |
|---|---|---|---|
| iOS (Xcode, fastlane) | the "Bundle React Native code and images" phase in `apps/mobile/ios/FajrEMR.xcodeproj/project.pbxproj`. It sources `ios/.xcode.env`, then `ios/.xcode.env.local`, then calls `rock bundle`, in Debug and Release alike | an `export UI_LANGUAGES=en,ar,de` line in `ios/.xcode.env.local` (not versioned, one machine) or in `ios/.xcode.env` (versioned: every build of the branch). The line is in `.xcode.env` as a comment. Whether a variable set only in the shell that starts `xcodebuild` reaches the phase was not checked | the phase lists no output files, so Xcode runs it at every build, and both env files are its inputs: a new bundle is expected each time. Not seen |
| Android (Gradle) | the `react { }` block of `apps/mobile/android/app/build.gradle` runs `rock bundle` through `cliFile`, in the task `createBundle<Variant>JsAndAssets` | the environment Gradle runs in. Whether a Gradle daemon that is already running takes a new value was not checked: stop it (`./gradlew --stop`) or run with `--no-daemon` | React Native's bundle task counts the source files among its inputs, not the environment, so alone it would keep the old bundle. `build.gradle` now makes the value an input of that task. Unset, the input is empty text. **Never run**: if the block does not load, remove it and clean instead |
| Dev server | `rock start` (`scripts/start.sh`) | the shell that starts it | stop and start the dev server |
| JS only (`rock bundle`, as the checks here) | the command itself | the shell that runs it | every run makes the bundle anew |

- To check a bundle: the text `__FIRSTLINE_UI_LANGUAGES__` is in no finished bundle, and
  `buildLanguages` in it holds the list as text (`"en"`, `"en,ar,de"`).
- One build serves servers with different settings: build with every language that has a
  catalog, and each server's profile narrows the list.
- **(6)** Q22: builds from the languages branch carry the languages. `apps/mobile/ios/.xcode.env`
  and `apps/mobile/android/gradle.properties` on this branch give the bundle step
  `UI_LANGUAGES=en,ar,de` unless the environment already sets it; `main` has neither line, so
  its builds do not change. The CI workflow that builds iOS takes the same value only for
  this branch (`testing.md` → package 6 says what was checked without a build).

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
- **(2P)** also `apps/web/lib/i18n/offered.ts` (the one reader of the setting at run time,
  and the profile field), `apps/mobile/src/i18n/buildLanguages.ts` (the build constant)
- `.gitattributes`
