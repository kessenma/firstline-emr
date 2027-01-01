# Arabic and German, next to English

Status: built on the branch `feat/languages`, which is the home of the whole feature. Kyle
answered all 23 questions on 2026-12-24 (`questions.md` → Answers). Q1: the groundwork may go
to `main`, switched off; translations and the picker stay here. 2027-01-01: Kyle asked for
everything to go to `main` (staff and patient German, translations, picker), on by default and
turned off with `UI_LANGUAGES=en`. Nothing has moved yet: the plan is `phases/staff-side-to-main.md` (it
replaces `phases/groundwork-to-main.md`).

Read next: `workers.md` (how to work on it), `contract.md` (what every package agrees on),
`phases/` (work packages), `questions.md` (open questions, each with a default), `recon.md`
(the counts and how they were made), `spike.md` (what was run), `glossary.md` (seed terms),
`testing.md`, `seen-phone.md` (how much of the phone reads in each language), `log.md`.
Questions board: `languages` on the questions site.

## Goal

Staff and patients can use Firstline in English, Arabic (right to left) or German.

- Clinical side: the web app (`apps/web`) and the phone app (`apps/mobile`).
- Patient side: bot texts, the patient portal, the prescription link page, the intake form,
  the video-call page, messages to patients, printed output handed to a patient.
- The docs site (`apps/docs`) and the marketing site (`apps/site`) stay English. The docs
  gain one English page about languages when staff can pick one (Phase 2).

English stays the source. Arabic and German start as machine drafts and are marked as drafts
until a native speaker has read them.

## Why this is needed

- Staff screens have no translation system: English text sits in about 880 source files
  (`recon.md` → R1).
- The patient side already speaks 8 languages, 4 of them right to left, through about 25
  hand-kept tables. German is not one of them (F2).
- No screen for staff works right to left (F15, F16).
- The message translation service (chat messages, Arabic ↔ English) is a different thing and
  is not part of this plan (F21).

## Options looked at

| # | Option | What it means here | Ran | Verdict |
|---|---|---|---|---|
| O1 | Keys and JSON files (next-intl, typical i18next) | English leaves the code; every screen file is rewritten to keys | use-intl 4.16: an English sentence with a period cannot be a key (`MISSING_MESSAGE`) | No. Breaks the wording guards (F4), rewrites ~880 files |
| O2 | Lingui macros written into the source | English stays, every file gets `t` / `<Trans>` marks | Macro fails without a compile step under `bun test` | No. Web and shared tests cannot load marked files (F7) |
| O3 | Plain `t("English")` calls written into the source | Same churn as O2, no macro problem | Runs everywhere (bun, jest, Hermes) | Right end state for `main`. Too costly on a branch: 67% of the files change on `main` in two weeks (F3) |
| O4 | **Marks added at build time**, source files untouched; hand marks only where the tool cannot | A small build step wraps English text in a lookup call. Same tool can later write O3 into the files | Next 16 build and dev (Turbopack and webpack), Re.Pack bundle of the real phone app, 0 parse failures over 2,040 files | **Yes, while the feature lives on a branch** |
| O5 | i18next as the engine | Own message format, plural forms as separate keys | Runs as is in the phone's jest; Arabic plurals right | Close second. Kept as the fallback behind the same facade (D4) |
| O6 | FormatJS (react-intl) as the engine | ICU messages, ids needed | ICU right; ESM only, same jest change as Lingui | No gain over Lingui here |

Short answer: English text stays in the code and is the key; Lingui's small runtime formats
the messages; a build step adds the marks on the branch; one spreadsheet per language holds the
translations and their review state.

## Outcome we want

- A person picks English, العربية or Deutsch. The web follows at once; the phone after a restart
  (direction is fixed at start, F16).
- Arabic screens are mirrored. Doses, units, drug names, codes, record numbers and dates read the
  same in every language (D8).
- Text nobody translated yet shows in English, as one clean left-to-right run (D10).
- A draft language says so in the picker and on patient-facing text (D7).
- A native speaker opens one file per language, reads, fixes, marks rows as read, sends it back.
- New English text added on `main` shows up as "not translated" after the next merge, without
  anyone remembering to do something (D6).
- Every test that reads English keeps passing unchanged (D17).

## Non-goals

- Translating what people type: notes, names, messages, templates an admin wrote (D13).
- Translating code lists (ICD-10, LOINC, RxNorm names stay English).
- The docs site, the marketing site, staff legal documents.
- German or more languages in the chat message translation service (Q14).
- Old phone builds. They keep showing English.
- A format that follows the country or the device. Number and date formats are each person's
  own settings (D21), never read from the device.

## Findings that shape the plan

Counts come from scripts named in `recon.md`. "ran" and "read" are in `spike.md`.

| # | Finding | Where | Consequence |
|---|---|---|---|
| F1 | Staff UI text: web about 5,970 strings, phone about 3,720, shared package about 480, plus 1,449 error or message strings in API routes | `recon.md` R1 | Too many to move by hand on a branch that must stay mergeable |
| F2 | Patient side: about 208 English strings in 25 hand-kept tables, 8 languages (three have 4), no German. Language lists live in two places | `packages/shared/src/org/types.ts`, `packages/shared/src/constants/languages.ts`, `recon.md` R2 | German becomes a 9th patient language in those tables (D19). No rewrite of that side now |
| F3 | `main` got 1,513 commits in 14 days; 591 of the 879 files that hold UI text changed (67%). 13 unmerged branches change app code, touching 160 of those files | `recon.md` R6 | Marks written into files would conflict every day. Source files stay as on `main` (D3) |
| F4 | 285 test files assert English text (608 find-by-text calls on the phone alone); 17 guard tests read the source for wording; the docs quote 1,733 on-screen labels | `apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts`, `apps/mobile/src/utils/__tests__/demoWizard.sameAsWeb.test.ts`, `apps/web/lib/patientWords.test.ts`, `recon.md` R4 | English must stay in the source and be what tests see (D2, D17) |
| F5 | The Hermes that ships with the app has no `Intl.PluralRules` and no `Intl.Locale`. Number and date formats exist, but `ar-SA` prints Hijri dates in Arabic digits and ignores a request for Latin digits | ran, `spike.md` S3 | Own plural function for three languages. Clinical numbers and dates never go through the device's formatter (D8) |
| F6 | Lingui 6, FormatJS and use-intl ship ESM only. The phone's jest fails on them as configured; Lingui passes with three config lines | ran, `spike.md` S2 | The contract package adds those lines to `apps/mobile/jest.config.js` |
| F7 | A Lingui macro import throws under `bun test` (no compile step there) | ran, `spike.md` S4 | No macros in source. Plain functions only (D4) |
| F8 | In a production build Lingui prints a missing message unformatted (`Welcome to {clinic}`) unless the message compiler is set | ran, `spike.md` S5 | The facade always sets it; a test holds that |
| F9 | React's per-request cache does not carry between calls inside a server action. The web app has no server actions today; 26 of its 41 page or layout files run on the server and 10 of them hold text (76 strings) | ran, `spike.md` S5; `recon.md` R7 | Server code takes `t` from one awaited call. Server pages are wired by hand |
| F10 | The build-time marker finds 3,852 strings on the web (about 78% of those in rendered positions) and 2,936 on the phone (about 90%). It leaves 793 and 204 for a hand mark and says why | ran, `recon.md` R8 | Hand work is about 1,000 places plus about 1,940 labels kept in lists (F11), not 10,000 |
| F11 | About 1,940 labels sit in lists and tables of constants (`label:`, `title:` ...), outside any render | `recon.md` R1 (column "prop") | Marked by hand with `msg()` where they are defined, translated where shown (contract) |
| F12 | Sentences built from parts: 1,614 templates with values, 538 JSX texts mixed with values, 116 joins with `+`, 113 plurals by hand | `recon.md` R3 | The marker turns simple ones into one message with named values. The rest are hand marks |
| F13 | Dates and numbers by hand: 176 `toLocale…String` calls (43 pinned to `en`, 132 with no locale), 44 `.toFixed(`, 207 `parseFloat` / `Number(`. A strict parser that also accepts a decimal comma exists for vitals only | `packages/shared/src/visits/units.ts`, `recon.md` R3 | One formatter and one parser for clinical values, used everywhere (D8) |
| F14 | Stored values printed as they are (status, priority, type ...): 228 lines in 144 files | `recon.md` R3 | Each gets a label function. Stored and sent values never change |
| F15 | Web layout: 1,180 physical Tailwind classes, 1 logical. The built stylesheet has 167 physical declarations; a small CSS step turns 148 into logical ones and keeps 19 on purpose | ran, `recon.md` R5, `spike.md` S7 | Mirror the web in CSS, not by renaming classes in some 200 files (D9) |
| F16 | Phone layout: 388 left/right style values, 882 rows, 79 icons that point. React Native swaps left and right by itself in right-to-left mode. That mode is read once at app start | read, `spike.md` S8 | Direction change needs an app restart. Icons, sliding views and number pads need a hand pass |
| F17 | iOS declares only English (`knownRegions`, no `CFBundleLocalizations`). Android has `supportsRtl="true"` and no language list | `apps/mobile/ios/FajrEMR/Info.plist`, `apps/mobile/android/app/src/main/AndroidManifest.xml` | System dialogs and pickers stay English until a native change and a store build (Phase 6) |
| F18 | English left untranslated inside an Arabic paragraph reorders on screen: "Give Amoxicillin 500 mg every 8 h" showed as "8 h Give Amoxicillin 500 mg every" | ran, `spike.md` S6 | Isolation rules (D10). This is a patient-safety matter |
| F19 | A person's language today: `patients.language` (free text, set by the intake form); `users.languages` is the list of languages a staff member speaks, not a UI choice. `user_settings` reaches phones through four explicit column lists | `apps/web/db/schema/userSettings.ts`, `apps/powersync-server/config/sync-rules.yaml` | Staff choice starts on the device. The setting that follows the person comes later, outside the sync rules (D11) |
| F20 | Server-made text: 1,449 error or message strings in 332 route files (519 client lines read them); 39 notification call sites; 3 e-mail templates; 18 English strings in the Go bot; 67 staff-bot strings | `recon.md` R9 | Codes next to the English text, translated on the client; push, e-mail and bot text in the receiver's language (D12) |
| F21 | Chat message translation knows Arabic and English only (its own two-entry language map). The caller names the target (English for incoming, Arabic for outgoing); the service detects the source from the text. It does not read the patient's language | `apps/web/app/api/translate/route.ts` | Left alone. A German reader gets the English translation (Q14) |
| F22 | Web fonts are Latin only (Inter, Figtree, Aleo, DM Serif); the phone uses system fonts | `apps/web/app/fonts/index.ts` | Arabic falls to a system font on the web until one is bundled (D16) |
| F23 | Printing is the browser's print of a web view (3 files); no PDF is made on the server | `recon.md` R9 | Print follows the web: same catalog, same direction rules |
| F24 | The unmerged patient portal keeps its texts per language with a list of read languages and a test that every patient language is present or listed | `packages/shared/src/patient-portal/texts/` | Adding German changes what that test demands. Coordinate (below) |
| F25 | A catalog keyed by English sends the English keys to the browser | ran, `spike.md` S5 | Accepted. Catalogs are separate cached files, not part of each page (contract) |
| F26 | Text in the database that people read: specialty names an admin can edit, missions, hospitals, legal documents per language (with a "translation checked" mark), intake prompts, anesthesia lists | `apps/web/db/schema/organization.ts`, `apps/web/db/schema/specialties.ts` | D13 |

## Architecture decisions

| # | Decision | Reason, and what was not chosen |
|---|---|---|
| D1 | **Three UI languages: `en`, `ar`, `de`.** The patient side keeps its own list of language names and gains German. One function maps a patient language to a UI language | `patients.language` stores words like "Arabic" (F19). Not chosen: one merged list, which would touch every patient table |
| D2 | **English text in the code is the source and the key.** A second meaning of the same words gets a context note. No translation means English | Tests, guards and docs keep working (F4). Not chosen: invented keys (O1) |
| D3 | **On this branch the marks are added at build time.** Source files stay equal to `main`'s, except where a hand mark is needed. The same tool can write the marks into the files the day they may go to `main`. **Q1 (2026-12-24):** the groundwork (facade with English only, the build-time marker switched off, the tool, the guards, the number and date helpers, the format settings) may go to `main`, switched off; translations and the picker stay on the branch. Plan, not done: `phases/groundwork-to-main.md` | F3, F10. Not chosen: a marking commit over 620 files that conflicts daily |
| D4 | **Engine: Lingui 6 core, ICU MessageFormat, behind one facade** (`@firstline/shared/i18n`). No macros. Screens never import Lingui. **Changed in 0A:** no Lingui; the facade formats ICU messages itself (`engine.ts`). Why: `contract.md` → The facade | F5-F8. ICU is one format for web, phone and server text. The facade makes the engine replaceable (i18next ran too, O5) |
| D5 | **One review file per language is the source of truth for translations** (a CSV a spreadsheet opens). The catalogs the apps load are generated from it and checked by a test. **Review rule (Kyle, sync board Q13, 2026-12-23):** a named person confirms a translation; a native reader is preferred, not required | The owner's native speakers need a file, not a tool (Q5, kept). Not chosen: PO files (need an editor), a hosted service |
| D6 | **A ratchet, not zero.** A test fails when the list of source strings is stale; rerunning the tool adds new strings as "not translated". A status file counts untranslated and unread rows per language and audience | New text from `main` shows up by itself. Not chosen: failing the build on any missing translation |
| D7 | **A language is a draft until its patient-facing and safety-critical rows are confirmed** by a named person (D5). The picker says "draft, not yet reviewed". **Q3:** German, and Arabic on the staff screens, are on for everyone from the start, with the draft label. **Q4:** of the seven patient languages in use before, only Arabic was read by a person; Farsi, Pashto, Turkish, Urdu, Spanish and French are machine-written and are draft languages too. Each draft patient language (German and those six) has an admin switch, on by default (D23); its patient pages carry one line saying a machine translated the text. **Q17:** consent may be collected in a draft language, with that line next to the consent text, and the stored consent records that it was given on a draft text | Kyle: "I'm ok with getting some warnings for these languages". Not chosen: draft languages off for patients until read (no reviewers to be found for most of them) |
| D8 | **Clinical values go through one helper each.** Numbers: shown through one display helper with the person's number format (D21); typed numbers go through one strict reader that accepts `1,5`, `1.5` and Arabic digits, refuses anything that could be read two ways (`2,500`, `1.500`) whatever the setting, and shows what it understood. Units, drug names, codes and record numbers are never translated. Dates: Gregorian always; shown through one helper with the person's date format; **the month by name is the default in every language, English too** (Q12: English screens change, `english-dates.md` lists each place). Patient pages always use the month by name | F5, F13. A dose read wrong is the worst failure of this feature. Q2 and Q12 replaced "one fixed form for everyone" |
| D9 | **Direction.** Web: `<html lang dir>`, physical CSS turned logical in the build, hand fixes only for transforms and animations. Phone: React Native's own right-to-left mode, set from the app's language, applied at the next start. Parts that never mirror are listed in the contract (number pads, charts, phone numbers, media scrubbers). **Q8:** the phone should restart itself after a change of direction; that needs a native library and a store build and is queued as a later package. Until then the notice stays | F15, F16, Q8. Not chosen: renaming 1,180 classes on the branch; a root `direction` style on the phone (no left/right swap, sheets and modals fall out) |
| D10 | **Mixed direction.** Values dropped into an Arabic sentence are wrapped in Unicode isolates. English shown for lack of a translation is one left-to-right run. Text people typed gets `dir="auto"`. Clinical values sit in `<bdi translate="no">` (web) so browsers' own translate leaves them alone | F18 |
| D11 | **Who picks.** Staff: each person. First start takes the device language when it is one of the three, else the organization's default, else English. The choice lives on the device first (cookie, phone storage); a setting that follows the person, and the organization default, come with the feature's one database change, late (Phase 5). Patients: `patients.language`, as today | F19, Q7. A migration on a long-lived branch must be renumbered every time `main` adds one |
| D12 | **Server-made text.** Error answers gain a stable `code` (and values) next to today's English text. Clients show their own text for a code and fall back to the server's. Push, e-mail and bot texts are written on the server in the receiver's language | F20, Q9. Old clients and tests keep the English text. Not chosen: the server translating every answer by request language (caches, logs and 332 route files would change behaviour at once) |
| D13 | **Database text.** What a person typed is never translated. Built-in rows (default specialties, default prompts, legal templates) are translated by their stable key while unchanged. Code lists stay English | F26, Q13 |
| D14 | **Tone.** German: formal "Sie" for patients and staff. Arabic: Modern Standard Arabic, simple for patients, verbal nouns on buttons ("حفظ"). No message may depend on a person's gender; where German or Arabic forces a form, the glossary fixes one neutral wording per term | Q10 |
| D15 | **Sites and legal.** `apps/site`, `apps/docs` and staff legal documents stay English. Patient legal templates get a German draft, marked unchecked through the existing "translation checked" field. **Q18:** the German privacy notice stays a translation marked "not checked" (Kyle: lawyers would look it over before official use in Germany). **Q16:** a machine-written corrected Arabic privacy notice goes on its own branch for the reviewer, queued | F26, Q15 (kept), Q16, Q18 |
| D16 | **Fonts.** Web: bundle one Arabic font (OFL licence) next to the existing ones, used for Arabic text. Phone: system fonts. Print: the browser's, so the same web font | F22, Q11 |
| D17 | **Tests read English.** Every test runner starts with English and no catalog. The feature's own tests cover Arabic and German. The marker does not run in tests | F4 |
| D18 | **Keeping the branch current.** The lead merges `origin/main` into `feat/languages` before each wave and at least daily, reruns the string tool, commits the regenerated files. Conflicts can only be in hand-marked files and in the few config files this feature edits | F3 |
| D19 | **Patient side keeps its tables.** German is added to each table. The review file tool reads those tables too, so a reviewer still gets one file per language | F2, F24. Folding them into the catalog waits until the patient portal has landed |
| D20 | **Dark by default.** A server setting lists the offered UI languages; unset means English only and no picker. So any phase could go to `main` without a visible change. Q1 allows that for the groundwork (D3) | Q1 |
| D21 | **Number and date formats are each person's settings** (Q2, Q12), stored with the account in `user_settings` like the units setting, chosen on the web profile page and in the phone's settings, kept on the phone for offline use. Numbers: decimal point `1.5` (default), decimal comma `1,5`, Arabic-Indic digits `١٫٥`. Dates: month by name `4 Mar 2026` (default), day-month-year `04.03.2026`, month-day-year `03/04/2026`, ISO `2026-03-04`. Times: 24-hour (default) or 12-hour. The digits of dates follow the number setting. The settings change what is shown, never what is stored or typed | Kyle: "work in a similar fashion to how the Fahrenheit + Celsius and metric + empirical translations". Not chosen: a format per language or per country |
| D22 | **The Arabic month names are an organization-wide admin switch** (Q21): Egypt and Gulf (`يناير`, default), Levant and Iraq (`كانون الثاني`), or both (`كانون الثاني / يناير`). Names from CLDR (read through `Intl` in Node, committed as a table with that source) | The two sets are both correct Arabic; which one a clinic reads depends on the region |
| D23 | **Each draft patient language has an admin switch, on by default** (Q3, Q4). A language switched off is read as English for patients, as German was while off; the stored value never changes. The switches replace the server setting `PATIENT_DRAFT_LANGUAGES` as the everyday control; the setting stays readable and, when set, still decides German alone | Not chosen: a server setting per language (an admin cannot change it) |
| D24 | **Phone builds from the languages branch carry the languages** (Q22): the branch's build settings give `UI_LANGUAGES=en,ar,de` to the bundle step; `main`'s builds do not change | Kyle: every build from the branch |

## Data model

One database change on this branch so far: package `lang-p6-settings` (D21-D23). Its number
is taken after `main`'s last migration and will be taken again at merge time.

| Where | What | Notes |
|---|---|---|
| Browser cookie `fl_lang` | staff UI language on this browser | read by server pages; not a secret |
| Phone storage (MMKV) | staff UI language on this phone | through the existing helper `apps/mobile/src/utils/mmkv.ts` |
| `patients.language` | patient's language (existing) | gains the value "German" |
| Server setting `UI_LANGUAGES` | languages offered to staff | unset = English only (D20) |
| Server setting `PATIENT_DRAFT_LANGUAGES` | draft patient languages switched on | empty by default (D7) |
| Phase 5: `user_settings.ui_language` | the choice that follows the person | nullable; **not** added to the sync rules; read and written over the existing settings route |
| `user_settings.number_format`, `.date_format`, `.time_format` | the person's display formats (D21) | not null, defaults `point`, `month`, `24h`; synced to phones with the other settings columns (all four buckets list them) |
| `organization_profile.arabic_month_names` | the Arabic month-name set (D22) | `gulf` (default), `levant`, `both`; in the public profile as `arabicMonthNames` only when not `gulf` |
| `organization_profile.patient_languages_off` | draft patient languages an admin switched off (D23) | empty by default; in the public profile as `patientLanguagesOff` only when not empty |
| `patient_consents.draft_text` | the consent was given on a machine-written text (Q17) | false by default; true when the language is a draft and the text shown was not marked checked |
| Phase 5: `organization_profile` columns | default UI language; draft patient languages (replaces the setting) | table is not synced; clients read `/api/org/profile` |

Side lists to check when Phase 5 adds columns: baseline, backup column maps, demo reset
plan (no new table, so no entry), the phone's profile parser for the new profile fields.

Files in the repo (all new, see `contract.md` → Files):

```
packages/shared/src/i18n/            facade, formatters, plural rules
packages/shared/src/i18n/catalogs/   source.jsonl (generated), ar.json, de.json (generated)
packages/shared/src/i18n/review/     ar.csv, de.csv (source of truth), status.json
packages/shared/src/i18n/glossary.csv
packages/shared/i18n-tools/          marker, loader, command line tool
```

## Flows

Staff screen, web:

```
request -> server page: await requestI18n()   (cookie fl_lang, else Accept-Language, else default)
        -> <html lang dir>, <I18nProvider lang>
        -> browser loads /i18n/<lang>.<hash>.js once (cached)
        -> marked text looks itself up; no entry = English
language picker -> set cookie -> reload
```

Staff screen, phone:

```
start -> read language from storage (first start: device language)
      -> load bundled catalog, set right-to-left mode if it differs -> "Close and reopen the app"
language picker -> save -> texts change at once; direction at next start
```

A string's life:

```
English in a source file (main)
  -> merge main into feat/languages
  -> tool: extract  -> catalogs/source.jsonl gains the string, review/<lang>.csv gains a row "new"
  -> machine draft per glossary              -> row "machine"
  -> native speaker reads the CSV            -> row "reviewed" (initials, date)
  -> tool: import   -> catalogs/<lang>.json regenerated
English text changed later -> the old row is "gone", the new text is a new row
```

Server-made text (Phase 5): `{ error: "English", code: "patient.not_found", params }` → the
client shows its own text for the code, else the English.

## Admin and user experience

- Picker: three entries in their own language. A draft shows "Deutsch (Entwurf, noch nicht
  geprüft)". Web: profile menu and the sign-in page. Phone: Settings and the first screen.
- Web applies at once (reload). Phone: texts at once, direction after "close and reopen".
- Admin (Phase 5): default language for new staff; per draft patient language a switch "send
  draft texts to patients" with the count of unread rows.
- What it deliberately cannot do: translate notes, change stored values, show Arabic digits,
  switch the docs.

## The phone: what needs a store build

The app has no over-the-air update of its JavaScript, so every change reaches phones inside
an app build. "JavaScript only" below means: no native code changes, so it can be tested
with jest and a bundle, and old native shells are not a concern.

| Part | JavaScript only | Needs a native change |
|---|---|---|
| Translated screens, plurals, numbers, dates | yes | |
| Language picker and the stored choice | yes | |
| Right-to-left layout | yes; takes effect when the app is next started (T1) | |
| System dialogs, permission texts, system pickers in the chosen language | | yes: declared languages (F17), Phase 6 |
| The system's own per-app language setting | | yes, Phase 6 |
| Arabic letters | system fonts | |

Nothing on this list has been seen on a simulator or a device yet.

## Edge cases

| Case | Handling | Phase |
|---|---|---|
| **Numbers and clinical values** | | |
| German user types `1,5` in a dose field | Strict parser reads 1.5 and the field shows `1.5`; anything unclear is refused, never guessed | 0 |
| A person with the decimal-comma setting types `2,500` | Refused, as for everyone: the reader does not look at the setting (Kyle, sync board Q18) | 6 |
| A value with three decimals shown with a decimal point or comma (`2.125`, `2,125`) is typed back as shown | Refused as two-way, never read as 2125; the round-trip table test lists these cases | 6 |
| A person picks Arabic-Indic digits on an English screen | Numbers and the digits of dates show as `١٫٥`; units, codes and drug names stay as written | 6 |
| A setting changed on another device | The phone takes the synced value; a change made offline waits on the phone and is sent later (like units) | 6 |
| Arabic keyboard types `١٫٥` | Same: read as 1.5, shown as `1.5` | 0 |
| `1.500` or `1,500` typed | Refused with a message (could be 1.5 or 1500) | 0 |
| A count inside a sentence ("3 patients") | Latin digits; plural form from the language's rules | 0 |
| Dates on a phone set to Saudi Arabia | Own formatter: Gregorian, Latin digits, month name from the catalog | 0 |
| Units, drug names, codes, record numbers | Never in the catalog; a tool check refuses a translation for them | 0 |
| **Direction** | | |
| English fallback inside Arabic text | One left-to-right run (isolate) | 0 |
| A name or drug inside an Arabic sentence | Isolated value | 0 |
| A note typed in English shown on an Arabic screen | `dir="auto"` on typed text | 2-4 |
| Number pad, timers, charts, phone numbers, media scrubber | Never mirrored (list in the contract) | 2-4 |
| Centred pop-ups using `left: 50%` | Kept physical by the CSS step | 0 |
| Slide-in panels and swipe gestures | Hand pass per area with pictures | 2-4 |
| **Languages and drafts** | | |
| Language is a draft | Label in the picker; note on patient pages | 0-1 |
| A row was read, then its English changed | New row "new"; the old translation is kept as a suggestion | 0 |
| Same English, two meanings ("Order") | Context note makes two rows | 0 |
| Patient's stored language is not one of the nine | English, value kept (as today) | 1 |
| Staff device language is French | Organization default, else English | 0 |
| **Clients and server** | | |
| Old phone build | English, as today | - |
| Phone build with languages, server offers English only or says nothing | English, no picker: build and server must agree | 0 |
| Phone build without languages, server offers three | English, no picker, nothing of the feature runs | 0 |
| Chosen language is not offered by the server the phone now points at | Device language if offered, else English; the choice is kept for later | 0 |
| Stored choice damaged, or storage unreadable | English or the device's language; no crash | 0 |
| App killed between the choice and reopening | Text is in the new language; direction is asked for again at the next start, without a second notice | 0 |
| Phone set to Arabic, app in English | Left to right: the direction follows the app's language, not the phone's | 0 |
| Sign-out, account switch, leaving the demo | The language stays: it belongs to the phone | 0 |
| Error text from an older server without codes | Shown as sent (English) | 5 |
| Push to a person whose language is unknown to the server | English until Phase 5 stores the choice | 5 |
| Two requests in different languages at the same moment | Language is per request, never a server-wide value (ran: 60 mixed requests, 0 wrong) | 0 |
| Setup checklist asked for without the language cookie (the phone today) | English, as before. With `fl_lang` the sentences come in that language | 4 |
| A table column's header in another language | Drawn translated. The column keeps its English header: the CSV export and the keys read it | 4 |
| A chart printed from an Arabic or German screen | Follows the screen. The printed part carries its own direction. The anesthesia sheet is English (D15) | 4 |
| A prescription saved or cancelled from an Arabic or German screen | Stored keys and typed text unchanged (read back from the database) | 4 |
| A length of time in the anesthesia record | One helper. English when no reader is named; numbers keep their order | 4 |
| **Tests and docs** | | |
| A test finds a button by English text | Unchanged: tests run in English (D17) | 0 |
| Wording guards | Keep reading the source. Translations of guarded words follow the glossary | 0 |
| Docs screenshots | Stay English | - |

## Phases

Detail for Phases 0 and 1 is in `phases/`. Later phases are outlines in `phases/later.md`; the
lead expands each before its wave.

| Phase | What | Where | Visible change |
|---|---|---|---|
| 0 | Groundwork: facade, marker in both builds, tool and review files, glossary, formatters, direction plumbing, picker behind the setting | shared, web, phone | none while `UI_LANGUAGES` is unset |
| 1 | Patient side: German as the 9th patient language, end to end; draft gate; patient pages checked right to left | web, shared, Go bot | German offered to patients when switched on |
| 2 | Sign-in, sign-up, shell, profile and settings in three languages; first mirrored screens with pictures | web, phone | staff can pick a language |
| 3 | Clinical screens, quiet areas first: patient list, create patient, chart (with print), messages, calls, notifications | web, phone | |
| 4 | Admin dashboard. Sections only IT reads stay English (Q6) | web, phone | |
| 5 | Server-made text: codes, push, e-mail, staff bot. The one database change (language that follows the person, organization default, draft switches) | web, Go | |
| 6 | Phone native: declared languages, system dialog texts, simulator and device pass, store build | phone | system dialogs translated |
| 7 | Review round: files to native speakers, import, lift "draft" | tool | |
| 8 | Only if the owner says so: write the marks into the files and take it to `main` | all | |

**Done when** (whole feature): the three languages can be picked on both clients; no
safety-critical or patient-facing row is unread in a language that is not marked draft; an
Arabic pass of every area has pictures in `testing.md`; the test suites pass unchanged in English.

## Open questions

All 23 answered on 2026-12-24 (`questions.md` → Answers). Queued from the answers, each a later
package: the phone restarting itself (Q8), English <-> German chat translation (Q14), a
machine-written corrected Arabic privacy notice for the reviewer (Q16). New questions from the
package that built the answers are in its report and in `testing.md`.

## Coordinating with other work

- **Patient portal** (`origin/patient-portal` and its `pp-*` branches, active). It adds texts
  under `packages/shared/src/patient-portal/texts/` and a test over `PATIENT_LANGUAGES`. When
  German joins that list (Phase 1), its texts need German or an entry in its "untranslated"
  lists. Phase 1 touches none of its files; the note for that thread is in `workers.md`.
- **Wording guards** (clinician word, account words, provider labels). Their source scans keep
  working because English stays in the source. Their word lists feed the glossary.
- **Anesthesia record** (beta). Most safety-critical text of the app. Translated last among
  clinical areas and reviewed first (Phase 3 outline).
- No migration numbers are fixed here. Phase 5 takes the next free one when it starts.

## Rules for agents working on this

- `workers.md` first. One package, one branch, one worktree.
- Never write a language name, a direction or a format by hand in a screen. Use the facade.
- Never put a number with a decimal, a date, a unit, a drug name or a code into a translated
  message. Pass it in as a value made by the clinical formatters.
- Never edit a generated catalog. Translations change in the review file, through the tool.
- English wording is not this feature's to change. A string that cannot be translated as
  written goes in the report, not into a quiet rewrite.
- New edge cases go into the table above in the same package.
- Public repo: no unfixed weakness in any committed file.

## Tracking

| Phase | Package | Branch | Status |
|---|---|---|---|
| - | Recon and plan | `feat/languages` | done (this folder) |
| 0 | A contract | `lang-p0-contract` | next, lead builds it first |
| 0 | B tool and review files | `lang-p0-tools` | first wave |
| 0 | C web wiring | `lang-p0-web` | first wave |
| 0 | D phone wiring | `lang-p0-phone` | first wave |
| 0 | E glossary and first drafts | `lang-p0-glossary` | first wave |
| 1 | A German on the patient side | `lang-p1-patient-german` | first wave (after 0A) |
| 1 | B patient pages right to left, draft gate | `lang-p1-patient-pages` | second wave |
| 2-8 | outlines | | `phases/later.md` |

Next task: the lead builds `lang-p0-contract` (see the work order).

## Work order

Sized for a run that goes on tonight on the defaults. One worker run per package: code,
tests, one browser look or one bundle. No simulator, no store build in this order.

### Before the wave: the contract package (lead)

`lang-p0-contract`, off `feat/languages`. It owns every single-writer file of Phase 0, so no
later package edits a config file. Full list in `phases/0-groundwork.md` → A. In short:

1. Dependencies and the lockfile (planned: `@lingui/core`, `@lingui/message-utils`,
   `@babel/core` for the tool; built: none of them, see D4 and `phases/0-groundwork.md`).
2. `packages/shared/src/i18n/` facade with the signatures in `contract.md`, English only,
   with tests under `bun test` and the phone's jest.
3. `packages/shared/i18n-tools/`: the marker and its loader, ported from the spike with tests.
4. The loader wired into `apps/web/next.config.mjs` (Turbopack and webpack) and
   `apps/mobile/rspack.config.mjs`, off unless `UI_LANGUAGES` lists more than English.
5. The logical CSS step in `apps/web/postcss.config.js`, the plural rules (built: the three
   jest lines turned out not to be needed).
6. Proof: English output byte for byte equal with the loader on and off (rendered HTML of five
   pages, the phone bundle's strings), all suites as before.

### First wave (after 0A is merged and pushed)

At most two at once while the sync rig runs. B and C first, then D and E, then 1A.

| Package | Branch | Worktree it needs | Shares a file with |
|---|---|---|---|
| 0B tool and review files | `lang-p0-tools` | any (no app install needed beyond shared) | nobody: owns `packages/shared/i18n-tools/cli.cjs` and `packages/shared/src/i18n/{catalogs,review}/` |
| 0C web wiring | `lang-p0-web` | web | nobody: `apps/web/**` only, no config files |
| 0D phone wiring | `lang-p0-phone` | phone | nobody: `apps/mobile/src/**` only |
| 0E glossary and first drafts | `lang-p0-glossary` | none (text only) | nobody: `packages/shared/src/i18n/glossary.csv` |
| 1A German on the patient side | `lang-p1-patient-german` | web | nobody in this wave: the patient tables |

Five-line briefs:

**0B `lang-p0-tools`**
- Build the tool's commands: `extract`, `export`, `import`, `status`, `check` (contract → Tool).
- Owns `packages/shared/i18n-tools/cli.cjs`, `packages/shared/src/i18n/catalogs/`, `packages/shared/src/i18n/review/`.
- Review CSV opens in Excel and Numbers with Arabic intact (BOM, one row per plural form); a round trip export → edit → import changes only the edited rows.
- Tests: stale source list fails; placeholders must match; a translation for a do-not-translate term is refused; a reviewed row whose English changed drops back to "new".
- Done when: `extract` on the branch lists the strings the marker finds (compare with `recon.md` R8) and `status` prints counts per language and audience.

**0C `lang-p0-web`**
- Wire the web: `requestI18n()` for server pages, `I18nProvider`, `<html lang dir>`, the cached catalog script, the picker (shown only when `UI_LANGUAGES` has more than one).
- Owns new files under `apps/web/lib/i18n/` and `apps/web/components/i18n/`; edits `apps/web/app/layout.tsx` and `apps/web/app/ClientLayout.tsx` only.
- Must not touch `apps/web/next.config.mjs`, `apps/web/postcss.config.js`, any `package.json`.
- Proof: with the setting unset, five pages render the same HTML as `origin/main`; with it set, the sign-in page in Arabic is mirrored (browser picture), 60 mixed-language requests at once give 0 wrong answers.
- Done when: web types and tests are as on the base, and the pictures are in `testing.md`.

**0D `lang-p0-phone`**
- Wire the phone: language store (storage, device language on first start), bundled catalogs, the plural shim at start, right-to-left mode with the "close and reopen" notice, the picker in Settings (hidden unless enabled).
- Owns new files under `apps/mobile/src/i18n/`; edits `apps/mobile/App.tsx` and the Settings sheet only.
- No simulator, no Gradle, never `adb`. Proof by jest and by `rock bundle` (JS only).
- Tests: first-start choice, storage round trip, direction decision (pure function), every suite that failed before still the same list.
- Done when: the bundle builds with the loader on, and the bundle with the setting off holds no lookup call.

**0E `lang-p0-glossary`**
- Write `packages/shared/src/i18n/glossary.csv`: about 250 clinical and product terms in en, ar, de, each with a note and a "never translate" flag where it applies.
- Sources: the wording guards' word lists, the patient tables' existing Arabic, the anesthesia texts, the chart section names.
- Follow D14 (Sie, Modern Standard Arabic, verbal nouns, no gendered forms). Mark every row "machine".
- List the terms where the two apps or the patient tables disagree today, for the owner.
- Done when: the tool's `check` accepts the file and no term has two translations.

**1A `lang-p1-patient-german`**
- Add German as the 9th patient language: the language lists, every table in `recon.md` R2, the intake form's language menu, the bot replies made by the web, the prescription page, the video-call page, the patient legal templates (marked unchecked).
- Keep each table's shape. No new system on the patient side (D19).
- German is offered to patients only when `PATIENT_DRAFT_LANGUAGES` holds it; unset, every patient page and bot text is as on the base (proof: same HTML and same bot replies for the eight languages).
- Do not touch `packages/shared/src/patient-portal/` (the portal thread owns it); report what its test will need.
- Done when: the intake form, the prescription page and the video-call page show German in a browser, with pictures, and shared and web tests pass.

### Second wave

`lang-p1-patient-pages` (draft note on patient pages, right-to-left recheck of the patient
pages with pictures, print), then Phase 2 as two packages (`lang-p2-web-shell`,
`lang-p2-phone-shell`). The lead expands `phases/later.md` first.

### Single-writer files

Listed in `workers.md` → Single-writer files. In Phase 0 every one of them belongs to 0A:
all `package.json` files and the lockfile, the two build configs, the phone's jest config,
the web's PostCSS config, the facade's `index.ts`, the marker, `.gitattributes`. The generated
catalogs and review files are rewritten only by the tool; the lead reruns it at each merge.

### What pushes alone

Nothing reaches `main`. On `feat/languages`: 0A alone (config files, lockfile). Phase 5's
database change alone. Phase 6's native change alone.
