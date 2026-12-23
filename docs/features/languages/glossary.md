# Glossary: seed

The real glossary is `packages/shared/src/i18n/glossary.csv` (package 0E writes it, about 250
terms). This page is a seed so the format and the open choices are visible early.

**Every Arabic and German word here is a machine draft. No native speaker has read it.**

Rules (D14):

- German: formal "Sie". Buttons are infinitives ("Speichern").
- Arabic: Modern Standard Arabic. Buttons are verbal nouns ("حفظ"). Patient texts stay simple.
- No form may depend on a person's gender. Where the language forces one, the glossary fixes
  one wording and every text uses it.
- One English meaning, one translation. Two meanings of one English word are two rows.

## Seed terms

| English | Arabic | German | Note |
|---|---|---|---|
| Save | حفظ | Speichern | button |
| Cancel | إلغاء | Abbrechen | button |
| Delete | حذف | Löschen | button |
| Sign in | تسجيل الدخول | Anmelden | |
| Sign out | تسجيل الخروج | Abmelden | |
| Settings | الإعدادات | Einstellungen | |
| Messages | الرسائل | Nachrichten | |
| Patient | المريض | open | German: pair form or one neutral form, see below |
| Clinician | open | open | the app's own word for doctors, nurses and others who treat; see below |
| Care team | فريق الرعاية | Behandlungsteam | |
| Dose | الجرعة | Dosis | safety |
| Medication | الدواء | Medikament | safety |
| Prescription | الوصفة الطبية | Rezept | safety |
| Allergy | الحساسية | Allergie | safety |
| Diagnosis | التشخيص | Diagnose | |
| Order (noun, clinical) | الطلب | Anordnung | safety; not "Bestellung" |
| Order (verb) | طلب | Anordnen | context note needed in the source |
| Note (clinical) | الملاحظة | Notiz | |
| Visit | الزيارة | open | German: "Termin", "Konsultation" or "Besuch"; reviewer decides |
| Vital signs | العلامات الحيوية | Vitalzeichen | |
| Blood pressure | ضغط الدم | Blutdruck | |
| Heart rate | معدل ضربات القلب | Herzfrequenz | |
| Temperature | درجة الحرارة | Temperatur | |
| Weight | الوزن | Gewicht | |
| Height | الطول | Größe | |
| Lab result | نتيجة المختبر | Laborergebnis | |
| Anesthesia | التخدير | Anästhesie | safety |
| Consent | الموافقة | Einwilligung | safety, legal |
| draft, not yet reviewed | مسودة، لم تُراجَع بعد | Entwurf, noch nicht geprüft | shown in the picker |

## Never translated

Kept as written, left to right, in every language:

- Units and abbreviations: `mg`, `mcg`, `g`, `kg`, `ml`, `L`, `mmHg`, `bpm`, `°C`, `SpO2`,
  `IV`, `IM`, `PO`, `SC`.
- Drug names, code systems and codes (`ICD-10`, `LOINC`, `RxNorm`, `CPT`).
- Product and service names: `Firstline`, `Telegram`.
- Record numbers, phone numbers, e-mail addresses, link codes.

Package 0E checks this list against the units the apps really print.

## Open choices for the reviewers

| Term | Choice | Why it matters |
|---|---|---|
| Patient (German) | "Patientin oder Patient", "Patient:in", or the plain "Patient" | appears on almost every screen; pick once |
| Clinician | Arabic "مقدّم الرعاية" or a closer word; German "Behandelnde Person", "Behandler:in" or "medizinisches Personal" | the app guards this word in English (wording guards); the translation should be as stable |
| Visit (German) | "Termin", "Konsultation", "Besuch" | differs between clinic and field use |
| Second person in Arabic | plural or neutral phrasing instead of masculine singular | avoids guessing gender in instructions to patients |
