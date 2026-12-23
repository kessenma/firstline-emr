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
- Opened and read by eye: 22 pictures. The others were read through their text dump only.
  `READINGS.md` says which.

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

Not measured yet.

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
| Chart lists | `إضافة problem`, `problem hinzufügen`: `{noun}` is an English word | One text per noun |
| Anesthesia record, monitors | Two lines read `Pulse oximeter: مستخدَم`, three read `ECG: not in use (Not available here)` | The shared lines marked |
| Sign-in | `عرض (لمقدّمي الرعاية الصحية والفرز)` then the link: one phrase in two rows | One sentence with the link inside |
| Counts | `14 patients`, `7 lab results · 0 notes · 1 prescription`, `Visits(2)` | Plurals; Arabic needs six forms |

## Hand marks added

Rows drafted for them, in both languages, through the tool:

| Batch | Arabic rows | German rows |
|---|---|---|
| marks-1 | 124 | 104 |
| undrafted | 4 | 4 |

What was marked, and what is left, per area: see "Where the marking stopped" below.

Not done yet.

## Small fixes

Not done yet.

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
