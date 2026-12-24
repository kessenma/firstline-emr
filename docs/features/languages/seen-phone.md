# The phone in Arabic and German: what reads, what does not

Package `lang-p3-phone-seen`, 2026-12-23. iOS simulator only (iPhone 18 Pro, 402 pt wide),
a JS bundle swapped into the app the last package built: no native build.

**Every Arabic and German text is a machine draft. No native speaker has read any of it.**
The shares below are what one worker saw on the screens it opened; they are not measured.

## Why text was still English, by kind

| Kind | Before | What this package did | Left |
|---|---|---|---|
| Places the marker left for a hand mark (`cli.cjs status`, both apps) | 604 | marked the most visible phone ones | 572 (phone: chart 70, admin 37, profile 13) |
| Hand marks on the phone (`t`, `plural`, the `T` component) | 14 | 358 | |
| Labels kept in lists of constants (vital signs, kinds and states of a visit, chart lists, a patient's status and priority, gender, kinds of account, anesthesia tabs, call-note choices) | not seen by the marker | 97 labels listed in `apps/mobile/src/i18n/words.ts`, drawn through `shown()` (66 places) | the anesthesia catalog (about 70 labels in `packages/shared/src/anesthesia`), language names, specialties |
| Sentences built in code | | see the next table | the anesthesia record's summary lines, spoken labels of the new-patient form |
| Text from the server | notifications, the admin setup checklist | nothing | all of it |
| Stored data (names, places, chief complaint, typed entries such as `No known allergies`) | | nothing: it is data | |

The stored value never changes. A label helper shows the translation, and a test holds each
list against its constants.

## Sentences built from parts

| Pattern | Count | Now |
|---|---|---|
| English plural `s`, `person`/`people`, `item`/`items` | 32 | `plural()` with a form per number (Arabic takes six) |
| Verb + list noun (`Add problem`, `Edit allergy`, `Remove this medicine?`) | 15 sentences | one sentence per list (`clinical-lists/listWords.ts`) |
| `Add another` + noun, in the new-patient form | 5 sentences | the same file |
| Label + value in one line (`Last synced: …`, `Valid Till: …`, `Patient: … | City: …`, `{type} Portal`) | not counted | one message with a named value |

English output is unchanged: tests compare every new sentence with what the parts gave.

## Dates

- 50 calls on the phone go through `clinicalDateOr` (47 found by a script in 36 files, then
  the call time, the date of birth and the profile). English keeps its text. Arabic and German get day,
  month from the catalog, year, 24-hour time, Latin digits.
- A test fails when a phone file formats a date with the device's formatter without it.
- Left: two status lines for IT in the admin area (named in `i18n/__tests__/dates.test.ts`);
  the date field's typed form
  (`MM/DD/YYYY`, `components/form/DatePickerField.tsx`), which needs a decision.

## Direction (Arabic)

| Item of the open list in `testing.md` | Result |
|---|---|
| 1. Chart tab strip kept the English order | Fixed. The scroll view stays left to right (a mirrored one loses its content here); the tabs are drawn in reverse and the strip opens on its right end. Still a workaround for the lost content, whose cause was not found |
| 3. Text on the left while boxes mirror | Fixed in one place. Cause: iOS's natural alignment follows the languages the app declares, and it declares English only. In a right-to-left run `Text` gets a written alignment that React Native turns, and `TextInput` the right edge by name (`i18n/startAligned.tsx`). Goes away when Arabic is declared to iOS (native, Phase 6) |
| 4. Arrows | 13 back and send arrows turn. Not turned, not seen: the date picker's month arrows, the media viewer, the tablet side bar, guided dictation |
| 2. Other sideways scroll views | Seen: the anesthesia page (below). Not seen: admin, media viewer, pickers |
| 7. Add vitals save button cut off | Fixed: the form footer's label shrinks to 70% before it is cut. Whole in both languages |

**The anesthesia page.** In Arabic the time header and the value rows mirrored, but the
pressure and pulse graph is drawn from the left edge. The graph ran against its own time
header. The page is now held left to right in every language, like the paper form. Seen
after the fix with a made-up case: doses, fluids, pressure, pulse and SpO2 stand under the
same times. The misplaced marks themselves were read from the code and the mirrored header
(picture c03); no picture shows a mark under a wrong time.

## How much reads in each language now

By screen, from the pictures. "Data" is stored text and is not counted as English.

| Area | Arabic | German | Still English |
|---|---|---|---|
| Home | all | all | the triage account's role word |
| Patient list | all | all | `2 specialties`, `N/A` in a card |
| Chart: header, tabs, information | all | all | `Anesthesia record`, `Beta`, `Emergency manual`; `N/A` for height and weight; language names |
| Chart lists (problems, surgeries, family history, allergies, medicines) | all | all | `From patient`; the spoken label `Mark inactive: …` |
| Add vitals | all | all | |
| Add allergy sheet | all | not opened | |
| Medicines tab, new order menu, prescription form | all | all | |
| Notes tab (empty) | all | not opened | |
| Messages tab (empty) | all | not opened | |
| Media tab (empty) | most | not opened | `All`, `No files uploaded yet` |
| Profile | all | not opened after the fix | language names |
| Settings sheet | most | most | `Start here` card |
| Sync sheet | all | not opened | |
| New-patient form | most | most | `Drafts`, `MM/DD/YYYY`, `Yes`, `No`, `No allergies`, spoken labels |
| Notifications | frame only | frame only | `All`; every notification text (from the server) |
| Admin dashboard | frame only | frame only | the title; the setup checklist |
| Anesthesia: list of cases | about a third | about a third | the Beta line, the limit line, staffing and technique words |
| Anesthesia: a case (Now, Page, Summary) | about a third | about a third | the catalog's labels and the lines made in code |
| Anesthesia: start a case | about half | not opened | the choices |

Not opened in either language: the media viewer, a video call, a visit with readings, a
chart with prescriptions, the sign-up steps, the admin sections, Android, a real phone.
Dark theme: three German pictures (anesthesia summary and page, chart); the page was read
and is legible, the other two were not read.

## Draft rows

- New rows drafted through `import`, status `machine`: Arabic 4,037 → 4,409 machine rows,
  German 4,038 → 4,281. Not drafted: 676 rows for IT (the plan leaves them English) and two
  sentence fragments of the web.
- No existing draft was changed.
- The glossary's word is used. The tool's glossary check lists 19 German and 55 Arabic
  notes on the first batch; all are another form of the word (plural, verb) or another
  meaning (`Ready to get started`, `signed in`).

## For a native reviewer, first on the phone

1. Arabic plurals: the forms for zero, two, few and many (`# medications`, `# team members`,
   `Removed {label}. You can undo this for # more minutes.`). One and two are written as
   words, without the digit.
2. `Moderate`: `Mittel` as a priority, `Mäßig` as an allergy severity (two rows, as the
   glossary's note asks).
3. `Other` as a gender shares a row with other meanings: German reads `Sonstiges`.
4. The anesthesia tabs: `Watcher` = `Beobachtung` / `المراقِب`, `Page` = `Seite` / `الصفحة`,
   `After` = `Nachher` / `بعد`, `During` = `Während` / `أثناء`.
5. Record number: `Aktennummer` in the chart header and `Akten-Nr.` in a new row.
6. `العائلة اسم` (Last Name) on the new-patient form: the patient table's text, with the
   two words in the wrong order (already in `drafts-ar.md`).
7. `# Rx order` = `# Rezeptanordnung`: the glossary's two words joined.

## Left, and why

| What | Why it was left |
|---|---|
| The anesthesia record's labels and sentences | Done in Phase 4 (below). Was: About 70 labels in the shared catalog and the summary lines made in code; the web uses the same. One package for both apps |
| The word for a triage account on the phone | Done in Phase 4 (below). Was: The guard on stored account words lets no phone file spell it; the guard was not touched |
| Notifications and the setup checklist | Text from the server |
| `MM/DD/YYYY` in the date field | A typed format: a decision, not a translation |
| A row label of the anesthesia page cut before its unit (`Made-up local anesthetic (m…`) | Done in Phase 4 (below). Was: English too; the total beside it shows the unit |
| A line that mixes English words and an Arabic date reads left to right | Goes away when the words around the date are translated |
| A patient with no date of birth shows today's or tomorrow's date in the chart | Not a language fault: `PatientChartContext.tsx` falls back to the current time. Seen in Arabic; by the code it is the same in English |
| Declaring Arabic and German to iOS | Native change (Phase 6) |

Pictures and what each shows: outside the repository, with the lead.

## Phase 4: the anesthesia record on the phone

Package `lang-p4-phone-anes`. Walked on an iOS simulator in Arabic and German with one
made-up patient and four cases (a signed one from the seed, one charted and signed from the
Arabic screen, one started from the Arabic screen and left running, one local-only).
Machine drafts; no native reader has looked.

### How much reads now

| Measure | Before | After |
|---|---|---|
| Arabic, on-screen texts of the record (script over saved screen lists; names, drug names and typed text left out) | 55% (start-a-case screen, the only one opened before) | 95% over 42 screen lists (1,265 of 1,330 texts); 98% without the page of Stanford's manual |
| German | not measured here (the package brief said about a third of the record) | every label read on 8 screen lists and 2 pictures is German; not counted by script (no sure test for a German word) |
| Places the tool lists for a hand mark, anesthesia folders | 56 | 36 |
| Literals the marker does not see, anesthesia folders | 161 in 32 files | 68 in 23 files (most are constants now drawn through `said()` / `recordWord()`) |

What stays as written in both languages, by rule: drug names, doses, units, routes (`IV`,
`Local`), times, the page's marks (`AS`, `C1`, `SP`, `AE`, `HELP`), typed text, names.

### How it is wired

- `apps/mobile/src/utils/anesthesia/reader.ts`: `screenReader()` is passed as the last
  argument of the shared builders; `recordWord()` draws a word of the record's lists;
  `recordValue()` keeps a value with its unit whole; `said()` draws a sentence kept in a
  constant. Constants and stored values stay English.
- Five shared builders got the translator argument (English without it): `forms.ts`,
  `localAnestheticLimits.ts`, `reminders.ts`, `rounds.ts`, `setup.ts`.
- Stored sentences are drawn, not changed: `Complication: yes. <typed>` and
  `A handed charting to B` are read back by shape and shown in the language.

### Seen and fixed on the simulator

| What | Where | Fix |
|---|---|---|
| The app's number pad was mirrored in Arabic (3 2 1) | round, dose, fluid | rows keep 1 2 3 from the left (`keepsLtr`) |
| A number was drawn after its unit (`mmHg 118`, `ml 150`) | round, fluid, dose boxes | the box is one value, never mirrored |
| The After tab went empty after a recovery round was saved (Arabic) | `KeyboardForm` | scroll view kept left to right, content right to left (`scrollsUpright`) |
| The chosen tab `Zusammenfassung` was cut at the edge (German, five tabs) | `components/ui/Tabs.tsx` | a strip wider than the screen scrolls to the chosen tab |
| A row label cut before its unit (`Made-up local an… (mg)`) | the page | name and unit drawn apart; the unit is never cut |
| `Checklist pause 1`, `Hide keyboard`, `No drug chosen` in English | pause title, forms | marked |

### Saving from the Arabic screen

Read back from Postgres after charting in Arabic: technique `General`, staffing `provider`,
monitor reasons `Broken` and `Not needed for this case`, checklist answers `Yes`, `No`,
`Yes, and equipment/assistance available`, `responds_to_voice` `yes`, fluid kind
`blood_loss`, routes `Local` and `IV`, unit `mg`, event kinds (`anesthesia_start`, `spinal`,
`help_called`, `anesthesia_end`, `recovery_note`), note `Complication: yes. <typed>`, case
status `signed`. No Arabic in any stored cell.

### Word contexts (one meaning, one row, as on the web)

| Word | Was on the phone | Now | Rows |
|---|---|---|---|
| Not Selected, Routine, Moderate, Urgent, Emergency (priority) | context `patient priority` | plain, as the web | 5 rows per language aside; same drafts |
| Mild, Moderate, Severe (allergy) | plain | context `severity` | German `Moderate` for an allergy: `Mittel` → `Mäßig` |
| Planned, Open, Finished, Cancelled, Removed (visit) | context `visit status` | context `visit` | `Open` re-drafted with its old text (`Laufend`, `جارية`) |
| Signed, Running, Planned, In recovery (anesthesia case) | plain copies in `words.ts` | the record's word (context `anesthesia`) | copies removed from the list |
| Triage (account) | not listed | listed once, with an entry in the guard's list, as the web | uses the web's row |

Not aligned yet: the chart-list words (`Problems`, `Surgery`, `Stopped` and others: the web
marks them with `chart list`, the phone plainly, 16 call sites) and the kinds of a visit.

### Drafts changed after reading the screens

| Row | Language | Before | After | Why |
|---|---|---|---|---|
| `r2b5ae27ea0` `last {readings} ({time})` | ar | `آخر جولة {readings} ({time})` | `آخر جولة: {readings} ({time})` | the head word ran into the first reading |
| `r3c2c6df2c2` `last {readings} ({time}, {elapsed} ago)` | ar | no colon | colon added | same |
| `rfbdc76f807` `… switch it on under Beta features.` | ar | `«الميزات التجريبية»` | `«الميزات التجريبية (بيتا)»` | quotes the label as the screen shows it |
| `rbdee446535` `Stanford's manual, unchanged. …` | ar | `مراجعته التجريبية` | `مراجعته التجريبية (بيتا)` | glossary word for Beta |

### Left

| What | Why |
|---|---|
| `{drug}: {total} in all` has no Arabic draft (handover summary shows it in English) | The tool reads `in` after a value as the unit inch and refuses a row without it. Needs a rule in the tool or another wording |
| `Couldn't save the entry.`, `Couldn't start the case.` | Fallbacks handed to `setErrors()`, which the stored-value guard has not judged |
| The list separator inside a controlled-drug line is `, ` in Arabic too | Joined in code; a small thing for a reader |
| Stanford's three attribution lines in the manual's credits | Kept whole in English with the licence |
| A typed monitor reason shows the stored English of a one-tap reason in its field | It is what will be saved |
| The page of a case that spans days opens before its last entries | Same in German and English; not a language fault |
| Leftovers of the last package: spoken labels, `Drafts`, `From patient`, language names, `N/A`, arrows, sideways scroll views, the `MM/DD/YYYY` hint | Not reached in this package |
| German on add-allergy, notes, messages, media, sync sheet, profile | Not opened in this package |

### Server texts on the phone: two ways (nothing built)

How they arrive: the setup checklist is built on the server as English `title`, `detail`
and `action` per step (`apps/web/lib/admin/setupChecklist.ts`); each step has a fixed id. A
notification's `title` and `message` are written in English when it is sent
(`apps/web/lib/NotificationService.ts`), stored, synced to the phone, and also sent as the
push text.

| Way | What changes | Cost |
|---|---|---|
| A. The server sends a key and values; the app words it | Checklist: the phone words each step from its id. Notifications: a type and values (names, counts) stored beside the text; the app composes the line | Checklist is small (about 10 steps, 30 texts moved to shared). Notifications need a template per type, a column for type and values, and old rows keep their English. Push text shown by iOS when the app is closed still comes from the server |
| B. The server writes in the reader's language | The server learns each person's language (today only the device knows it), and composes with the shared catalogs when it sends | A stored language per user; one text per reader for a notice to many; text frozen in the language of the day; server strings must be marked and drafted; logs and audits may hold non-English text |

A for the checklist and B for push text can be combined. The owner decides.

### For a native reader, first

1. The limit check lines: `Höchstdosis`, `الحد الأقصى`, `{percent}% من الحد الأقصى`, and the
   question before saving over the limit.
2. Charting words: `Protokollführung` / `التدوين`, and the neutral Arabic form
   `تدوين هذه الحالة بواسطة {name}` (chosen because the name's gender is unknown).
3. Controlled-drug words: `aufgezogen` / `المسحوب`, `verworfen` / `المُتلَف`, `Zeugin/Zeuge` /
   `الشاهد`.
4. Arabic plurals in `# things are missing`, `# steps of this template…`, `(# times)`.
5. `Credits` = `Quellenangabe` / `حقوق المصدر`: a guess for the attribution page.
6. `ALS NÄCHSTES: {step}` on the big button, and `Blutsperre angelegt seit {time}`.

## Phase 5: numbers typed on the phone

A German iPhone's decimal pad types `,`; an Arabic one types `٫` and Arabic-Indic digits.
Before this phase each form read typed numbers its own way.

### Which fields stored a different number than typed, without saying so

On `main` (and on `feat/languages` before this phase):

| Field | Typed | Stored | Why |
|---|---|---|---|
| Vitals (all number boxes, add and edit) | `2,500` | 2.5 | the typing filter turned the first comma into a point |
| Vitals | `2.5.1` | 2.51 | the typing filter dropped the second point |
| Height and weight (Patient Info, vitals) | `2,500`, `2.5.1` | 2.5, 2.51 | same filter (`MeasureEntryField`) |
| Controlled drug, drawn up and wasted | `2,500` | 2.5 | `replace(',', '.')` then `Number` |
| Own limits table (mg per kg, maximum) | `2,500` | 2.5 | `readPositive` turns the first comma into a point |

Seen on the simulator with the old bundle: weight `2,500` on a German pad was saved as
2.5 kg; temperature `37.5.1` as 37.51 °C. Both read back the same from the phone's database
and from Postgres, and the screen said nothing.

On `main` only (fixed on `feat/languages` by an earlier package): an Arabic pad typed
nothing at all into vitals and height or weight (the digits were dropped), and the
controlled-drug amount refused `٢٫٥` with "type a number".

### All fields with a number keyboard

`main` = whether `origin/main` has the same code. "Refused" means one translated sentence
under the form; nothing is saved or queued.

| Field | Keyboard | Read by (now) | `2,5` | `٢٫٥` | `2.5` | `2,500` | `2.5.1` | empty | `main` |
|---|---|---|---|---|---|---|---|---|---|
| Vitals: temperature, pulse, breathing, SpO2, blood pressure (add, edit) * | decimal pad | `readVitalField` → `readTyped` | 2.5 | 2.5 | 2.5 | refused | refused | not saved | differs |
| Height, weight (Patient Info, vitals), feet and inches * | decimal pad | `strictMeasureEntry` | 2.5 | 2.5 | 2.5 | refused | refused | kept empty | same as base |
| Controlled drug: drawn up, wasted * | decimal pad | `typedAmount` → `readTyped` | 2.5 | 2.5 | 2.5 | refused | refused | drawn up needed | differs |
| Own limits table: 4 number fields * | decimal pad | `strictLimitSettings`; saved as `2.5` | 2.5 | 2.5 | 2.5 | refused | refused | allowed | same as base |
| Anesthesia record's own pad: dose, volume, strength, fluid, round values * | the app's pad (`.` key, Latin digits) | `strictText` before `padNumber` | - | - | 2.5 | `1.000` refused | cannot type | not saved | differs |
| Dose strength (typed) | text | `strictText` | 2.5 | 2.5 | 2.5 | refused | refused | not saved | differs |
| Prescription quantity, dose | text | kept as text (free text by design) | as typed | as typed | as typed | as typed | as typed | needed | same |
| Lab result values | none on the phone (read only) | - | | | | | | | |
| Dates (date of birth, list dates), 2FA codes, phone numbers | number pad, phone pad | digits only (`latinTyping` first) | digits | digits | digits | digits | digits | - | `main` drops Arabic digits |
| Age | none (from the date of birth) | - | | | | | | | |

`*` = tried on the simulator with a German and an Arabic pad (rows in `READINGS.md` of the
package; pictures outside the repo).

### Before and after on the simulator (own server, made-up patient)

| Field | Pad | Typed | Old bundle | New bundle |
|---|---|---|---|---|
| Weight | German | `2,500` | saved 2.5 kg, no message | refused: "Gewicht: 2,500 kann 2.5 oder 2500 bedeuten; …"; row unchanged |
| Weight | German | `72,5` | - | saved 72.5 kg |
| Temperature | German screen, hardware keys | `37.5.1` | saved 37.51 °C | refused: "Temperatur: Bitte geben Sie eine Zahl ein."; 21 rows before and after |
| Temperature, pulse | German | `37,5`, `80` | - | saved 37.5 °C, 80 /min |
| Temperature | Arabic | `٣٧٫٥` | saved 37.5 | - |
| Height | Arabic | `١٧٦٫٥` | - | saved 176.5 cm |
| Controlled drug, drawn up | Arabic | `٢٫٥` | refused "type a number" (wrong: it is a number) | saved 2.5 mg |
| Anesthesia dose (own pad) | Arabic screen | `1.000` | saved 1 mg, no message | refused: "الجرعة: قد يعني 1.000 الرقم 1 أو 1000؛ …"; 1 dose before and after |
| Own limits table, mg per kg | Arabic | `٤٫٥` | - | saved as `4.5` |
| Temperature, pulse | English | `36.5`, `2` | - | saved 36.5 °C, 2 /min (unchanged) |

### How it is wired

- `apps/mobile/src/i18n/typedNumbers.ts` wraps `parseClinicalNumber` (plan D8). The
  parser gives a reason code; the wrapper adds the sentence that names the field.
- While typing, number boxes keep what was typed (Arabic digits shown as 0-9). Nothing is
  dropped or moved, so the reader sees the mark the person chose.
- Readers that take only Latin digits and a point (`padNumber`, `readMeasureEntry`,
  `readPositive`, web too) get the parser's plain text (`2.5`).

### Word contexts, the rest (as on the web)

- The chart lists' words (titles, empty lines, buttons, date labels, placeholders) are drawn
  with the meaning `chart list`, at all 18 places, as the web marks them. 32 phone rows
  merged into the web's rows; the drafts there were read and are right.
- The kinds of a visit carry the meaning `visit`: `In person`, `Video` share the web's rows;
  `Home visit` and `Field visit` (the phone's own words; the web says `Home`, `Field`) got
  new rows with the drafts they had.
- Left for the owner: the phone calls a running visit `Open`, the web `In progress`. Both
  mean the same state; one English word for both would give one row.
- `wordContexts.test.ts` fails when a phone word the web also lists has another meaning.

### Left

- The parser has no sentence of its own; the phone writes one per reason.
- The record's own pad has only a `.` key and Latin digits, so `2,5` cannot be typed there.
- Prescription quantity and dose stay free text (by design); not read as numbers.
