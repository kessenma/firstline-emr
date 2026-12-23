# Glossary: notes

The glossary is `packages/shared/src/i18n/glossary.csv`: 280 rows, 241 with a translation and 39 that are
never translated. Package 0E wrote it on 2026-12-23.

**Every Arabic and German word in it is a machine draft. No native speaker has read any of it.**
Each row has status `machine`. Please treat a row without an `unsure` flag as unread too.

## How the glossary is used

- One meaning, one translation. The bulk translation of the screens follows this file, so a
  wrong word here is repeated everywhere. Fix the word here first.
- Columns, as in `contract.md`: `term_en`, `ar`, `de`, `never_translate`, `part`, `note`, `status`.
- `part` is the kind of word (`noun`, `verb`, `label`, `button`, `status`, `unit`, `abbreviation`,
  `name`). Where one English word has two meanings, a context follows a colon
  (`noun: medication`, `noun: sequence`). The term and `part` together are one meaning.
- 11 English words have more than one row: Assessment, Cancel, Cancelled, Case, General, Note, Order, Provider, Record, Resolved, Team.
  Each needs a context mark in the source where it is used (`contract.md` → How a string is marked).
  "Visit" and "Mission" were found with one meaning only; "Discharge" appears as a status and a verb.
- The note says what the thing is in this app and what it must not be confused with. Tags at its end:

| Tag | Meaning | Rows |
|---|---|---|
| `[unsure: ar]`, `[unsure: de]` | doubtful and not confirmed; read these first | 43 Arabic, 35 German |
| `[gender: ar]`, `[gender: de]` | no neutral form found; the form chosen is given | 21 Arabic, 6 German |
| `[ar: table]` | the Arabic is what a patient table says today | 44 |
| `[ar: table differs]` | a patient table has another Arabic word today (see below) | 10 |
| `[src: S…]` | looked up; the address is under Sources | 53 |

- 109 translated rows have no source, no table and no `unsure` flag. They are everyday words
  (Save, Password, Blood pressure) written from general knowledge and not looked up.
- Order of rows: translated terms first, the most frequent in the apps' texts first; then the
  never-translate rows. The count is rough: it also sees a word inside error texts and logs.
- The file starts with a byte order mark, like the review files, so a spreadsheet shows the Arabic right.
- A reviewer changes `ar` or `de` and the note. Nobody sets a status by hand to `reviewed`
  except through a returned file (`workers.md`, rule 5).

## Where the terms came from

Collected by scripts from the code at `feat/languages` 97579809, not from memory:

- short texts of 2,407 source files of `apps/web`, `apps/mobile/src` and `packages/shared/src`, counted;
- the lists in `packages/shared/src`: chart sections, statuses, priorities, account types, care team
  roles, kinds of care provider, vitals, the anesthesia catalog, checklist and events;
- the wording guards (`apps/mobile/src/config/__tests__/clinicianWord.guard.test.ts`,
  `apps/web/lib/patientWords.test.ts`) and the proposals file
  `docs/features/specialties-and-demo-entry/translations-to-confirm.md`;
- the Arabic of the patient tables (`recon.md` R2): 189 English and Arabic pairs read from 22 of the 25 files.

## Tone rules as applied (D14)

German:

- Formal "Sie". Buttons are infinitives ("Speichern"), labels are nouns.
- A person is named by a neutral word where one exists: "Behandelnde Person", "Pflegekraft",
  "Personal", "Verordnende Person"; or by the task instead of the person: "Koordination",
  "Leitung", "Assistenz".
- Where none exists, the pair form with a slash, feminine first: "Patientin/Patient",
  "Ärztin/Arzt". Plural: "Patientinnen und Patienten". Compound words keep "Patienten-"
  ("Patientenakte").
- No colon or star inside a word ("Patient:in"): the spelling council did not recommend taking
  such signs into the official rules, and asks that texts can be read aloud (S14). This is one
  choice held throughout; the reviewer may pick another.
- Clinical words are the ones a German hospital or practice uses, not word-for-word: "Patientenakte",
  "Anästhesieprotokoll", "Übergabe", "Bei Bedarf", "Hausbesuch", "Videosprechstunde".

Arabic:

- Modern Standard Arabic. Buttons are verbal nouns ("حفظ", "إلغاء", "إعادة المحاولة").
- Labels carry the article ("الاسم", "المدينة"), as most of today's prescription page does.
- Where a patient table already has a word, the glossary takes it, unless it is plainly wrong.
- A person is named by the group or the task where that works ("الطاقم", "الإخلاء", "الفرز").
  Where it does not, a pair ("طبيب/طبيبة") or the masculine as the general form ("المريض"), flagged.
- Today's patient texts speak to the reader with a masculine singular command ("اضغط", "أدخل").
  The glossary proposes verbal nouns on buttons; for sentences "يُرجى" with a verbal noun avoids
  guessing. The reviewer decides (see Open choices).
- Latin digits only. No number, unit or drug name inside a translation.

## Never translated

Kept as written, left to right, in every language. 39 rows:

- Units: `mg`, `mcg`, `g`, `kg`, `lb`, `ml`, `mL`, `L`, `mmHg`, `°C`, `°F`, `cm`, `ft`, `in`, `kg/m²`, `g/dL`, `mg/mL`, `/min`, `%`.
- Abbreviations kept as staff say and write them: `SpO2`, `EtCO2`, `BMI`, `HbA1c`, `IV`, `IM`, `ASA`, `PDF`, `CSV`, `SMS`, `2FA`.
- Code systems and standards: `ICD-10`, `LOINC`, `RxNorm`, `CPT`, `FHIR`. Codes and the English names of codes stay as stored.
- Product and service names: `Firstline`, `Telegram`, `PowerSync`, `OpenEMR`.

Not rows, but under the same rule:

- Drug names. The anesthesia catalog (`packages/shared/src/anesthesia/catalog.ts`) has 29 entries:
  Antibiotic; Atracurium; Atropine; Bupivacaine; Bupivacaine, heavy; Dantrolene; Dexamethasone; Diazepam; Ephedrine; Epinephrine; Etomidate; Fentanyl; Glycopyrrolate; Halothane; Isoflurane; Ketamine; Lidocaine; Lipid emulsion 20%; Midazolam; Morphine; Neostigmine; Ondansetron; Phenylephrine; Propofol; Rocuronium; Sevoflurane; Suxamethonium; Thiopental; Vecuronium.
  German spells several differently (Ketamin, Lidocain, Morphin) and says "Adrenalin" for
  epinephrine. Under D8 the names stay as in the English list; the owner may want a reviewer's word on it.
- Record numbers, phone numbers, e-mail addresses, link codes, stored values.
- A language's own name in the picker (English, العربية, Deutsch).

The seed list checked against what the apps print:

| Seed said | In the code | Row |
|---|---|---|
| `bpm` | not printed; pulse and breathing use `/min` | `/min` |
| `PO`, `SC` | not printed; the anesthesia routes are `IV`, `IM` and the words Inhaled, Spinal, Block, Local, Other | `IV`, `IM` |
| PRN | not printed; "As needed" is only in the demo's made-up prescriptions | As needed |
| `ml` | printed as `ml` and as `mL` | both |
| not listed | `lb`, `ft`, `in`, `°F` (US setting), `cm`, `kg/m²`, `g/dL`, `mg/mL`, `%`, `EtCO2`, `HbA1c`, `BMI` | added |
| not listed | the stored unit codes `mm[Hg]` and `Cel` | never shown; no row |

## Terms that disagree today (for the owner)

English wording is not this package's to change. The glossary gives every variant the same
translation, so the other languages come out even while the English stays mixed.

English, one thing under several names:

| Thing | Variants and where | Glossary row |
|---|---|---|
| Signing in | "Sign In" (`apps/mobile/src/screens/LoginScreen.tsx`), "Login" (`apps/web/app/auth/page.tsx`), "Log in" (`apps/web/components/adminDashboard/SessionExpiredModal.tsx`) | Sign in |
| Signing out | "Log Out" (`apps/mobile/src/components/AccountSwitcher.tsx`), "Logout" (`apps/mobile/src/screens/user-profile/ProfileScreenView.tsx`), "Sign Out" (`apps/mobile/src/screens/WaitingRoomScreen.tsx`) | Sign out |
| The prescription | "RX Prescription" (`apps/mobile/src/components/patient-chart/medications/MedicationCard.tsx`), "Medication Prescription Referral" (`apps/web/components/patient-chart/Medications/MedicationsView.tsx`), "Rx Orders" (both apps) | Prescription, Rx |
| The request for medicines a place lacks | "Med Request" (`apps/mobile/src/components/patient-chart/medications/MedicationCard.tsx`), "Request Unavailable Medications" (`apps/mobile/src/components/patient-chart/medications/MedOrderCreationSheet.tsx`), "Request for Unavailable Medications" (web, same file as above), "Submit Medical Order" (`apps/web/components/patient-chart/Medications/med/MedOrderView.tsx`) | Request for Unavailable Medications |
| Who wrote the prescription | "Prescriber" (`apps/mobile/src/components/patient-chart/medications/RxOrderDetailSheet.tsx`), "Prescribing Doctor", "Prescribed By" (`apps/web/components/patient-chart/Medications/rx/RxOrderDrawerView.tsx`), "Ordering Physician" (`apps/mobile/src/components/admin/sections/medicalOrders/OrderDetailsModal.tsx`) | Prescriber |
| Whoever treats | "Clinician" (guarded), and still "All Doctors", "Doctor Specialty" (exceptions the guards list), "Attending Physician" (`apps/mobile/src/components/patient-chart/notes/NoteContentDisplay.tsx`), "Healthcare Provider" (web) | Clinician |
| A clinician's field | "Specialty" (both apps), "Specialization" (the web's prescription drawer) | Specialty |
| What the patient takes | "Medications" (tab), "Medicines" (`packages/shared/src/clinical/chart.ts`), "Meds" (`apps/mobile/src/components/patient-chart/PatientChartView.tsx`), "Drugs" (anesthesia) | Medication, Medicine, Drug |
| A visit that has begun | "Open" (`apps/mobile/src/components/patient-chart/visits/visitsLogic.ts`), "In progress" (`apps/web/components/patient-chart/visits/visitsHelpers.ts`) | In progress, Open |
| Kinds of visit | "Home visit", "Field visit" (phone), "Home", "Field" (web); same two files | Home visit, Field visit |
| Vitals, short labels | "Ht", "Wt" (phone), "Height", "Weight" (web); "Temp", "Resp" (both), "Respiration" (anesthesia) | Height, Weight, Temperature, Respiratory rate |
| Vitals | "Vitals" (both apps), "Vital Signs" (`apps/web/lib/fhir/send/visits.ts`) | Vitals |
| Visit | "Visit" (both apps), "Encounter" (the web's data exchange texts) | Visit |
| Date of birth | "Date of Birth" (both apps); "DOB" (`apps/web/components/create-patient/BulkPatientUploadCSV.tsx`), "DoB" (the web's prescription drawer) | Date of Birth |
| Care team | "Care Team", "Care team", and "Team" (`apps/mobile/src/components/patient-chart/PatientChartBottomBar.tsx`) | Care team, Team |
| Trying again | "Retry" (16 places), "Try again" (15), "Try Again" (2) | Retry |
| Patient details | "Patient Info", "Patient Information", "Patient Details" | no row; one translation is wanted |
| Spelling | "Cancelled" (orders, visits) and "Call canceled" (`apps/mobile/src/components/messages/CallSummaryMessage.tsx`); "anesthesia" and the WHO's "anaesthesia" (`packages/shared/src/anesthesia/checklist.ts`) | Cancelled, Anesthesia |

Arabic, one thing written differently between patient tables. Short names: rx =
`packages/shared/src/medications/patient-rx-translations.ts`, intake =
`apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts`, drawer =
`apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-drawer-translations.ts`,
video = `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`, about =
`apps/web/components/telegram-patient/aboutPage/NewPatientTranslations.ts`.

| English | Today | Looks wrong? | Glossary takes |
|---|---|---|---|
| Close | rx "إغلاق"; drawer "يغلق" | drawer: a verb form ("he closes") | إغلاق |
| Submit | drawer "يُقدِّم"; intake "تقديم" (Submitting...), "إرسال" (Submit New Patient) | drawer: a verb form | إرسال |
| Name | rx "الاسم"; drawer "اسم" | no; article or not | الاسم |
| Country, City | rx "البلد", "المدينة"; intake "بلد", "مدينة" | no; article or not | with the article |
| Last name | rx "اسم العائلة"; intake "العائلة اسم" | intake: the two words are in the wrong order | اسم العائلة |
| Date of Birth | rx "تاريخ الميلاد"; intake "العمر" | intake: says "age" | تاريخ الميلاد |
| No Preference | intake "كلا" | says "no" | بدون تفضيل |
| Loading | rx "جاري التحميل..."; video "جارٍ الاتصال…"; intake "تحميل بيانات المريض..." | no; three shapes, and two kinds of dots | جارٍ التحميل... |
| Keep | rx "الاحتفاظ بها" (verbal noun); video "احتفظ بها" (command) | no; two forms for a button | verbal nouns on buttons |
| Try again, Select, Enter, Open | "حاول", "اختر", "أدخل", "افتح": 9 texts open with a masculine singular command | not wrong; it guesses the reader's gender | reviewer decides |
| Telegram | "تيليجرام" (at least two tables); about "تليجرام" | two spellings | see below |
| your clinician | "طبيب" (doctor) in six tables | waits for a reader (the proposals file) | مقدّم الرعاية الصحية, unsure |

Between the plan and the code:

- `Telegram` is on the plan's never-translate list. The patient tables write it in Arabic letters
  today, and Telegram's own Arabic site does too (S39). The row keeps the plan's rule; the tool's
  check would then fault today's patient texts. The owner decides.
- `SMS` is kept as written in the glossary; today's Arabic patient agreement spells it out
  ("الرسائل النصية القصيرة").
- Arabic uses one word, "الحالة", for Status and for Case. A reviewer may want two.

## Unsure rows: read these first

### Arabic (43)

| English | Proposed | Why unsure |
|---|---|---|
| Demo | العرض التوضيحي | 'تجريبي' is the usual word, but Beta has it |
| Mission | البعثة | 'البعثة' or 'المهمة'; no source found for a medical team's mission |
| Case (patient list) | الحالة | the same word as Status ('الحالة') |
| Team (care team) | فريق الرعاية | follows Care team |
| Record (anesthesia) | السجل | 'السجل' alone may read as the whole chart |
| Clinician | مقدّم الرعاية الصحية | the tables say 'طبيب'; the WHO says 'مقدّم الرعاية الصحية', long for a label |
| Ready (anesthesia) | جاهز للتخدير | own wording for the anesthesia verdict |
| Approved | معتمد | follows Approve |
| Cleared (patient status) | مُجاز للجراحة | own wording; 'لائق للجراحة' is the other candidate |
| Care team | فريق الرعاية | ministries say 'الفريق الطبي' or 'الفريق المعالج' |
| Approve | اعتماد | 'اعتماد' keeps 'موافقة' free for consent; 'قبول' is the other candidate |
| Lead (care team) | قائد الفريق | 'قائد الفريق' or 'المسؤول عن الحالة' |
| Provider (care) | مقدّم الرعاية الصحية | follows Clinician |
| Charting | التدوين | own wording |
| Subjective | المعطيات الذاتية | no Arabic source for the four parts of a note |
| Resolved (problem) | منتهية | the same word as Finished; 'تم الشفاء' is another candidate |
| Tourniquet | العاصبة | 'العاصبة' was found for the emergency tool only |
| Transcription | التفريغ النصي | 'التفريغ النصي' or 'النسخ' |
| Anesthesia record | سجل التخدير | 'سجل التخدير' or 'ورقة التخدير'; no source found |
| Incision (event) | الشق الجراحي | the WHO checklist says 'البضع الجراحي' |
| Handover | التسليم والاستلام | one page says 'التسليم والتسلم'; not confirmed for anesthesia |
| Strength | التركيز | 'التركيز' or 'قوة الدواء' |
| Consulting (care team) | استشاري | 'استشاري' is also a senior grade |
| Objective | المعطيات الموضوعية | no Arabic source for the four parts of a note |
| 24-hour look | اطّلاع لمدة 24 ساعة | the app's own term |
| Prescriber | واصف الدواء | the tables say 'الطبيب الواصف', which names a doctor |
| Chart Access Record | سجل الاطّلاع على السجل الطبي | own wording, long |
| Link Code | رمز الربط | own wording; the tables only say 'رمز' |
| Yield Lead | التنازل عن القيادة | follows Lead |
| Anesthesia provider | مقدّم التخدير | own wording |
| Checklist pause (event) | وقفة قائمة التحقق | own wording around the WHO's 'قائمة التحقق' |
| Sedation | التهدئة | 'التهدئة' or 'التركين' |
| Induction (event) | تحريض التخدير | 'تحريض التخدير' (Egyptian standards) or 'بدء التخدير' |
| Local anesthetic limits | الحدود القصوى للمخدر الموضعي | own wording |
| Capnography | تخطيط ثاني أكسيد الكربون | no source; staff may say 'كابنوغرافيا' |
| Discharge (patient) | الخروج من المستشفى | 'خروج' (a ministry) or 'تخريج' (hospital speech) |
| Patient agreement | اتفاقية المريض | no Arabic title in today's tables |
| Airway out (event) | إزالة أداة مجرى الهواء | own wording |
| Airway placed (event) | تأمين مجرى الهواء | own wording |
| Anesthetic officer | فنّي/فنّية التخدير | 'فنّي تخدير' is a job in the region; it may not be the same training |
| Clinical officer or physician assistant | مسؤول سريري أو مساعد طبيب | no Arabic job title found |
| Clinician Gender Preference | تفضيل جنس مقدّم الرعاية الصحية | follows Clinician |
| Mallampati class | تصنيف مالامباتي | spelling of the name in Arabic letters |

### German (35)

| English | Proposed | Why unsure |
|---|---|---|
| User | Benutzerkonto | 'Benutzerkonto' names the account; 'Benutzerin/Benutzer' names the person |
| Mission | Einsatz | 'Einsatz', 'Mission' or 'Projekt' |
| Note (clinical) | Notiz | 'Notiz', 'Verlaufseintrag' or 'Eintrag' |
| Cancel (prescription) | Stornieren | 'stornieren', 'widerrufen' or 'löschen' |
| Visit | Konsultation | 'Konsultation', 'Kontakt', 'Termin' or 'Besuch'; never 'Visite' |
| Order (medication) | Anordnung | 'Anordnung', 'Verordnung' or 'Anforderung' |
| Clinician | Behandelnde Person | the law says 'der Behandelnde'; 'Behandelnde Person' is a neutral singular |
| Ready (anesthesia) | Narkosefähig | 'narkosefähig' is hospital speech; not looked up |
| Encounter | Konsultation | follows Visit |
| Cleared (patient status) | Freigegeben | 'freigegeben' (OP-Freigabe); not looked up |
| Cancelled (prescription) | Storniert | follows Cancel |
| Lead (care team) | Leitung | 'Leitung' may read as head of a department; 'Fallführung' is another candidate |
| Provider (care) | Behandelnde Person | follows Clinician |
| Charting | Protokollführung | own wording |
| Assessment (anesthesia) | Präoperative Einschätzung | 'Präoperative Einschätzung' or 'Prämedikationsvisite' |
| Follow-up | Nachsorge | 'Nachsorge' or 'Verlaufskontrolle' |
| Resolved (problem) | Abgeklungen | 'abgeklungen', 'ausgeheilt' or 'behoben' |
| Problems | Probleme | 'Probleme', 'Dauerdiagnosen' or 'Vorerkrankungen' |
| Medical License | Berufszulassung | 'Approbation' fits doctors only |
| Chief Complaint | Hauptbeschwerde | 'Hauptbeschwerde', 'Aktuelle Beschwerden' or 'Leitsymptom' |
| Consulting (care team) | Konsiliarisch | as a role it may need a noun ('Konsil') |
| 24-hour look | 24-Stunden-Einsicht | the app's own term |
| Yield Lead | Leitung abgeben | follows Lead |
| Anesthesia provider | Anästhesie durchführende Person | own wording, long |
| Checklist pause (event) | Checklisten-Pause | own wording; hospitals say 'Sign In', 'Team Time Out', 'Sign Out' |
| Medical Orders | Medizinische Anordnungen | follows Order |
| Patient agreement | Patientenvereinbarung | 'Patientenvereinbarung' or 'Einwilligungserklärung' |
| Field visit (visit) | Feldbesuch | 'Feldbesuch' or 'Außeneinsatz' |
| Nurse anesthetist | Anästhesiepflegekraft | 'Anästhesiepflegekraft' or 'Fachpflegekraft für Anästhesie' |
| Airway out (event) | Atemwegshilfe entfernt | own wording |
| Fluid in | Flüssigkeitszufuhr | 'Flüssigkeitszufuhr' or 'Einfuhr' |
| Prescribed Date | Ausstellungsdatum | 'Ausstellungsdatum' or 'Verordnungsdatum' |
| Airway placed (event) | Atemweg gesichert | own wording |
| Anesthetic officer | Anesthetic Officer | no German job title found; the English is kept |
| Clinician Gender Preference | Bevorzugtes Geschlecht der behandelnden Person | follows Clinician; long |

### No neutral form found

- Arabic (21): Patient → المريض, Admin → المسؤول, User → المستخدم, Doctor (physician) → طبيب/طبيبة, Clinician → مقدّم الرعاية الصحية, Surgeon → جرّاح/جرّاحة, Lead (care team) → قائد الفريق, Provider (care) → مقدّم الرعاية الصحية, Nurse → ممرّض/ممرّضة, Coordinator → المنسّق, Assistant (care team) → مساعد, Pharmacist → صيدلي/صيدلانية, Prescriber → واصف الدواء, Prescribing Doctor → الطبيب الواصف, Anesthesia provider → مقدّم التخدير, Triage Nurse → ممرّض/ممرّضة الفرز, Anesthesiologist → طبيب/طبيبة التخدير, Nurse anesthetist → ممرّض/ممرّضة التخدير, Midwife → قابلة, Anesthetic officer → فنّي/فنّية التخدير, Clinical officer or physician assistant → مسؤول سريري أو مساعد طبيب.
- German (6): Patient → Patientin/Patient, Patients → Patientinnen und Patienten, Doctor (physician) → Ärztin/Arzt, Surgeon → Chirurgin/Chirurg, Pharmacist → Apothekerin/Apotheker, Anesthesiologist → Anästhesistin/Anästhesist.

## Open choices for the reviewers

| Term | What the glossary did | Other ways |
|---|---|---|
| Patient (German) | "Patientin/Patient", compounds with "Patienten-" | "Patientin oder Patient", "Patient:in", the plain "Patient" |
| Clinician | "Behandelnde Person"; "مقدّم الرعاية الصحية" | "medizinisches Personal", "Behandler:in"; "الطبيب" as today, "المعالج" |
| Visit (German) | "Konsultation" | "Kontakt", "Termin", "Besuch" |
| Speaking to a patient in Arabic | verbal nouns on buttons | plural commands, or "يُرجى" with a verbal noun, in sentences |
| Chart (Arabic) | "السجل الطبي", today's patient word | "الملف الطبي", which ministries also use |
| Mission | "Einsatz"; "البعثة" | "Mission", "Projekt"; "المهمة" |

## Sources looked up

Looked up on 2026-12-23 through a web search. "Search result text" means the term was seen in the
title or the excerpt the search returned; the page itself was not opened. "Page read in part" means
the page was opened and the words were found in the part that loaded. A source shows that a word is
in use, not that it is the best word here.

| Id | Used for | Address | Read |
|---|---|---|---|
| S1 | WHO surgical safety checklist manual, Arabic: the three stops, 'قائمة التحقق', 'الإجراء الجراحي', 'البضع الجراحي' | <https://www.who.int/docs/default-source/patient-safety/9789246598595-ara.pdf> | page read in part |
| S2 | WHO surgical safety checklist, German draft: 'Vor der Induktion der Narkose', 'Vor dem ersten Schnitt', 'Bevor der Patient den Operationssaal verlässt', 'Blutverlust' | <https://cdn.who.int/media/docs/default-source/patient-safety/safe-surgery/surgical-safety-checklist-other-languages/sssl_checklist_german.pdf> | page read in part |
| S3 | Patientensicherheit Schweiz, Operation Sichere Chirurgie: 'Vor Einleitung des Anästhesieverfahrens (Sign In)', 'Vor Hautschnitt' | <https://patientensicherheit.ch/wp-content/uploads/2023/03/5_SR_5_Sichere_Chirurgie_D_160725.pdf> | search result text |
| S4 | Deutscher Bundestag, Wissenschaftliche Dienste: 'Triage' against 'Ersteinschätzung' in emergency rooms | <https://www.bundestag.de/resource/blob/979814/WD-9-068-23-pdf.pdf> | search result text |
| S5 | HL7 Deutschland, Basisprofile: Encounter is 'Fall / Kontakt' | <https://ig.fhir.de/basisprofile-de/1.4.0/Encounter-CodeSystem.html> | search result text |
| S6 | KBV, Bundeseinheitlicher Medikationsplan, Anlage 3: fields 'Wirkstoff', 'Dosierung', 'Hinweise' ('Stärke' was not in the part read) | <https://www.kbv.de/documents/infothek/rechtsquellen/weitere-vertraege/praxen/medikationsplan/medikationsplan-anlage-3.pdf> | page read in part |
| S7 | DocCheck Flexikon: 'Bedarfsmedikation: Symptomorientierte Gabe von Arzneistoffen bei Bedarf' | <https://flexikon.doccheck.com/de/Medikation> | search result text |
| S8 | Bundesgesundheitsministerium: 'Entlassmanagement', 'Entlassung' | <https://www.bundesgesundheitsministerium.de/service/begriffe-von-a-z/e/entlassmanagement> | search result text |
| S9 | DGAI: 'Strukturierte Patientenübergabe in der perioperativen Phase' | <https://www.hs-osnabrueck.de/fileadmin/HSOS/Homepages/KeGL/Artikel_Strukturierte_Patientenuebergabe_in_der_perioperativen_Phase.pdf> | search result text |
| S10 | DocCheck Flexikon: 'Vitalzeichen' (also 'Vitalparameter') | <https://flexikon.doccheck.com/de/Vitalzeichen> | search result text |
| S11 | A German guide to the SOAP note: 'Subjektiv, Objektiv, Beurteilung, Plan' (a vendor's page, weak) | <https://tandemhealth.ai/de/ressourcen/artikel/soap-format-in-der-klinischen-dokumentation-ein-praktischer-leitfaden> | search result text |
| S12 | German civil code § 630f: 'Patientenakte', and 'der Behandelnde' for whoever treats | <https://www.gesetze-im-internet.de/bgb/__630f.html> | search result text |
| S13 | AMBOSS: 'Anamnese'; its form says 'Aktuelle Beschwerden'. 'Hauptbeschwerde' was not found there | <https://www.amboss.com/de/wissen/anamnese> | search result text |
| S14 | Rat für deutsche Rechtschreibung, 2023: taking asterisk, underscore, colon or other signs inside words into the official rules was 'nicht empfohlen'; texts should be 'vorlesbar' | <https://www.rechtschreibrat.com/berichte-und-mitteilungen/mitteilungen-detailseite/geschlechtergerechte-schreibung-erlaeuterungen-begruendung-und-kriterien/> | page read in part |
| S15 | DocCheck Flexikon: 'Blutsperre' (English: tourniquet) | <https://flexikon.doccheck.com/de/Blutsperre> | search result text |
| S16 | Austrian midwives act: 'Hebamme' holds for all genders (the German act was not looked up) | <https://www.ris.bka.gv.at/eli/bgbl/1994/310/P1/NOR40243905> | search result text |
| S17 | Bundesärztekammer: 'Physician Assistant' is used as a job title in Germany | <https://www.bundesaerztekammer.de/fileadmin/user_upload/BAEK/Gesundheitsfachberufe/Physician_Assistance_Papier_2026.pdf> | search result text |
| S18 | A German thesis on anesthesia data: 'Anästhesieprotokoll' (a journal of the field also says 'Narkoseprotokoll') | <https://d-nb.info/1164768417/34> | search result text |
| S19 | KBV: 'Videosprechstunde', 'Hausbesuch' | <https://www.kbv.de/praxis/digitalisierung/anwendungen/videosprechstunde> | page read in part |
| S20 | BSI: 'Zwei-Faktor-Authentisierung' | <https://www.bsi.bund.de/DE/Themen/Verbraucherinnen-und-Verbraucher/Informationen-und-Empfehlungen/Cyber-Sicherheitsempfehlungen/Accountschutz/Zwei-Faktor-Authentisierung/zwei-faktor-authentisierung_node.html> | search result text |
| S21 | DocCheck Flexikon: 'ASA-Risikoklassifikation', 'Mallampati-Klassifikation' | <https://flexikon.doccheck.com/de/Mallampati-Klassifikation> | search result text |
| S22 | DocCheck Flexikon: 'Aufwachraum' | <https://flexikon.doccheck.com/de/Aufwachraum> | search result text |
| S23 | A German chapter 'Präoperative Einschätzung und Prämedikation': 'feste Nahrung', 'klare Flüssigkeit' | <https://pmc.ncbi.nlm.nih.gov/articles/PMC7531411/> | search result text |
| S24 | German nursing act: job titles 'Pflegefachfrau', 'Pflegefachmann' | <https://www.gesetze-im-internet.de/pflbg/PflBG.pdf> | search result text |
| S25 | WHO triage tool, Arabic: 'العلامات الحيوية', 'معدل النبض', 'معدل التنفس', 'ضغط الدم الانقباضي / الانبساطي', 'درجة الحرارة' | <https://cdn.who.int/media/docs/default-source/integrated-health-services-(ihs)/csy/iitt-arabic.pdf> | search result text; the page did not load |
| S26 | Médecins Sans Frontières, Arabic: 'فرز المرضى' for triage | <https://www.msf-me.org/ar/media-centre/news-and-stories/what-triage-procedure> | search result text |
| S27 | Jordan Ministry of Health: 'خروج المريض من المستشفى' (discharge) | <https://moh.gov.jo/ar/almafraqgp/ServicesGuideDetails/42/143> | search result text |
| S28 | Saudi Ministry of Health, law on private health institutions: 'الملف الطبي للمريض'; the ministry's news also say 'السجلات الطبية' | <https://www.moh.gov.sa/Documents/Private-Health-Institutions-Law.pdf> | search result text |
| S29 | Saudi Ministry of Health: 'السجل الصحي للمريض' | <https://www.moh.gov.sa/eservices/cards/pages/health-record-know-your-numbers.aspx> | search result text |
| S30 | Wasfaty (Saudi e-prescription), guide for doctors: 'عند اللزوم' | <https://wasfaty.sa/wp-content/uploads/2021/05/user-guide-update-for-Physician-V3.3.pdf> | search result text |
| S31 | WHO Eastern Mediterranean office: 'الموافقة المستنيرة' (informed consent) | <https://applications.emro.who.int/docs/978929274366-6-ara.pdf> | search result text |
| S32 | Saudi Ministry of Health, patient rights: 'الفريق الطبي القائم على العلاج' | <https://www.moh.gov.sa/healthawareness/rights/pages/25.aspx> | search result text |
| S33 | Arabic Wikipedia, medicine: 'شكوى رئيسية', 'التاريخ العائلي' (weak source) | <https://ar.wikipedia.org/wiki/طب> | search result text |
| S34 | WHO Eastern Mediterranean office: 'مقدم الرعاية الصحية' | <https://www.emro.who.int/ar/child-adolescent-health/imci/referral.html> | search result text |
| S35 | WHO, Arabic: 'قياس التأكسج النبضي' (pulse oximetry) | <https://iris.who.int/bitstream/handle/10665/366149/WHO-2019-nCoV-Clinical-Oxygen-2023.1-ara.pdf> | search result text |
| S36 | A children's hospital leaflet in Arabic: 'إحصار العصب' (nerve block) | <https://www.cincinnatichildrens.org/-/media/Cincinnati-Childrens/Home/health/n/nerve-blocks/NerveBlocks_HT_Arabic.pdf> | search result text |
| S37 | An Arabic reference page: 'غرفة الإفاقة' (recovery room; weak source) | <https://www.edgepedia.org/ar/غرفة-الإفاقة> | search result text |
| S38 | Google help in Arabic: 'التحقّق بخطوتين', also called 'المصادقة الثنائية' | <https://support.google.com/accounts/answer/185839?hl=ar> | search result text |
| S39 | Telegram's own site in Arabic calls itself 'تيليجرام' | <https://telegram.org/?setln=ar> | search result text |
| S40 | Egypt's health accreditation authority, hospital standards in Arabic: 'تحريض التخدير' | <https://admin.gahar.gov.eg/uploads/media/provisinoal-hospitals-2025-arabic-1.pdf> | search result text |
| S41 | A field manual in Arabic (Imperial College): 'مجرى الهواء' (airway) | <https://www.imperial.ac.uk/media/imperial-college/research-centres-and-groups/centre-for-blast-injury-studies/PBIBlastInjuryManualARABIC23.pdf> | search result text |
| S42 | Medizininformatik-Initiative, core data set: the encounter module is called 'Fall' | <https://www.medizininformatik-initiative.de/Kerndatensatz/Modul_Fall/EinfachesAufbaumodell.html> | search result text |
| S43 | Médecins Sans Frontières, Arabic: speaks of 'مشاريع' and 'الميدان'; no Arabic word for a 'mission' was confirmed | <https://www.msf-me.org/ar/work-us/work-field> | search result text |
| S44 | BDA and DGAI, equipment of the anesthesia workplace: 'Pulsoxymetrie', 'Kapnometrie oder -graphie' | <https://www.bda.de/docman/alle-dokumente-fuer-suchindex/oeffentlich/empfehlungen/646-ausstattung-des-anaesthesiologischen-arbeitsplatzes/file.html> | page read in part |
| S45 | Google developer guide in Arabic: 'مفتاح المرور' (passkey) | <https://developers.google.com/identity/passkeys/developer-guides?hl=ar> | search result text |
| S46 | Egypt's health accreditation authority, primary care standards in Arabic: 'التاريخ العائلي', 'التاريخ المرضي السابق' | <https://admin.gahar.gov.eg/uploads/media/phc-final---arabic.pdf> | search result text |
