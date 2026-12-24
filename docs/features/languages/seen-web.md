# The web app with the real drafts: what was seen

Written on 2026-12-23 by the package `lang-p3-web-seen`. First look at the web app with the
machine drafts of `ar.json` and `de.json` (about 4,040 texts each).

**Nobody who reads Arabic or German as a first language has looked at any of this.** The
worker reads both languages as a machine does. Every row is still `machine`.

## How it was seen

- Production build with `UI_LANGUAGES=en,ar,de`, scratch database with the made-up seed, plus
  the app's own made-up anesthesia case (the demo sample: 6 events, 8 rounds, 1 dose, a struck
  fluid line, 2 checklist pauses).
- Signed in as the seeded admin (Triage) and as a seeded doctor. Arabic and German, 1280 and
  390 wide.
- About 180 pictures, kept outside the repository with a `READINGS.md`. Each picture has a
  dump of every text on the page. A script reads the dumps against the catalogs.
- Opened and read by eye: about 25 (about 17 in the first look, not written down by name; 8 after the hand marks, named there).
  The others were read through their text dump only: a dump does not see overlap, wrapping
  or an icon touching a word.

## How much reads in the language

From the text dumps, counted in letters. "Of all letters" counts names, notes and other data
as English, so it is too low. "Of known texts" leaves out data and every text that is not in
the list of texts, so it is too high. The truth for an area lies between the two.

Before this package (base `cf8105ff`):

| Area | Pictures (ar, de) | Arabic: of all letters | Arabic: of known texts | German: of all letters | German: of known texts |
|---|---|---|---|---|---|
| Sign-in, sign-up, after sign-up | 10, 10 | 65% | 87% | 63% | 87% |
| Home and the shell | 4, 4 | 37% | 57% | 40% | 58% |
| Patient list | 6, 6 | 22% | 64% | 24% | 69% |
| Create patient | 2, 2 | 28% | 55% | 28% | 56% |
| Chart (no anesthesia) | 31, 31 | 40% | 84% | 45% | 87% |
| Anesthesia record | 7, 7 | 24% | 84% | 27% | 87% |
| Print view of the chart | 1, 1 | 24% | 81% | 23% | 82% |
| Messages | 4, 4 | 51% | 74% | 59% | 79% |
| Profile and settings | 2, 2 | 70% | 92% | 72% | 94% |
| Notifications | 2, 2 | 34% | 80% | 43% | 85% |
| Admin, day to day | 12, 12 | 39% | 75% | 45% | 79% |

After the hand marks of this package:

Only the screens walked a second time, the same pictures on both sides, of all letters
(data counts as English). The dialogs, the print views, the admin sections and the other
areas were not walked again; nothing was marked there.

| Area | Pictures per language | Arabic before | Arabic after | German before | German after |
|---|---|---|---|---|---|
| Sign-in, sign-up, after sign-up | 6 | 61% | 72% | 57% | 60% |
| Home | 2 | 37% | 92% | 41% | 90% |
| Patient list | 2 | 22% | 39% | 23% | 42% |
| Chart, its sections | 18 | 45% | 65% | 48% | 63% |
| Profile and settings | 2 | 70% | 75% | 73% | 74% |

Most of what is left on the patient list and the chart is data: names, places, complaints,
notes, drug names, dates.

## Why text is still English

Most first, by cause. The draft exists for many of these texts; the screen does not ask for it.

| Cause | Where it shows | Examples |
|---|---|---|
| Text made in `packages/shared` (the marker skips the whole package) | Chart: vital names, visit lines, list titles, empty lists, "From patient", "Mark inactive". Anesthesia record: almost every line. Create patient: Male, Female, Yes, No | `Temp 37.1 °C · Pulse 78 /min`, `No problems recorded.`, `Round: pulse 84 · BP 128/82 · SpO2 98`, `Surgeon-led, with a watcher` |
| A stored value drawn as it is | Patient list: status, priority, specialty, language. Home and profile: account type. Sign-up: Clinician, Triage | `Pre-Op / Not Cleared`, `Routine`, `Orthopedic Trauma`, `Triage` |
| A label kept in a list of constants | Admin dashboard: every section title and group. Patient list: column titles, tabs. Export options | `New Signups`, `Chief Complaint`, `Active`, `Discharged` |
| Server-made text | Notifications, the admin setup checklist | `New patient registration: Yusuf Saad via Telegram`, `Turn on the staff bot` |
| A sentence the marker cannot join | Sign-up success, forgotten password, licence upload, counts with an `s` | `14 patients`, `7 lab results · 0 notes · 1 prescription` |
| A date written by the browser | Notifications, patient list, visits | `12/23/2026, 7:23:35 AM`, `Dec 22, 2026, 7:23 AM` |
| Data | Everywhere | names, hospitals, complaints, notes, drug lines |
| `{noun}` filled with an English word | Chart lists | `إضافة problem`, `allergy hinzufügen` |

## Draft rows changed through the tool

Only clear mistakes for what the screen shows. Status stays `machine`.

| id | Language | English | Before | After | Why |
|---|---|---|---|---|---|
| `rdf70f8fcd7` | ar | Denied | المرفوضون | مرفوض | The screen shows it as the state of a request, beside "معتمَد" and "قيد الانتظار". The draft said "the denied people". The glossary has "مرفوض" for this status. |
| `rf6635d3fca` | ar | Open Patient | فتح المريض | فتح سجل المريض | The button opens the patient's chart. The draft read "open the patient". |
| `r7600879d0f` | de | Open Patient | Patientin/Patient öffnen | Patientenakte öffnen | The button opens the patient's chart. The draft read "open the patient". |
| `rca37209e88` | ar | Status: | الحالة | الحالة: | The colon of the English was lost. |
| `rd31b0b2d52` | ar | To | إلى: | إلى | The English has no colon. Shown as the end of a date range and as a column title. |
| `r800df18462` | de | Marks | Marken | Markierungen | The row of short event marks on the anesthesia page (C1, AS, IND). "Marken" means brands or stamps. |
| `r33b20348c3` | de | Patient {lastName} | Patientin/Patient {lastName} | Pat. {lastName} | Layout, not meaning: at 390 the card title was cut to "Patientin/Pa…" and the family name was not shown. The glossary pair does not fit the space. |

## Drafts that look wrong and were left

| id | English | Shown | Why left |
|---|---|---|---|
| `rd35c7fe1e6` (ar) | Last Name | `العائلة اسم` (the two words in the wrong order; it should read `اسم العائلة`) | The text of a patient table (`patient-form-translations.ts`), which patients see today. Staff see it on the profile and on Create user. The table is not ours to edit: reported |
| `r3a6ee41c08` (ar) | Submit | `يُقدِّم` ("he submits") on buttons | A patient table's text. The glossary has `إرسال` for the button |
| `r5b32c03dfe` (ar), `rf60ac86860` (de) | Open | `فتح` / `Öffnen` | Right for a button. The feedback list also uses "Open" as a state, next to "Resolved" and "Closed": there it should be `مفتوحة` / `Offen`. Needs a context mark in an admin file |
| `rc9ae1dbbc5` (de) | To | `Bis` | Right for the end of a date range. The staff bot's send table uses "To" as "sent to": there it should be `An`. Needs a context mark |
| `rc5908d8c0d` (ar) | Active | `نشطة` | Feminine, right for a mission. The push devices list uses it for a device, beside `غير نشط` (masculine) |
| `rec5076b716` (ar) | Clearances before surgery | `الإجازات قبل الجراحة` | Follows the glossary (`مُجاز للجراحة`). `إجازة` also means leave or holiday. The glossary marks it unsure |
| several (de) | Visit | `Konsultation` | Follows the glossary. On the chart it stands for every contact, also a ward visit |

## Text that is cut off or runs over

| Where | What | State |
|---|---|---|
| Patient list at 390, German | Card title `Patientin/Patient Karimi` was cut to `Patientin/Pa…`: the family name was not shown | Draft shortened to `Pat. {lastName}` |
| Sign-in at 390, German | The card was wider than the screen: `Datenschutzerklärung | Nutzungsbedingungen` does not wrap, and `Hier registrieren` ran off the edge | The two links may wrap now (see Small fixes) |
| Notifications at 390 | The page is wider than the screen: 414 px in English, 439 in Arabic, 465 in German. The buttons at the top are pushed off | Not fixed. It is there in English too |
| Chart, visit lines at 390 | A value can break after its number (`Pulse 78` / `/min`) | See Small fixes |
| Patient list at 1280, Arabic | The hospital menu in a row shows the end of the name (`pital`) | Not fixed |
| Menu button, Arabic | The three lines sit half outside the black corner | Not fixed |
| Home, Arabic | Icon and text touch on the cards and on the account type line | Not fixed |

## Clinical values

Read in Arabic on the chart, the vitals form, the open visit, the medicine list, the
prescription dialog and the anesthesia record: every value kept its order and its unit
(`37.1 °C`, `78 /min`, `124/80 mmHg`, `26.3 kg/m²`, `Paracetamol 1 g`, `Ketamine 163 mg IV`,
`Fluid in 500 ml`, `+962 790001000`, `000001`). The anesthesia page grid stays left to right.

One place was wrong: the **anesthesia print sheet**. It is held left to right, and the marker
translated its labels. A label in Arabic letters followed by a number pulled the number to
its other side: `20 :التاريخ Dec 2026` for the date, `81.5 :الوزن kg, weighed 19 Dec 2026` for
the weight. The sheet's own first lines say it is printed in English for the host hospital,
so the file is now left out of the marker (see Small fixes).

Nothing was translated or reformatted inside a value. Dates are still written the English
way on Arabic and German screens (`Dec 22, 2026, 7:23 AM`): the screens do not call
`clinicalDateOr` yet.

## Sentences built from parts

| Where | What comes out | Needs |
|---|---|---|
| Chart lists | Was `إضافة problem`, `problem hinzufügen`. Now the noun is translated: `Problem hinzufügen`, `إضافة مشكلة`. `Remove this {noun}?` is still built from parts: German needs the article, Arabic the gender | One text per noun |
| Anesthesia record, monitors | Two lines read `Pulse oximeter: مستخدَم`, three read `ECG: not in use (Not available here)` | The shared lines marked |
| Sign-in | `عرض (لمقدّمي الرعاية الصحية والفرز)` then the link: one phrase in two rows | One sentence with the link inside |
| Counts | Was `14 patients`, `7 lab results · 0 notes · 1 prescription`. Now plurals with the six Arabic forms: `14 مريضًا`, `لا نتائج مختبر · ملاحظة واحدة`. `Visits(2)` and the counts in the menu are still joined | The joined ones marked |

## Hand marks added

Rows drafted for them, in both languages, through the tool:

| Batch | Arabic rows | German rows |
|---|---|---|
| marks-1 | 124 | 104 |
| undrafted | 4 | 4 |
| picker | 1 | 1 |

What was marked, and what is left, per area: see "Where the marking stopped" below.

### Where the marking stopped

Hand marks before: 14. Now: 152. Places the tool still lists for a hand mark: 604 before,
596 now (most marks here were on labels kept in lists of constants, which the tool does not
count as places).

| Area | Marked | Left, and why |
|---|---|---|
| Sign-in, sign-up | The sentence before the sign-up button, the words before the terms link, the sentence with a link after signing up | `Waiting… {seconds}` on the Telegram approval; two hand plurals on the licence step and one on the mission step; "Session expired" (the code compares this text); the sign-up forms past the password step were not seen |
| Shell and home | The menu's names, the six cards on the home page with their descriptions, the regions line, the account type | The count inside "Messages (3)" and "Notifications (3)" is joined in code; "Save current page", "Change Account Type" |
| Patient list | Page titles, column titles, the count as a plural, the tabs (Active, Discharged, All Patients, My Cases, I'm Lead, All), status and priority through label functions | Names of the saved views ("My urgent cases", "Unassigned leads"), "Select Specialties", "1 conflict", "2 specialties", "Not Assigned", "N/A", the filter chips (`Hospital: {name}`); the language a patient speaks is a stored value and has no label function yet |
| Chart | Section titles, the words of the five lists, allergy severity, where a row came from, the names of the vitals, kind and state of a visit, "Last visit: …", the counts on a visit's line as plurals | The short names on a visit's line (Temp, Resp, BP): Arabic needs a clinician's choice; "Remove this {noun}?" and "Add {noun}" stay sentences built from parts (German needs the article, Arabic the gender); the dialogs, the export box, the print view |
| Anesthesia record | Nothing | Not started. 76 places are left in `components/patient-chart`, most of them here |
| Create patient, messages, notifications, admin | Nothing | Not started |

Rules kept: no stored value, key or compared text is marked. `apps/web/lib/i18n/labels.ts`
marks the words with `msg()` and a label function looks the word up where it is drawn.
`labels.test.ts` fails when one of the lists gains a word that is not marked.

### English is unchanged

Two builds in the same folder with `UI_LANGUAGES` unset: the base `cf8105ff` and this branch.

| What | Result |
|---|---|
| Words a browser draws: 20 screens at 1280 and at 390, signed in (40 dumps, 5,017 lines: text, labels, placeholders, options, every clinical value with its attributes) | 26 equal. 14 differ only in the one-line style on the 10 values of a visit's line (see Small fixes) |
| Served pages of the earlier proof set (57 HTML pages, 27 JSON answers) | JSON: 27 of 27 equal byte for byte. HTML: the text between tags and every tag outside scripts equal on 55. The other two (the patient privacy page, English and German) differ in where a streamed part arrived, once in each direction; the Arabic one is equal |
| Script tags | One more on 53 pages: the label file is a new module |
| Built server modules | 4,431 before, 4,439 now. 4,412 the same. 8 new (the label file, the language card, and facade parts now loaded on more pages). 19 changed: the two catalogs, the status file, and the pages edited here |
| Web tests | 3,234 pass, 631 skip, 0 fail (base 3,212 pass: 22 new tests) |
| Shared tests | 1,000 pass (base 999: 1 new test) |
| Types | web: the 1 old error in `scripts/migrate-license-keys.ts`; shared: none |
| Tool | `check` passes: 4,845 English texts, ar 4,846 rows, de 4,826 rows |

Not run: the phone's tests. `react.ts` gained a prop the phone ignores.

### What catches a stored value marked by hand

Tried on purpose, then put back: `CLEARED_STATUS = t('Pre-Op / Cleared')` in
`packages/shared/src/anesthesia/webClearance.ts` and `t('Pre-Op / Cleared')` inside
`PATIENT_STATUS_VALUES`.

| Check | Result |
|---|---|
| Shared type check | Fails for the typed list: `enums.ts(15,3): Type 'string' is not assignable to type 'PatientStatus'`. Says nothing about `CLEARED_STATUS` |
| `cli.cjs status --strict` and the shared test "source.jsonl equals a fresh extract" | Fail, but only because the list of texts is stale. After `extract` both pass |
| `cli.cjs check` | Passes |
| Web tests (3,234) and the other shared tests | Pass: in a test the language is English, so the value is the same |

So: a hand mark on a plain stored constant is not caught by any test. It shows only as a new
line in `source.jsonl` for whoever reads the diff. A check for it is still to be written.

One guard did catch a real slip in this package: `accountWords.guard.test.ts` failed when the
label file spelled the stored word for a triage account. That commit was pushed with the test
failing, because only part of the web tests had been run; the next commit lists the word in the
guard's list with its reason.

## Small fixes

| Item on the "still wrong" list | State |
|---|---|
| The sign-in page's one English sentence | Fixed: "Do not have an account?" is marked and drafted |
| A value breaking after its number at 390 | Fixed on a visit's line with `<Clinical oneLine>` (a small prop on the facade, said in `contract.md`). In English too the line now breaks before a value, not inside it. Not yet used anywhere else |
| The language menu for a signed-in person | Done: a card above Units on the profile page, drawn only when more than one language is offered. Both languages show their draft note. Changing it was tried in the browser (German to Arabic, the page came back right to left) |
| Create patient, Mission: `- Active Intake` moves in front of the name | Not done. It is text joined inside an `<option>`; it needs the mark and a choice of where the note goes |
| Prescription page: the QR dialog's close button, the table's column titles, the card 18 px too wide at 390 | Not done, not looked at again |
| Print view's BMI line, the anesthesia print sheet | Not done |

Seen new in this walk and not fixed:

- Home at 390 in Arabic: the card's icon touches the first letter of its title, and the fixed
  header lies over the top of the greeting.
- Patient list at 1280 in Arabic: the hospital menu in a row shows the end of the name
  (`…spital`), and the column title `اللغة التي يتحدث بها` wraps to four lines.
- Notifications at 390: the page is wider than the screen (49 px in Arabic, 75 px in German).
- A visit's line in Arabic mixes directions: the name and values run left to right, the
  counts at the end right to left.
- German tabs on the patient list read `Alle` twice (All Patients, and All of whose cases).

## For a native reviewer, now that screens exist

Look at these first, with the pictures beside the review file:

1. Sign-in and sign-up: the first thing anyone sees. Is `إنشاء حساب من هنا` / `Hier registrieren`
   the natural button text? Is `Für Behandelnde und Triage:` understood?
2. The words for people: `مقدّم الرعاية الصحية` and `Behandelnde` for "Clinician" are long and
   show in many titles. `Patientin/Patient` did not fit a phone card.
3. Clearance: `الإجازات قبل الجراحة`, `مُجاز للجراحة`, `Freigaben`, `Narkosefähig?`.
4. The anesthesia record: `الصفحة` / `Die Seite`, `العلامات` / `Markierungen`, `من شارك فيها` /
   `Wer beteiligt war`, `وقفات قائمة التحقق`, `Messrunde`, `جولة`.
5. `Konsultation` for every visit; `زيارة` reads well.
6. The patient tables' Arabic that staff now also see: `العائلة اسم`, `يُقدِّم`.
7. Buttons in Arabic are verbal nouns (`حفظ`, `إلغاء`, `تعديل`). On the screens this reads
   evenly; a reviewer should confirm it once, not row by row.

## Not seen

- Sign-up after the password step (the browser tool does not type passwords), two-step
  sign-in, forgotten password, the sign-in refusal of an account that waits for approval.
- A live anesthesia case: the web shows records, the phone charts them. Recovery rounds,
  controlled-drug lines and a local anesthetic limit are not in the made-up case.
- Toasts and error messages, most confirm dialogs, the chart's call screen, the pharmacy page.
- The admin sections for IT (they stay English), legal documents, beta features.
- The printed pages on paper: the pictures of the two print views were drawn without their
  print layout, so only their text and its order were read.

## The anesthesia record, marked (`lang-p3-web-anes`)

Seen on a dev server with the drafts, Arabic and German, 1280 and 390: the section in the
chart, the assessment form, one signed case. Drafts only; nobody who reads Arabic or German as
a first language has looked.

### How it is done

- The record's wording is made in `packages/shared/src/anesthesia`. Every builder there takes
  the reader's translator as its last argument and gives English when none is named
  (`reader.ts`). English is what the phone, the tests and the printed sheet get.
- The lists (steps, monitors, fluids, checklist questions, assessment choices) keep their
  English text: it is their stored value or key. `word()` draws the reader's word.
- A line built from parts is one message with values (`Round: {readings}`,
  `{monitor}: in use`, `Signed by {name} on {day} at {time}`). Counts have plural forms.
- A dose, a unit, a route, a time and a short mark are passed in as values and held left to
  right. Drug names are never looked up.
- A record line takes the direction of its words, not of its first letter
  (`components/i18n/RecordText.tsx`): a dose line begins with the drug name.

### Share in the language

Letters on the three screens; data (names, typed notes, drug names, the operation) counts as
English. Before: the last package's pictures. After: this package's. The screens now hold an
assessment, so the two sides are not the same pictures.

| | Before | After |
|---|---|---|
| Arabic, of all letters | 24% | 85% |
| Arabic, of the texts the list knows | 31% | 99% |
| German, of all letters | 25% | at least 71% |
| German, of the texts the list knows | 34% | at least 93% |

The German count takes a German line with a value in it for English, so it is too low. By eye
the same things stay English in both languages.

### Still English, on purpose

- Drug names, doses, units, routes, times, the marks `C1 AS IND C2 N SE HO AE`, `Y` and `N` in
  the voice row, `SpO2`, `EtCO2`, `ASA`, `Mallampati` in German.
- What a person typed: the operation, a note, a fluid's name, the hospital, people's names.
- The WHO credit under the checklist pauses. `checklist.ts` says it must not be reworded.
- The printed sheet, whole. See the question below.

### Still wrong

| Where | Arabic | German |
|---|---|---|
| History line | items are joined with a Latin comma: `مرض قلبي, السكري` | fine |
| Date with time | the facade's `23 ديسمبر 2026, 04:34` has a Latin comma | fine |
| Fasting fields of the form | the browser's own date control: `12/23/2026, 04:34 AM` | the same |
| A dose at 390 | can wrap between amount and unit (`5000` / `ml`); order is kept | the same (English too) |
| The page at 390 | row names and totals only, no time columns | the same (English too) |
| The page's section names at 1280 | fine | `FLÜSSIGKEITEN UND VERLUSTE` runs a little over the first column line |
| A fact at 390 | fine | `Allgemeinanästhesie` fills its cell to the edge |
| A person's role typed with the name (`Rami Sabbagh, nurse`) | English: it is typed text | the same |
| Typed text in a note or a plan | left to right inside an Arabic line, as typed | as typed |

Not seen at all: a running case, rounds in recovery, a controlled-drug line, a local anesthetic
limit, an entry added after signing, the sheet on paper.

### The checklist follows WHO's wording

The English of these rows (context `anesthesia`) is the WHO Surgical Safety Checklist's own
wording, British spelling included. A reviewer should set them against WHO's Arabic edition and
a German hospital edition, not translate afresh. The tool cannot write this into the rows' notes.

- The three pause names: `Before induction of anaesthesia`, `Before skin incision`,
  `Before patient leaves operating room`.
- The 19 questions of `CHECKLIST_PAUSES` in `checklist.ts`, from
  `Has the patient confirmed his/her identity, site, procedure, and consent?` to
  `To surgeon, anaesthetist and nurse: What are the key concerns for recovery and management of this patient?`
- The two long answers: `Yes, and equipment/assistance available`,
  `Yes, and two IVs/central access and fluids planned`.

### Draft wordings a reviewer should look at first

| English | Arabic draft | German draft | Why |
|---|---|---|---|
| Round: … | `جولة:` | `Messrunde:` | no settled word |
| called out by {name} · read back | `طلبها شفهيًا` · `أُعيدت قراءتها` | `angesagt von` · `zurückgelesen` | closed-loop wording |
| responds to voice: yes | `يستجيب للصوت: نعم` | `reagiert auf Ansprache: ja` | |
| Anesthetic officer | `فنّي/فنّية التخدير` | left as `Anesthetic Officer` | no German job of that name |
| Surgeon-led, with a watcher | `بقيادة الجرّاح، مع مراقِب` | `Chirurgisch geführt, mit Überwachungsperson` | |
| Tourniquet up / down | `شدّ العاصبة` / `فكّ العاصبة` | `Blutsperre angelegt` / `geöffnet` | |
| Ready / Not ready | `جاهز للتخدير` / `غير جاهز للتخدير` | `Narkosefähig` / `Nicht narkosefähig` | glossary row is unsure |
| Mallampati choices | begin with `الدرجة` | as English | see the rows changed |
| Beta | `تجريبي (بيتا)` | `Beta` | glossary |

### Rows changed after their first draft (all this package's own, all `machine`)

| Row | Before | After | Why |
|---|---|---|---|
| ar `r642d689a76`, `rd268c11f48`, `raff37d5902`, `r42d5975d10` (Mallampati I to IV) | `II: تُرى اللهاة جزئيًا` | `الدرجة II: تُرى اللهاة جزئيًا` | a choice that began with the numeral was laid left to right and the numeral came last |
| ar, the blood-loss question of pause 1 | `… 500ml (7ml/kg عند الأطفال)؟` | `… 500ml (أو 7ml/kg عند الأطفال)؟` | the two values joined into one run and the brackets no longer matched; a word between them keeps each in place |

### Questions

1. **The printed sheet.** The anesthesia plan (D15) says the copy for the host hospital is in
   English first. Until now its headings followed the screen's language and its lines were
   English. This package made it English whole: the build no longer marks
   `AnesthesiaPrintSheet.tsx`, and it is given the record's own wording. To let it follow the
   reader instead: take out the `i18n-auto: off` line and pass the reader. The owner decides.
2. **Units in the WHO questions** (`500ml`, `7ml/kg`): kept as WHO prints them. WHO's Arabic
   edition writes them in Arabic letters. The glossary says units are never translated.

## The chart's dialogs (`lang-p3-web-anes`)

What changed:

- A sentence that was built from parts is one message with values: the undo line after a
  visit or a result is removed, the two boxes that ask before removing, the warning about
  values outside the usual range, the care team's join-as-lead text, the cancel-prescription
  text, the export box's warning and its FHIR lines.
- "Remove this {noun}?" is one sentence for each kind of chart list (`REMOVE_ITEM_TITLES` in
  `labels.ts`): Arabic and German need the right article and gender per noun.
- The built-in lab tests whose name is a word (Hemoglobin, Platelets, Urinalysis …) are drawn in
  the language. The stored name of a result stays English. Abbreviations (ALT, CRP, INR, HbA1c)
  and a test a person typed are drawn as they are.
- The chart-list confirmation uses the placeholder names of the phone's same sentence, so both
  screens share one row.

Still English in these boxes:

| What | Why |
|---|---|
| Dates of visits and results (`Dec 22, 2026, 7:23 AM`) | the dates step |
| `Not sent to the patient yet`, `Send on Telegram`, `Sent on Telegram` | made in `packages/shared` (`medications/utils.ts`, `messaging/channels.ts`); not marked there |
| `Dr. {name}` and the patient's language (`Arabic`) in the prescription drawer | not reached |
| Group names in the send-to-chat picker (`Clinicians`, `Triage`) | not reached |
| Units and abbreviations (`mmHg`, `/min`, `ft/in`, `BMI`, `SpO2`) | never translated |
| Names, notes, drug names, reasons for a visit | data |

Draft wordings a reviewer should look at first:

| English | Arabic draft | German draft |
|---|---|---|
| entered in error | `أُدخلت بالخطأ` | `irrtümlich eingetragen` |
| Visit of {when} | `زيارة {when}` | `Konsultation vom {when}` |
| Attending: {name} | `المعالج: {name}` | `Verantwortlich: {name}` |
| You will join as Assistant … new lead surgeon | `مساعد` … `جرّاحًا قائدًا جديدًا للفريق` | `Assistenz` … `neue leitende Chirurgin/neuen leitenden Chirurgen` |
| Type and screen | `فصيلة الدم ومسح الأضداد` | `Blutgruppe und Antikörpersuchtest` |
| Alk phos | `الفوسفاتاز القلوي` | `Alk. Phosphatase` |
| Edit History | `سجل التعديلات` | `Änderungsverlauf` |

Seen and not judged: at 390 the floating bar of the shell lies over the section's heading when
the page is scrolled to a form. English was not compared for this.

## After merging `feat/languages` with the phone package (`lang-p3-web-anes`)

- The review files were taken from `feat/languages`, the extract was run, and this branch's
  drafts were taken in again through the tool from the kept import files: 284 Arabic rows and
  264 German rows. 7 rows per language were already there with the same text.
- Left out, because `feat/languages` already had another draft and the glossary does not
  decide:

| Row | English | Draft on `feat/languages` (kept) | This branch's draft (left out) |
|---|---|---|---|
| ar `rdf1720abd7` | Remove this problem? | `إزالة هذه المشكلة الصحية؟` | `إزالة هذه المشكلة؟` |
| de `r42c66a7558` | Remove this family history? | `Diesen Eintrag der Familienanamnese entfernen?` | `Diese Familienanamnese entfernen?` |

- `anesthesia/clock.ts` was changed on both sides. `formatDay` now follows the screen's
  language when no reader is named (the phone) and the reader when one is named. The record's
  own English stays English on the printed sheet.
- The guard found 23 places in the phone's new hand marks. All are shown text: an alert
  (`notify`), the label of an undo line (`removedLocally`), a heading being measured
  (`wordFitFontScale`) and the value of a field nobody can type in (`ReadOnlyField`). The scan
  learned these four shapes; no phone code was changed.
- Phone tests for the anesthesia folders after the merge: 19 suites, 284 tests pass. The rest
  of the phone suite was not run here.

## Dates on the web (`lang-p3-web-anes`)

- The chart, the patient list, staff messages and notifications print a date through
  `clinicalDateOr`: English as before, the other languages `22 Dez 2026, 07:23`.
- English and the other languages do not show the same parts. English keeps what each place
  showed (some without the year, some with seconds, some 12-hour). The other languages always
  get day, month as a word, year and a 24-hour time.
- A stored date of birth is shown as the calendar day it is, in every language (`dobShown`).
- Still English: the admin pages, the profile pages, the date pickers, the date field of a new
  note. See `testing.md` → Dates the web formats itself.

## Prescriptions, print, admin, the rest (`lang-p4-web-rest`)

Seen on a scratch stack with seeded data, signed in as the seeded doctor and the seeded admin,
Arabic and German at 1280 and 390. Pictures and their readings are outside the repo. All
drafts are machine drafts; nobody who reads Arabic or German as a first language has looked.

### Share in the language

Arabic at 1280, letters on screen that are Arabic. The rest is data: names, drugs, doses,
what a person typed, specialty names from the database. The German count is too low to be
used: a German sentence cut around a bold word, or a label with a colon, counts as English.

| Screen | Before | After |
|---|---|---|
| Medications section | 67% | 71% |
| New medicine request | 70% | 76% |
| Previous prescriptions | 50% | 63% |
| Prescription drawer | 58% | 71% |
| Cancel box | not measured | 100% |
| Export box | 95% | 100% |
| Printed chart | 39% | 62% |
| Admin home (titles, groups, checklist) | 20% | 98% |
| Admin: create user | not measured | 98% |
| Admin: new sign-ups, existing, denied users | not measured | 79%, 75%, 77% |
| Admin: missions, join requests, profile requests | not measured | 79%, 96%, 73% |
| Create patient | not measured | 66% |
| Messages, notifications, own profile | not measured | 87%, 62%, 77% |

The tool's `status`: 529 places left for a hand mark before, 510 after (admin dashboard 196
to 192, chart 41 to 29). Most of this package's texts were lists of constants and lines made
in `packages/shared`, which that count does not hold. Texts: 5,270 to 5,435 English; rows
5,448 to 5,633 Arabic, 5,284 to 5,453 German.

### Prescriptions

- The lines made in `packages/shared/src/medications` and `messaging` take the reader's
  translator as last argument and give English without one, as the anesthesia builders do.
  The web passes its reader. The phone passes none and reads English as before.
- Who cancelled is one sentence per canceller, not "Cancelled" + "by" + a role. Failed
  attempts are a plural. A patient's reason code is shown as the sentence the patient was
  offered.
- Never translated or reordered: drug, dose, frequency as typed, diagnosis as typed, record
  number, the order's number, the typed reason. A typed reason is held in its own direction
  (`<bdi>`), so its full stop stays at its end in Arabic.
- The date of birth in the drawer and the typed date field can no longer be read with day and
  month the wrong way: `10 Jan 1992`; the typed field is held left to right like a phone
  number.
- Saved and cancelled from the Arabic screen, a medicine request sent from the German screen:
  the stored rows hold the English keys and the text as typed (`cancelled_by_role` `doctor`,
  `Every 12 hours for 7 days`, `2 g IV`). Rows are in the package's report.

Staff side against the patient's tables (`patient-rx-translations.ts`, not changed), same
English on both sides: 36 equal, 4 different.

| English | Patient table | Staff row | Note |
|---|---|---|---|
| Doctor Specialty (ar) | `تخصص الطبيب` | `تخصص مقدّم الرعاية الصحية` | The glossary says "clinician" for staff; the patient reads "doctor". Same person, two words |
| Last name (ar) | `اسم العائلة` | `اسم العائلة` and, in one older row, `العائلة اسم` | The older row has its two words the wrong way round. Not this package's row |
| Country (ar, de) | `البلد`, `Land` | the same, and one row that reads `country` | The second row is a key shown in small letters, not a contradiction |
| The prescriber | `الطبيب` (4 times) | `واصف الدواء` (glossary, marked unsure) | A patient reads "the doctor", staff read "the prescriber" |

German uses `Rezept`, `stornieren`, `storniert` on both sides.

### The printed chart and the export box

The plan decides: print follows the web (README F23, D16). So the printed chart and the
export box are marked. The anesthesia sheet stays English (D15) and was not touched.

- The printed part carries its own language and direction: the print frame has none.
- Lab values, drugs and doses are held left to right. 22 values checked in the Arabic print.
- Still English in print: the sender word `patient` on a Telegram message and
  `No preference` (stored values drawn as they are), specialty names and everything typed.

### The admin dashboard

- Section titles and group names are lists of constants: drawn through the label function.
  Search finds a section by its English or its translated title.
- Table headers (`header: "Email"`, 84 texts) are marked in `lib/i18n/tableHeaders.ts` and
  drawn by the two table headers. A column keeps its English header: the CSV export, keys and
  the short form of a folded column read it. A test fails when a table gains a header that is
  not marked.
- The setup checklist's sentences are marked where they are made
  (`lib/admin/setupChecklist.ts`) and written for the reader the route names: the web's
  language cookie. A request without it is answered in English as before.
  **The phone** would get its language by sending the same cookie (`fl_lang=<language>`) with
  the two checklist requests. Nothing else changes. The phone was not changed.
- Stored words drawn through label functions, never changed: account type, a mission's
  status, an account type's short description.
- One Arabic row is not taken by the tool: in "Close port 8000 in your firewall" it reads
  `8000 in` as a measure in inches. The row stays English. The draft is in the report.

Not marked: the IT sections (legal documents, data exchange, backups, storage, staff bot,
translation service, templates). They stay English. The admin dashboard still has 192 places
for a hand mark, most of them there.

### Create patient, messages, notifications, dates

- Notifications at 390 was wider than the screen in every language (English 414, Arabic 439,
  German 465 of 390). Cause: the tab strip could not become narrower than its three tabs and
  pushed the page. The strip may now shrink and scrolls inside itself; the tabs are tighter
  below 640. Now 390 in all three. From 640 up nothing changes.
- 35 dates under the admin and profile pages and the new-note forms go through
  `clinicalDateOr`. Left: one date written into a file, and 62 places in other shapes (date
  pickers, relative times, dates with their own options). They stay English.
- Create patient: title, tabs, the history lists' words. The page file is `.jsx`, which the
  text tool does not read, so its four texts are marked in `labels.ts`.
- **Still English on create patient:** the stored choices (Male, Female, Other, Prefer not to
  say, Yes, No, the language names). Drafts exist. They need label functions on the selects
  and a read-back of what is stored. Not done.
- Messages: the two tab names and the line of a thread with no message.

### Small things from the earlier packages

| Thing | What was found | Done |
|---|---|---|
| `Remove this {noun}?` | Already one sentence per kind since the last package | Nothing left |
| Lengths of time in the anesthesia record (`10 min`, `8 h 03 min`) | One helper, `formatMinutes`, now takes the reader. German keeps `min` and `h`. Arabic draft: `8 س 03 د` | Done. Numbers keep their order |
| `Y` / `N` in the voice row | The grid's stored letters | Left. A clinical record |
| The new-note date field | Read-only clock. No code reads its value; the note's date is set on the server | Routed |
| Home at 390: icon touches its title | The same in English on the base build: the row's spacing class gives no space | Left. Not a language fault; one class would fix it for all |
| Home at 390: header over the greeting. A piece of the brand name over the anesthesia header at 1280 | The top bar is fixed and see-through in every language; scrolled content shows under it | Left. A design choice for the owner |
| Latin comma in `23 ديسمبر 2026, 04:34` and in joined lists | Made by the date facade, a lead file | Left |

### Text that runs over

- Admin missions at 390 in German: the `Einsatz erstellen` button touches the heading and
  runs about 4 px over the card. English was not compared.
- Missions table in Arabic: the first draft for "planned" broke over two lines in its badge;
  changed through the tool to `مخطَّطة`.

### English is unchanged

Two production builds with `UI_LANGUAGES` unset, base `96dda27f` against this branch, the
same walk at 1280 and 390: sign-in, shell, home, patient list, create patient, messages,
profile, notifications, eight admin screens, nine chart sections, six prescription screens,
the export box, the printed chart full and anonymous.

| Check | Result |
|---|---|
| Text of each screen (70 dumps) | 58 equal. 12 differ only in a new `<bdi>` around the same words: lab values in print, the typed reason |
| Pictures (70) | 59 equal pixel for pixel. Notifications at 390 differs as wanted. 4 print pictures differ in the minute of the export time. 2 sign-up pictures differ in a moving loader. 1 differs in the scroll bar, 1 in the floating bar caught while fading, 2 with no pixel over the threshold |
| Tests that read English | pass unchanged |

### For a native reader first

1. The cancellation sentences and the cancel box: a patient's safety hangs on them.
2. `واصف الدواء` for "prescriber" (the glossary marks it unsure) against `الطبيب` on the
   patient's page.
3. `8 س 03 د` for a length of time in the anesthesia record.
4. The printed chart's labels: `مقدّم الرعاية الصحية المعالج`, `Verantwortliche behandelnde
   Person`, `Kurznotiz`, `Familienanamnese`.
5. The setup checklist's long sentences and the 84 table headers (short words without
   context: `Read`, `Queued`, `Source`, `Method`).
6. German forms with a slash (`Patientin/Patient`, `Ärztin/Arzt`) in narrow table headers.

### Questions for the owner

- Should a patient's page and the staff's screens use the same word for the prescriber in
  Arabic?
- May `min` and `h` be written with Arabic letters in a clinical record, or should the unit
  signs stay Latin as `mg` and `ml` do?
- Is a printed chart for another hospital wanted in English even when the screen reads in
  Arabic or German? Today print follows the screen.
- The see-through fixed top bar lies over scrolled content in every language. Wanted?

## Typed numbers on the web (`lang-p5-web-numbers`)

Step 1: every staff web field a person types a number into, read as the code stands at
`f63b3b1c`. "Same on main" compares the reader with `origin/main` (`d0ab32ec`): every reader
below is the same there; this branch changed only how values are shown.

Inputs used: `2,5`, `٢٫٥`, `2.5`, `2,500`, `2.500`, `2.5.1`, `2 5`, `2,5 mg`, empty, `２．５`
(full width). The answers of each reader for each input come from one script that calls the
readers themselves (`p5w/readers_table.ts`, output `readers-table-before.json`). Rows marked
**tried** were also typed in a browser or sent by request on a local stack, and the stored
value was read back from the database.

### Headline: a different number stored than typed, without a word (main and this branch)

| Field | Typed | Stored | Seen |
|---|---|---|---|
| Every vital on the chart (temperature, pulse, respiration, SpO2, height, weight, blood pressure) | `2,500` or `2.500` | 2.5 | tried: weight `2,500` saved as `2.5 kg`, "Vitals saved" |
| Every lab result (the 15 number labs and "other test") | `1,200` | 1.2 | tried: ALT `1,200` → 1.2 U/L; ferritin `1,200` → 1.2 ng/mL |
| Patient Info height and weight (and the same field sent as text) | `2,500`, `2.500` | 2.5 | tried by request: 200, `weight_value` 2.5 |
| Admin › Beta › limit table, own rows (mg per kg, at most mg) | `2,500` | kept as typed, read as 2.5 by every check | tried by request; the check's reading from the readers script |
| Admin › Beta › drug list, strengths stocked | `0,5%, 50 mg/ml` | `["0", "5%", "50 mg/ml"]` | tried in the browser; the list shows `0, 5%, 50 mg/ml` |
| Messages › add people › "Include past N days" (not clinical) | `2,5` | 25 days | headless Chromium hands over `25` from a number box (below) |

The first four all take the first comma as the decimal mark. So `2,500` means two and a half,
where an English reader means two thousand five hundred, and `2.500` (a German thousand) is
read as two and a half too. A range warning exists for vitals only, and a weight of 2.5 kg
raised none. Platelets `250.000` happened to come out right (250 in the unit 10³/µL).

Also on main, not a wrong number but not right either:

- Arabic digits (`٧٢`) are refused on every vital with an English sentence ("Pulse: enter a
  number"), also on the Arabic screen. In a lab field they are stored as text, not as a number.
- `2,5` with a unit, `2.5.1`, `2 5` and full-width digits are refused on vitals and stored as
  text in labs (labs accept text on purpose: "Negative", "<0.5").

### The table

| Screen | Field | Reader | `2,5` | Other forms | Stored where | Clinical | Same on main |
|---|---|---|---|---|---|---|---|
| Chart › Visits › Add vitals (**tried**) | temperature, pulse, respiration, SpO2, height, weight | `readMeasureEntry` → `parseMeasureNumber` (shared `visits/units.ts`) | 2.5 | `2,500`, `2.500` → 2.5; `٢٫٥`, `2.5.1`, `2 5`, `2,5 mg`, `２．５` refused ("enter a number", English); empty skipped | `patient_observations.value_num` | yes | yes |
| same form | blood pressure, two boxes | `parseDecimal` (a copy in `visitsHelpers.ts`) | 2.5 | as above, then "systolic should be higher" | `components` | yes | yes |
| Chart › a vital's Edit, inline blood pressure | the value | `buildVitalUpdate` → the same two readers | 2.5 | as above | `value_num`, `components` | yes | yes |
| Chart › Add lab results (**tried**) | 15 number labs, "other test" result | `labValue` → `parseDecimal`; not a number → text | 2.5 | `2,500`, `2.500` → 2.5; `٢٫٥`, `2,5 mg`, `2.5.1`, `２．５` → text | `value_num` or `value_text` | yes | yes |
| Chart › a lab's Edit | the result | `buildLabUpdate` → `parseDecimal` | 2.5 | as above | as above | yes | yes |
| Chart › labs | reference range; type and screen, COVID, urinalysis | none (text) | text | text | `reference_range_text`, `value_text` | yes | yes |
| Chart › Patient Info (**tried** by request) | height, weight | browser: `readMeasureEntry`, sends a number; server: `readTypedMeasures` → `parseMeasureNumber` for text | 2.5 | as vitals; server answers 400 for what it refuses | `patients.height_value`, `weight_value` | yes | yes |
| Admin › Beta › limit table, own rows (**tried** by request) | mg per kg, at most mg, the same with epinephrine | `readPositive` (shared `localAnestheticLimits.ts`) when saving and at every check | 2.5 | `2,500`, `2.500` → 2.5; the rest refused ("use numbers above 0", English) | `la_limit_tables.own_rows`: the typed text | yes (the weight-based limit check) | yes |
| Admin › Beta › drug list (**tried**) | strengths stocked | `splitStrengths`: split at every comma | `2`, `5%` | `5,000 units` → `5`, `000 units` | `drug_list.strengths` | yes (the phone offers them when a dose is charted) | yes |
| Messages › add people (**tried**, the box alone) | include past N days | `<input type="number">` then `parseInt` | 25 | `2,500` → 2500 (`max={365}` does not stop typing) | request only | no | yes |
| Chart › anesthesia assessment | fasting times | `datetime-local` | n/a | browser's own picker | | yes | yes |
| Chart › medicines | "Dose and how often" | none (text) | text | text | list row text | yes | yes |
| Create patient, chart, profile | date of birth typed `MM/DD/YYYY` | the date field's own reader | | step 4 | | yes | yes |
| Create patient › CSV upload | date of birth | `YYYY-MM-DD` only, `parseInt` of each part | | | | yes | yes |
| Server, phone uploads | observation values sent as text | `coerceNumber` (`lib/visits/rules.ts`): plain point format, refuses `2,5` with 400 | 400 | `2.500` → 2.5; `1e3` → 1000 | | yes | yes |
| Server, phone uploads | anesthesia numbers sent as text | `num()` (shared `anesthesia/api.ts`): `Number()` | 400 | `2.500` → 2.5; `0x10` → 16 | | yes | yes |

Not numbers, left alone: phone numbers, record numbers, codes, sign-in codes, page and limit
parameters of routes. Prescriptions and anesthesia doses are typed on the phone only; the web
shows them.

Patient pages (not this package): the intake form's height and weight use the same shared
reader (`readMeasureEntry`), so they behave like the vitals row.

### What a browser hands over from a number box

`p5w/numinput.mjs` started Chrome for Testing 158 headless with `--lang=de-DE`, `ar-SA` and
`en-US` (`navigator.language` followed each) and typed into `<input type="number">` and into a
text box with `inputmode="decimal"`:

| Typed | number box, all three languages | text box with `inputmode="decimal"` |
|---|---|---|
| `2,5` | `25` | `2,5` |
| `2,500` | `2500` | `2,500` |
| `2.5.1` | `2.51` | `2.5.1` |
| `2 5`, `2,5 mg` | `25` | as typed |
| `٢٫٥` | empty (`NaN`) | `٢٫٥` |
| `２．５` | `2.5` | `２．５` |

The number box drops the comma without a word, in every language tried. A desktop Chrome
with a German system was not tried. Every clinical field on the staff web is already a text
box with `inputmode="decimal"`, which hands over what was typed; the only number box is the
chat history days above. Decision: the clinical text boxes stay as they are (they hand over
the text, and the strict reader reads it); the chat box stays a number box (a count of days,
not clinical, and a person types whole days).

### Step 2: what now reads typed clinical numbers

One shared reader, `readTypedNumber` (`packages/shared/src/visits/typedNumber.ts`), calls
`parseClinicalNumber`. Routed through it: the vitals form and a vital's edit, the labs form
and a lab's edit, Patient Info height and weight (also the server's reading of a value sent as
text), the own rows of the limit table (when saved and at every check), and the numbers inside
a typed drug strength.

- Read: a decimal point or comma, Arabic and Persian digits (`٢٫٥`, `۲٫۵`).
- Refused, with one sentence, and nothing saved: what could be read two ways (`2,500`,
  `2.500`, `1,250`, `10.000`), grouped numbers (`1,234.5`, `1 000`) and mixed digits. The
  sentence: "{label}: type a plain number, such as 2.5 or 2500, without units or thousands
  separators." It is shown where the form shows its error today, drafted in both languages.
- Refused as before, with the same sentence as before (now translated too): words, `2.5.1`,
  `2 5`, `2,5 mg`, full-width digits, zero. Labs still keep these as text on purpose.
- Drug strengths: a comma between two digits stays in the strength and is written with a
  point (`0,5%` → `0.5%`). A strength that could be read two ways (`5,000 units/mL`) stays as
  typed and in one piece. Strengths typed with a point are kept byte for byte.

Before and after, typed in the browser and read back:

| Screen, language | Typed | Before (stored, said) | After (stored, said) | Picture |
|---|---|---|---|---|
| Vitals, English | weight `2,500` | 2.5 kg, "Vitals saved" | nothing; the help sentence | `before-en-vitals-weight-2500.png` |
| Vitals, German | weight `2,500` | 2.5 kg | nothing; "Gewicht: Geben Sie eine einfache Zahl ein, etwa 2.5 oder 2500, …" | `after-de-vitals-weight-2500-refused.png` |
| Vitals, German | weight `75,5` | 75.5 kg | 75.5 kg | `after-de-vitals-weight-75,5-saved.png` |
| Vitals, Arabic | weight `1.500` | 1.5 kg | nothing; the Arabic help sentence | `after-ar-vitals-weight-1.500-refused.png` |
| Vitals, Arabic | pulse `٧٢`, temperature `٣٧٫٢` | refused, "Pulse: enter a number" in English | 72 /min, 37.2 Cel | `before-ar-vitals-pulse-arabic-digits.png`, `after-ar-vitals-arabic-digits-saved.png` |
| Labs, English | ALT `1,200` | 1.2 U/L | nothing; the help sentence | `before-en-labs.png`, `after-en-labs-alt-1,200-refused.png` |
| Labs, English | hemoglobin `١٢٫٥` | text `١٢٫٥`, no number | 12.5 g/dL | same |
| Limit table, German | at most `4,500` mg | kept, checked as 4.5 | nothing; the German help sentence | `after-de-admin-limit-4500-refused.png` |
| Drug list, German | `0,5%, 50 mg/ml` | `0`, `5%`, `50 mg/ml` | `0.5%`, `50 mg/ml` | `before-en-admin-drug-strengths.png`, `after-de-admin-drug-strengths.png` |
| Patient Info by request | weight `"2,500"` | 200, 2.5 | 400, nothing stored | `p5w/logs/req-before.json`, `req-after.json` |

English: 731 answers of every reader for 43 inputs, before and after (`p5w/en_cmp.sh`). 620
equal. What changed is the point of the change, in four groups:

- 1-3 digits, a point or comma, then exactly three digits (`1.250`, `1,250`, `1.025`, `2,500`,
  `2.500`, `1,000`, `10.000`): read as a decimal before (1.25, 1.025, 2.5, 1, 10), refused now.
  `1.025` as a weight in kg, or `1.250` as a lab value, is no longer taken; the person types
  `1.03` or `1.25`.
- Arabic and Persian digits: refused or stored as text before, read now.
- `1 000`: refused before with "enter a number" (labs: stored as text), now the help sentence.
- Limit table only: `.5`, `5.`, `+3` were refused, now read as 0.5, 5, 3 (as vitals did already).

Left as they are: the server readers of values sent as numbers by the phone (`coerceNumber`,
the anesthesia API's `num`): they get JSON numbers, not typed text, and refuse `2,5`. The phone
(`apps/mobile`, not this package) uses the same shared readers, so it reads and refuses the
same way now; its sentences stay English (no translator passed).

Patient pages (not this package): the intake form's height and weight use `readMeasureEntry`
and now refuse `2,500` too, with the English sentence.

### Step 3: shown numbers

Nothing clinical to route on the staff web. Clinical values are drawn with `String(n)` through
`formatMeasureNumber` and `displayMeasure` (Latin digits, point, no grouping), and the anesthesia
record through the facade. Every `.toFixed(` and `toLocaleString()` left on the staff web is a
count, a file size, a zoom factor or a date already in `clinicalDateOr`. The counts
(`toLocaleString()`: records, files, imports) follow the browser's language, not the screen's;
the contract allows a count to follow the language. Left.

### Step 4: digit-only dates

The prescription drawer's date of birth (`1/10/1992` in the lead's picture) already reads
"10 يناير 1992" on this branch: the picture was taken before `a9eaeee8` (picture
`branch-ar-rx-drawer-dob.png`). Routed now through `clinicalDateOr` (English text unchanged):
the admin med orders table, past notifications, patient intake (admin), the sync queue's
"Last updated", client issues' "Last sync", and dates in the user edit log.

Left: times alone (`toLocaleTimeString`), dates with a month name in an English browser
(`dateStyle: "medium"`, `month: "short"`), the med orders CSV file, the date written into a
file by the database backup view, dates in the patient pages.

**Question for the owner: the typed date field.** `components/form/DatePickerFormField.tsx`
reads typed text only as `MM/dd/yyyy` and drops every character that is not 0-9 (so Arabic
digits typed there vanish). Its hint `MM/DD/YYYY` says what it accepts, so it was left. Used
on: create patient, Patient Info, profile, doctor and triage sign-up, missions, prescription
order, procedure note. Should Arabic and German screens type day first (or pick from the
calendar only)? The calendar beside the field works in every language.

### Step 5: the tool's unit `in`

`i18n-tools/glossary.cjs`: a unit written like an English word (`in`) counts as the unit after
a value only when no word or value follows it. `{total} in all` and `8000 in your firewall`
hold the word; `12 in`, `5 ft 7 in`, `7 in (18 cm)` hold the unit. With that the two Arabic
drafts the tool refused are imported (status machine): `{drug}: {total} in all` and the setup
checklist's port 8000 sentence.

